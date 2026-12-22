#!/bin/sh
# Tests one checkout (the repo, or a git worktree of it) in containers of its own on the dev
# server, so several checkouts can be tested at once without touching the dev containers or
# each other. Run it on the dev server from anywhere:
#
#   sh <checkout>/scripts/isolated-test.sh <name> web-check            # svelte-check, lint, unit tests
#   sh <checkout>/scripts/isolated-test.sh <name> backend [command]    # tsc, lint, tests with its own MySQL
#   sh <checkout>/scripts/isolated-test.sh <name> e2e [playwright args] # Playwright against its own Vite
#   sh <checkout>/scripts/isolated-test.sh <name> e2e-built [args]      # the same against the built app
#   sh <checkout>/scripts/isolated-test.sh <name> down                 # remove its network and volumes
#
# e2e-built builds the app (vite build) and serves it with nginx and the repo's nginx.conf and
# nginx.v2.conf, as in the prod image, so the Content-Security-Policy is on: a test fails on
# anything it blocks (e2e/fixtures.ts). Use --ignore-snapshots there.
#
# <name> is a short word (letters, digits, -) that keeps the containers, network and
# node_modules volumes apart: way-<name>-*. The first run of each kind installs packages.
set -eu

name=${1:?name}
mode=${2:?mode}
shift 2
case $name in *[!a-z0-9-]*) echo "name: lowercase letters, digits and - only" >&2; exit 2 ;; esac

root=$(cd "$(dirname "$0")/.." && pwd)
p="way-$name"
owner=$(stat -c %u:%g "$root/web/package.json")
docker network inspect "$p" >/dev/null 2>&1 || docker network create "$p" >/dev/null
# The same Node as the Dockerfile and docker-compose.yml.
node_image=node:26-alpine

web_mounts="-v $root/web:/src/web -v $root/shared:/src/shared -v $root/tsconfig.base.json:/src/tsconfig.base.json:ro"
# Installs only when a lockfile changed since the last run (like the compose entrypoints).
install_web='for d in /src/shared/contracts /src/web; do cd $d; cmp -s package-lock.json node_modules/.installed-lock || { npm ci --no-audit --no-fund --loglevel=error && cp package-lock.json node_modules/.installed-lock; } || exit 1; done; cd /src/web'

# Files the containers write into the checkout belong to the checkout's owner afterwards.
give_back() {
  docker run --rm -v "$root/web:/w" alpine sh -c "for d in /w/.svelte-kit /w/test-results /w/playwright-report /w/e2e/screenshots; do [ -e \$d ] && chown -R $owner \$d; done; true" || true
}

# Playwright against $1 (an address on the network), with the rest as its arguments.
# E2E_BUILT=1 for the built app behind nginx (tests of nginx's headers run only then).
playwright() {
  base=$1
  shift
  status=0
  # shellcheck disable=SC2086
  docker run --rm --network "$p" --ipc host $web_mounts \
    -v "$p-e2e-nm:/src/web/node_modules" -v "$p-e2e-contracts-nm:/src/shared/contracts/node_modules" \
    -e E2E_BASE_URL="$base" -e E2E_BUILT="${E2E_BUILT:-}" -e TZ=Europe/Oslo -w /src/web \
    --entrypoint sh mcr.microsoft.com/playwright:v1.66.1-noble /src/web/e2e/docker-entrypoint.sh \
    npx playwright test "$@" || status=$?
}

case $mode in
  web-check)
    status=0
    # The contracts' own check too, as the Dockerfile runs it: a type error there stops the
    # image on Docker Hub, and nothing reaches prod.
    # shellcheck disable=SC2086
    docker run --rm $web_mounts \
      -v "$p-web-nm:/src/web/node_modules" -v "$p-contracts-nm:/src/shared/contracts/node_modules" \
      -w /src/web $node_image sh -c "$install_web && npm run check --prefix /src/shared/contracts && npm run check" || status=$?
    give_back
    exit $status
    ;;

  backend)
    docker rm -f "$p-testdb" >/dev/null 2>&1 || true
    docker run -d --name "$p-testdb" --network "$p" --network-alias testdb \
      -e MYSQL_ROOT_PASSWORD=test --tmpfs /var/lib/mysql mysql:8.0 >/dev/null
    i=0
    until docker exec "$p-testdb" mysqladmin ping -h 127.0.0.1 -ptest --silent >/dev/null 2>&1; do
      i=$((i + 1)); [ $i -gt 60 ] && { echo "MySQL did not start" >&2; docker rm -f "$p-testdb" >/dev/null; exit 1; }
      sleep 2
    done
    if [ $# -eq 0 ]; then set -- sh -c 'npx tsc -p tsconfig.json && npm run lint --silent && npx vitest run'; fi
    status=0
    docker run --rm --network "$p" \
      -v "$root/backend:/src/backend" -v "$root/shared:/src/shared" -v "$root/tsconfig.base.json:/src/tsconfig.base.json:ro" \
      -v "$p-backend-nm:/src/backend/node_modules" -v "$p-backend-contracts-nm:/src/shared/contracts/node_modules" \
      -e NODE_ENV=test -e DB_HOST=testdb -e DB_USER=root -e DB_PASSWORD=test -e DB_NAME=whoareyou_test \
      -e JWT_SECRET=test-secret-not-for-real-use -e UPLOADS_DIR=/tmp/uploads -e GEOCODING=off -e TZ=Europe/Oslo \
      -w /src/backend --entrypoint sh $node_image /src/backend/test/docker-entrypoint.sh "$@" || status=$?
    docker rm -f "$p-testdb" >/dev/null 2>&1 || true
    exit $status
    ;;

  e2e)
    docker rm -f "$p-web" >/dev/null 2>&1 || true
    # shellcheck disable=SC2086
    # The alias is «vite», not «web»: from Chromium 161 (Playwright 1.66) a bare «web» is always
    # sent to https, and the dev server only speaks http.
    docker run -d --name "$p-web" --network "$p" --network-alias vite $web_mounts \
      -v "$p-web-nm:/src/web/node_modules" -v "$p-contracts-nm:/src/shared/contracts/node_modules" \
      -e DEV_ALLOWED_HOSTS=vite -e TZ=Europe/Oslo -w /src/web $node_image \
      sh -c "$install_web && exec npx vite dev --host 0.0.0.0 --port 5173 --strictPort" >/dev/null
    i=0
    until docker run --rm --network "$p" alpine wget -q -O /dev/null http://vite:5173/ >/dev/null 2>&1; do
      i=$((i + 1))
      if [ $i -gt 90 ] || [ "$(docker inspect -f '{{.State.Running}}' "$p-web" 2>/dev/null)" != true ]; then
        echo "Vite did not start:" >&2; docker logs --tail 30 "$p-web" >&2 || true
        docker rm -f "$p-web" >/dev/null 2>&1 || true; exit 1
      fi
      sleep 2
    done
    playwright http://vite:5173 "$@"
    docker rm -f "$p-web" >/dev/null 2>&1 || true
    give_back
    exit $status
    ;;

  e2e-built)
    docker rm -f "$p-built" >/dev/null 2>&1 || true
    # Built in a copy inside the container, so nothing is written into the checkout; the
    # result goes into a volume that nginx serves.
    docker volume rm "$p-built-out" >/dev/null 2>&1 || true
    build='mkdir /src/w && tar -cf - --exclude=./node_modules --exclude=./build --exclude=./.svelte-kit --exclude=./test-results --exclude=./e2e . | tar -xf - -C /src/w && ln -s /src/web/node_modules /src/w/node_modules && cd /src/w && npx vite build --logLevel warn && cp -r build/. /out/'
    status=0
    # shellcheck disable=SC2086
    docker run --rm $web_mounts \
      -v "$p-web-nm:/src/web/node_modules" -v "$p-contracts-nm:/src/shared/contracts/node_modules" \
      -v "$p-built-out:/out" -w /src/web $node_image sh -c "$install_web && $build" || status=$?
    if [ $status -ne 0 ]; then exit $status; fi
    docker run -d --name "$p-built" --network "$p" --network-alias built \
      -v "$root/nginx.conf:/etc/nginx/nginx.conf:ro" -v "$root/nginx.v2.conf:/etc/nginx/v2.conf:ro" \
      -v "$p-built-out:/app/web:ro" nginx:alpine >/dev/null
    E2E_BUILT=1 playwright http://built "$@"
    docker rm -f "$p-built" >/dev/null 2>&1 || true
    give_back
    exit $status
    ;;

  down)
    docker rm -f "$p-web" "$p-built" "$p-testdb" >/dev/null 2>&1 || true
    docker network rm "$p" >/dev/null 2>&1 || true
    for v in web-nm contracts-nm backend-nm backend-contracts-nm e2e-nm e2e-contracts-nm built-out; do
      docker volume rm "$p-$v" >/dev/null 2>&1 || true
    done
    ;;

  *)
    echo "mode: web-check, backend, e2e, e2e-built or down" >&2
    exit 2
    ;;
esac
