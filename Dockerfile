# ── Stage 1: the app (web/) ───────────────────────────────────────────────
# Type check, lint and test before building. If anything fails, the image
# never reaches Docker Hub, and so never reaches prod (docs/v2-plan.md §5.2).
FROM node:24-alpine AS web
WORKDIR /src
COPY tsconfig.base.json ./
COPY shared/contracts/package.json shared/contracts/package-lock.json shared/contracts/
RUN npm ci --prefix shared/contracts
COPY web/package.json web/package-lock.json web/
RUN npm ci --prefix web
COPY shared/contracts shared/contracts
COPY web web
RUN npm run check --prefix shared/contracts \
  && npm run check --prefix web \
  && npm run build --prefix web

# ── Stage 2: backend check ───────────────────────────────────────────
# Types (tsc), lint (architecture rules) and unit tests. The runtime stage
# copies the marker file from here, so the image is not built if this fails.
FROM node:24-alpine AS backend-check
WORKDIR /src
COPY tsconfig.base.json ./
COPY shared/contracts/package.json shared/contracts/package-lock.json shared/contracts/
RUN npm ci --prefix shared/contracts
COPY backend/package.json backend/package-lock.json backend/
RUN npm ci --prefix backend
COPY shared/contracts shared/contracts
COPY backend backend
RUN npm run check --prefix backend && touch /src/backend-checked

# ── Stage 3: the Chrome extension as a zip ────────────────────────────
# Made from extension/ with the backend's own code (platform/extension-package.ts: only the
# files the extension runs on, no tests, package.json or README), so the zip on offer always
# matches the deployed app. The backend serves it at /api/extension/whoareyou-utvidelse.zip,
# and the guide in the app (Innstillinger → Chrome-utvidelse) links to it.
FROM backend-check AS extension
COPY extension /src/extension
RUN node backend/src/build-extension-zip.ts /src/extension /src/downloads

# ── Stage 4: runtime (nginx + API, serves the app at /) ──────────────
FROM node:24-alpine

# Install nginx, and pull security fixes for the base image's system packages
# (openssl, zlib …) that are newer than the node:24-alpine tag itself.
RUN apk upgrade --no-cache && apk add --no-cache nginx

# Backend dependencies, and zod for the API contracts: backend/src/contracts.ts
# imports ../../shared/contracts/src, so zod must sit next to it.
WORKDIR /app/backend
COPY backend/package*.json ./
COPY shared/contracts/package.json shared/contracts/package-lock.json /app/shared/contracts/
# npm is only needed to install; remove it afterwards so its own bundled
# dependencies (pacote, sigstore, glob …) don't ship in the runtime image.
# entrypoint.sh calls knex directly instead of via npx.
RUN npm ci --omit=dev \
  && npm ci --omit=dev --prefix /app/shared/contracts \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /root/.npm

# Copy backend source (.js and .ts; Node runs the .ts files by stripping types)
COPY --from=backend-check /src/backend-checked /tmp/backend-checked
COPY backend/knexfile.js ./
COPY backend/src ./src
COPY shared/contracts/src /app/shared/contracts/src

# The app, built in stage 1. nginx serves / from here.
COPY --from=web /src/web/build /app/web

# The Chrome extension's zip, made in stage 3 (backend/src/platform/extension-package.ts)
COPY --from=extension /src/downloads /app/downloads

# Nginx config (v2.conf: the app from the built files; dev mounts nginx.v2-dev.conf over it)
COPY nginx.conf /etc/nginx/nginx.conf
COPY nginx.v2.conf /etc/nginx/v2.conf

# Uploads directory
RUN mkdir -p /app/uploads

# Entrypoint
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 80

CMD ["/entrypoint.sh"]
