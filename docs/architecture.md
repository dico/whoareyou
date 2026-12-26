# Architecture

## Tech Stack

| Layer | Technology | Notes |
|-------|-----------|-------|
| App | SvelteKit 3 (Svelte 5, TypeScript), TanStack Query, Leaflet | A static single-page app in `web/`, built with Vite, served at `/` |
| API contracts | zod schemas in `shared/contracts` | Used by both the app and the backend |
| Backend | Node.js 24, Express 5, Knex.js | ES modules; `.js` and `.ts` (Node strips the types) |
| Database | MySQL 8+ | External server, Knex migrations |
| Images | sharp | WebP conversion, thumbnails, EXIF stripping |
| Auth | bcrypt + JWT + TOTP + Passkeys | 15-min access token kept in memory, 30-day refresh token in an httpOnly cookie |
| Email | nodemailer | SMTP config stored in `system_settings` |
| Push | web-push | VAPID keys in `system_settings` |
| Maps | Leaflet + OpenStreetMap/Nominatim | No API key required |
| Deployment | Docker (Alpine + nginx) | Single container: nginx + Node.js |

## Project Structure

```
whoareyou/
├── web/                      # The app (SvelteKit SPA). See web/README.md
│   ├── src/lib/ui/           # Design system: tokens and components
│   ├── src/lib/domain/       # App pieces built from ui, and their logic
│   ├── src/lib/api/          # API client, login, live updates, queries
│   ├── src/lib/i18n/         # t() and the language
│   ├── src/locales/          # nb.json, en.json
│   ├── src/routes/           # Pages
│   ├── static/               # sw.js, manifest.json, icons
│   └── e2e/                  # Playwright tests and screenshots
├── shared/contracts/         # zod schemas for every API answer and request
├── backend/
│   ├── src/app.js            # Express app: middleware and routes
│   ├── src/index.js          # Starts the server and the timed jobs
│   ├── src/jobs.ts           # Timed jobs
│   ├── src/http/             # Typed routes, error handler, refresh cookie
│   ├── src/routes/           # The older Express routers
│   ├── src/domain/           # Services and queries per area
│   ├── src/events/           # Event bus and subscribers
│   ├── src/platform/         # ctx, errors, transactions, scheduler, safe fetch
│   ├── src/middleware/       # Auth, tenant, access control, portal, uploads
│   ├── src/services/         # Email, images, geocoding, notifications
│   ├── src/utils/            # Helpers (visibility, sensitive, IP, audit …)
│   ├── src/migrations/       # Knex migrations
│   └── test/                 # unit/ and api/ (Vitest)
├── docs/                     # This documentation
├── scripts/                  # isolated-test.sh
├── nginx.conf                # nginx in the container: /api, /uploads, includes v2.conf
├── nginx.v2.conf             # The app from the built files (prod)
├── nginx.v2-dev.conf         # The app from the Vite dev server (dev)
├── Dockerfile                # Checks, builds the app, runtime image
├── docker-compose.yml        # Development and tests
└── docker-compose.prod.yml   # Production
```

## Backend

### Request Flow
```
Client → nginx → Express
                   ├── Helmet, CORS, JSON body
                   ├── accessControl (IP and country whitelist, every /api and /uploads request)
                   ├── Rate limits (20 req/15 min on login routes, 1000 req/15 min on the API)
                   ├── authenticate (JWT or API token, checks the session)
                   ├── tenantScope (sets req.tenantId)
                   └── Route handler
```

### Middleware
1. **Helmet**: security headers on the API's answers
2. **CORS**: configurable via `CORS_ORIGIN`
3. **accessControl** (`middleware/access-control.js`): system-wide IP and country whitelist
4. **Rate limiting**: `express-rate-limit`, with own limits for login, portal, signage, public wishlists and export
5. **authenticate** (`middleware/auth.js`): verifies the JWT, checks that the session is still active, loads the user. API tokens (`way_…`) go through `utils/api-token-policy.js`
6. **tenantScope** (`middleware/tenant.js`): sets `req.tenantId`
7. **portalAuthenticate** (`middleware/portal-auth.js`): a separate chain for portal guests

### Layers
- **`http/routes/*.ts`**: thin typed routes for the app. They parse the request with the contracts, call `domain/`, and answer.
- **`routes/*.js`**: the older Express routers. The app still writes through many of them, and AI tokens use them.
- **`domain/<area>/`**: `service.ts` writes, `queries.ts` reads. Only the owner of a table writes to it (`domain/ownership.ts`, an ESLint rule warns).
- **`platform/`**: `ctx` (who is asking), errors, transactions, the scheduler, and the safe fetch for remote pages and pictures (`remote-image.ts`).
- **`events/`**: a typed event bus. The subscribers send notifications (`notifications.ts`) and tell open screens what changed (`realtime.ts`, over `/api/events`). `v1-bridge.ts` turns each successful write through the older routers into a `v1.changed` event for that area, so the app updates for those writes too.
- **`jobs.ts`**: timed jobs, run by `platform/scheduler.ts`: session cleanup and the hourly notifications (birthdays, reminders, anniversaries, memories, then the e-mail digest). Run one by hand with `node src/run-job.ts <name>`.

### Route Modules
| Prefix | Files | Description |
|--------|-------|-------------|
| `/api/auth` | `routes/auth.js` | Login, refresh cookie, 2FA, passkeys, sessions, household, members, invitations, permissions |
| `/api/contacts` | `routes/contacts.js`, `http/routes/contacts.ts` | Contacts, fields, search, directory, person page, tools |
| `/api/reports` | `http/routes/contacts.ts` | The contact overview (table) |
| `/api/posts` | `routes/posts.js`, `http/routes/posts.ts` | Write posts, comments, reactions; timeline, memories, photo map, duplicates |
| `/api/calendar` | `http/routes/posts.ts` | «Snart» (upcoming dates) |
| `/api/relationships` | `routes/relationships.js`, `http/routes/contacts.ts` | Relationships, family graph, suggestions, consistency |
| `/api/addresses` | `routes/addresses.js` | Addresses, geocoding, map, merge |
| `/api/labels` | `routes/labels.js` | Labels, batch add and remove |
| `/api/companies` | `routes/companies.js`, `http/routes/groups.ts` | Groups: CRUD, members, group page, dates, duplicates |
| `/api/life-events` | `routes/life-events.js` | Life events |
| `/api/reminders` | `routes/reminders.js` | Reminders |
| `/api/notifications` | `http/routes/notifications.ts` | Notification feed, read marks, rules, push devices |
| `/api/gifts` | `routes/gifts.js`, `http/routes/gifts.ts` | Products, events, orders, wishlists, gift plan, share links |
| `/api/public/wishlists` | `routes/public-wishlists.js` | Shared wishlist (no auth) |
| `/api/circles` | `routes/circles.js` | Visibility circles |
| `/api/api-tokens` | `routes/api-tokens.js` | Short-lived tokens for AI agents |
| `/api/media` | `http/routes/media.ts` | Remote pictures through the safe fetch |
| `/api/events` | `http/routes/events.ts` | Server-Sent Events for the app |
| `/api` | `routes/uploads.js` | Photo and media upload |
| `/api/import` | `routes/import.js` | MomentGarden ZIP import |
| `/api/export` | `routes/export.js` | Data and full backup (admins) |
| `/api/books` | `routes/books.js` | Photo books |
| `/api/system` | `routes/system.js` | System admin: households, settings, SMTP, IP security |
| `/api/portal` | `routes/portal.js` | Portal guests: login, timeline, comments, reactions |
| `/api/portal-admin` | `routes/portal-admin.js` | Portal guests and share links |
| `/api/signage` | `routes/signage.js` | Info screens: settings and the public feed |

The app has no pages yet for the family portal, the photo book or the MomentGarden import. Their data and API are still there; the pages are listed in [todo.md](todo.md#later-phase-8-pages-that-went-with-v1).

### Services
| Service | File | Purpose |
|---------|------|---------|
| Image processing | `services/image.js` | `processImage()`: resize, WebP, medium size, thumbnail, EXIF strip |
| Email | `services/email.js` | `sendEmail()`, `sendLoginNotification()` via nodemailer |
| Geocoding | `services/geocoding.js` | Address → lat/lng via Nominatim |
| Country of an IP | `platform/geoip.ts` | IP → country from a local DB-IP file ([security-network.md](security-network.md#country-lookups)) |
| Notifications | `services/notification-*.js` | Generate, e-mail digest, push, texts |

### Configuration
All config is in `config/index.js`, from environment variables:
- `JWT_SECRET`: token signing key (required in production: at least 32 characters, and none of the examples in the repo)
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`: database
- `CORS_ORIGIN`: allowed origins (required in production)
- `UPLOADS_DIR`: file storage path
- `TRUSTED_IP_RANGES`: fallback trusted IPs
- `MAX_FILE_SIZE`: upload limit (default 100MB)
- `WEBAUTHN_RP_ID`, `WEBAUTHN_RP_NAME`, `WEBAUTHN_ORIGIN`: passkeys

## The App (`web/`)

A SvelteKit single-page app, built to static files (`adapter-static`, with `200.html` as the fallback for every path). Folders, components and build rules are in [web/README.md](../web/README.md). UI rules are in [design.md](design.md), code rules in [conventions.md](conventions.md), and every component is shown at `/_ui`.

- **API calls** only go through `src/lib/api`. Reads are TanStack queries in `lib/api/queries/<area>.ts`; answers are parsed with the contracts.
- **Live updates:** `lib/api/realtime.svelte.ts` listens on `/api/events`. Each message names the query keys that changed, and those queries are fetched again.
- **Sign-in** (`lib/api/auth.ts`): on every page load the app calls `POST /api/auth/refresh`, which reads the httpOnly cookie and returns an access token. The access token is kept in memory only. A 401 renews it once. Tabs take turns renewing (Web Locks) and tell each other about sign-in, sign-out and household switches (`BroadcastChannel`). Details in [security-auth.md](security-auth.md#session-cookie).
- **Public pages** (`/w/<token>` for a shared wishlist, `/signage/<token>` for an info screen) work without sign-in.
- **Old addresses** (v1's paths, and `/v2/…` from before the switch) are sent on to the same page by `lib/domain/redirects.ts`. Other unknown paths show «Fant ikke siden».
- **Push:** `static/sw.js` shows pushes and opens the link on a tap. `manifest.json` and the icons make it installable.
- **Texts:** `t('area.key')` with keys from `src/locales/nb.json` and `en.json`.

## Multi-Tenancy

Every data table includes `tenant_id`. The middleware chain ensures:
1. The JWT contains `tenantId` (set at login)
2. `tenantScope` sets `req.tenantId`
3. Every query filters `WHERE tenant_id = req.tenantId`

Users can be members of several tenants (households) through `tenant_members`. Switching needs membership; system admins cannot bypass it. The auth middleware checks the membership on every request for a non-home tenant. The household a user switched to is stored on the session (`sessions.active_tenant_id`), so a refresh keeps it.

## Deployment

### Docker (Single Container)
```
Dockerfile
  ├── Stage 1 (web): npm run check + build of web/ and shared/contracts
  ├── Stage 2 (backend-check): tsc, lint and unit tests of backend/
  ├── Stage 3 (extension): the Chrome extension as a zip
  └── Stage 4 (runtime, node:26-alpine; every stage and the dev and test containers use node:26-alpine):
        ├── Backend: Node.js on port 3000
        ├── The app: built files in /app/web
        ├── nginx: port 80 (the app, /api and /uploads proxied to Node)
        └── entrypoint.sh: migrations → nginx → Node
```

If a check fails, the image is not built.

### Environment
- **Development**: `docker-compose.yml`. The `app` service mounts `backend/src` (Node runs with `--watch`), and the `web` service runs Vite with hot reload. nginx in `app` sends the app's paths to Vite (`nginx.v2-dev.conf`).
- **Production**: `docker-compose.prod.yml` with the image from Docker Hub. `pulse.json` in the root describes the app and its settings for Pulse (the home server's dashboard); `.env.example` has a comment for each setting.
- Migrations run on every container start.

### Pulse (monitoring)
The app reports what only it knows to Pulse's «App events» (`backend/src/platform/pulse.ts`, guide: https://pulse.krokenlab.no/api/docs/integrate.md). A timed job (`pulse`, every 5 minutes, started in `index.js`) sends every check, also those that are fine, with `expect_every_minutes`, so Pulse alerts when the app goes quiet. The checks (`platform/health-checks.ts`), with stable keys:

- `database`: answers `SELECT 1` (critical). The others are marked `caused_by: database` while it is down.
- `mail`: whether the last e-mail went out (critical: sign-in codes go by e-mail). Only when SMTP is set up; a refused recipient does not count.
- `job.<name>`: whether the timed job's last run worked (warning).
- `storage`: room left on the uploads disk (warning under 2 GB or 5 %, critical under 500 MB).
- `geoip`: the country database ([security-network.md](security-network.md#country-lookups)): critical when it is missing and a country whitelist is set, warning when it is over two months old.
- `security.<kind>`: a security alert of that kind went to the admins in the last hour (warning; [security-auth.md](security-auth.md#security-alerts)). Other areas add checks with `addChecks`.

The address and key (`pae_…`, made on the app's page in Pulse → ⋯ → App events) come from `PULSE_EVENTS_URL` / `PULSE_EVENTS_KEY`, or else from Systemadministrasjon → Overvåking, which also shows the checks and has «Send test». Texts are Norwegian and never name a person. The rate limits are watched by a Pulse monitor on `GET /api/health/limits` instead (http/rate-watch.ts).
