#!/bin/sh
# Entrypoint for the backend-test service (docker-compose.yml, profile "test").
# Installs dependencies only when a lockfile changed since the last run;
# node_modules live in named volumes, apart from the Windows ones in the share.
set -e

install() {
  cd "$1"
  if ! cmp -s package-lock.json node_modules/.installed-lock; then
    npm ci --no-audit --no-fund
    cp package-lock.json node_modules/.installed-lock
  fi
}

install /src/shared/contracts
install /src/backend
exec "$@"
