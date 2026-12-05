#!/bin/sh
# Entrypoint for the web-e2e service (docker-compose.yml, profile "test").
# Installs dependencies only when a lockfile changed since the last run;
# node_modules live in named volumes, apart from the Windows ones in the share.
# The container runs as root, so afterwards the screenshots and results are given
# the owner of the share, to be editable and deletable outside the container.
set -e

install() {
  cd "$1"
  if ! cmp -s package-lock.json node_modules/.installed-lock; then
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci --no-audit --no-fund
    cp package-lock.json node_modules/.installed-lock
  fi
}

install /src/shared/contracts
install /src/web

status=0
"$@" || status=$?
owner=$(stat -c %u:%g /src/web/package.json)
for dir in /src/web/e2e/screenshots /src/web/test-results /src/web/playwright-report; do
  [ -e "$dir" ] && chown -R "$owner" "$dir"
done
exit $status
