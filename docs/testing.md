# Testing

Four kinds of tests, and one rule: **a test of today's behaviour comes before code is moved**.

| What | Where | Runs |
|---|---|---|
| **web**: types, lint, Vitest | `web/src/**/*.test.ts` | `npm run check` in `web/`, and in the Docker build |
| **backend unit**: types, lint, Vitest without a database | `backend/test/unit/` | `npm run check` in `backend/`, and in the Docker build |
| **backend API**: the real routes (`app.js`) against MySQL | `backend/test/api/` | by hand in Docker on the dev server, before a deploy |
| **web in a browser**: Playwright, behaviour and screenshots | `web/e2e/` | by hand in Docker on the dev server, before a deploy |

If `npm run check` fails in either package, the image is not built, so it never reaches Docker Hub or prod.

## When to run what

whoareyou is a personal app, and the dev server is a shared home server. The owner decided on 2026-12-08: test rarely, and fix what turns up.

- **Text, docs or a typo:** no tests.
- **While coding:** type checks and the unit tests for what you touched. No full suites, and no e2e unless you are working on that flow.
- **Before a batch goes to main** (and so to prod): one full run (backend, web-check and e2e) on the merged code. Fix what fails, then push.
- **A small UI fix on top of a batch that already passed** (spacing, one CSS rule, a wording): lint and Prettier on that file only, then it goes with the batch. A full run is for logic, backend or contract changes.
- **Screenshots:** run e2e with `--ignore-snapshots`, except when a page or component was redesigned on purpose. Then use `--update-snapshots` for those specs only, and look at a few of the pictures.
- **On the dev server**, every run goes through one lock, so only one runs at a time: `flock /tmp/way-test.lock sh <checkout>/scripts/isolated-test.sh …`. Parallel runs hung the server on 2026-12-08.

## Backend API tests

Run them on the dev server (the database and Node live in Docker there):

```sh
cd /var/www/whoareyou
docker compose --profile test run --rm backend-test                               # unit + API
docker compose --profile test run --rm backend-test npx vitest run --project api  # API only
docker compose --profile test run --rm backend-test npx vitest run test/api/events.test.ts
```

- **The database** is the `testdb` service: MySQL 8.0 in RAM (tmpfs), never the dev or prod database. `test/api/global-setup.ts` drops and recreates `whoareyou_test` and runs every migration on each run. It refuses to start unless `NODE_ENV=test` and the database name ends in `_test`.
- **Dependencies** for `backend/` and `shared/contracts/` are installed in named volumes the first time, and again only when a `package-lock.json` changes (`test/docker-entrypoint.sh`).
- **Files run one at a time** (one database), tests inside a file in order.
- **No calls out.** `GEOCODING=off` in the service stops address writes from asking Nominatim for coordinates, so addresses get no coordinates in the tests.

### Writing one

Use the helpers in `test/api/helpers.ts`:

- `createFamily(['Ola', 'Kari'])` registers a tenant through `/api/auth/register` and invites the rest with login, like the app does. Open registration is off unless the system setting is on, so it turns `registration_enabled` on for the test database first. Each member gets a token minted with the app's own `generateAccessToken`, which skips 2FA.
- Login, registration, invitations and member edits share a limit of 20 requests per 15 minutes per address. Behind the loopback proxy the address is read from `X-Forwarded-For`, so a file that makes many of them sends each from an address of its own (`freshAddress()` in `test/api/household.test.ts`).
- `as(member).post(url).send(body)`: a supertest request with that member's token.
- `settle()`: waits for work the routes do after responding (notifications, events).
- To see which events a write sent, subscribe with `on('*', …)` from `src/events/bus.ts` (`test/api/people-writes.test.ts` has an `eventsOf()` helper). A write through a service sends its own event and no `v1.changed`.
- `notificationsFor(member, type?)`: the notifications a member got.
- The access log writes in batches: `await flushAccessLog()` (`src/platform/access-log.ts`) before you look in `access_log`.

Each file makes its own families, so files do not depend on each other. Close the pool in `afterAll` with `db.destroy()`.

### Contracts

`test/api/contracts.test.ts` parses real responses with the schemas in `shared/contracts`, strictly: a field the API sends but the contract does not list fails the test. Change the route and the contract in the same commit.

### Route lists and households

Two tests walk every route on the Express app (`test/api/routes.ts`), so a new route is checked without anyone adding it:

- **`route-sweep.test.ts`** (S-05) locks three lists, each route with a one-line reason:
  - `PUBLIC`: answers without a login. The reason must match [security-model.md](security-model.md#public-by-design); every other route must answer 401, 403 or 404 without one.
  - `LOGIN_ONLY`: a limited member with every permission at «ingen» gets a 2xx with an empty body and made-up ids. Everything else must refuse that member.
  - `TOKEN`: what an AI token with scope `write` reaches (`checkApiTokenAccess`).

  **A new route that fails it** goes in the right list with its reason, or gets the check it is missing. A new public route also goes in security-model.md.
- **`cross-household.test.ts`** (S-06): household B has a row in every main area. Household A's admin calls every GET and DELETE route with B's ids, writes to B's rows, names them in A's own writes, and reads every list and picker with B's ids and text in the query. Every answer is 403 or 404 or leaves B out, and afterwards no row of B's has changed. A new id parameter needs B's row in `idFor`, or the route is skipped.

## Web in a browser (Playwright)

Run them on the dev server. They use the running Vite dev server (service `web`), so start it first if it is not up:

```sh
cd /var/www/whoareyou
docker compose up -d web
docker compose --profile test run --rm web-e2e                                             # all
docker compose --profile test run --rm web-e2e npx playwright test e2e/behaviour.spec.ts   # one file
docker compose --profile test run --rm web-e2e npx playwright test --update-snapshots      # new pictures
```

- **No database, no login.** `e2e/fixtures.ts` answers `/api/*` itself. «Signed in» means its fake `POST /api/auth/refresh` gives the browser a fake access token (`setSignedIn`); signed out, it answers 401. It also answers `/auth/me`, search, a made-up family's person list and person pages, the family graph from `e2e/tree.ts`, the map's photos and the post a photo opens, new people, relationships and person updates that stick for the test, an event stream that stays open, and 404 for the rest. A test that needs more data adds its own `page.route` (groups and the map: `e2e/groups.ts`). Map tiles from OpenStreetMap are answered with an empty tile, so no test uses the network. Pages that show dates freeze the clock (`page.clock.setFixedTime`). So does every picture at phone width, since the bottom bar has Gaver instead of Minner in November and December: the page specs use 5 December 2026, the style guide 15 June 2026.
- **Screenshots** (`e2e/screenshots/`, committed): every section of the style guide (`/_ui`) at phone and desktop width, the frame at 390, 900 and 1440 px, all in light and dark, and the open sheet, menu and search. A changed component shows up as changed PNGs in the diff. After a deliberate change, run with `--update-snapshots`, look at the new pictures, and commit them with the change.
- **Behaviour** (`e2e/behaviour.spec.ts`): keyboard and focus in Sheet, Menu, Combobox, ConfirmDialog and search, and what happens without a login.
- **Pages** (one spec per page, e.g. `e2e/people.spec.ts`): screenshots at each width, and that filters, search and actions work and end up in the URL. `e2e/tree.spec.ts` also covers phase 3's «done when»: find, open and edit a person on a phone, and add a parent from the tree.
- **Warm-up:** before the tests, `e2e/global-setup.ts` opens every page in `src/routes` once, so a freshly started Vite has compiled the app before all workers ask at once. Checks wait up to 10 s (not Playwright's 5), since the dev server is shared with other runs.
- The image (`mcr.microsoft.com/playwright`) must have the same version as `@playwright/test` in `web/package.json`. Change both together.
- The container runs as root. Afterwards the entrypoint gives the screenshots and `test-results/` to the owner of the share, so they can be deleted from Windows.

## Several checkouts at once (worktrees)

The compose services above test the repo itself, against the running dev server. A git worktree (a second checkout, e.g. one per agent working in parallel) is tested with `scripts/isolated-test.sh` instead. It runs everything in containers of its own (`way-<name>-*`, its own network, MySQL and Vite), so checkouts do not touch the dev containers or each other:

```sh
sh <checkout>/scripts/isolated-test.sh <name> web-check              # svelte-check, lint, unit tests
sh <checkout>/scripts/isolated-test.sh <name> backend                # tsc, lint and all backend tests
sh <checkout>/scripts/isolated-test.sh <name> e2e e2e/tree.spec.ts   # Playwright (args go to playwright test)
sh <checkout>/scripts/isolated-test.sh <name> down                   # remove its network and volumes
```

The first run of each kind installs packages into the checkout's own volumes (about a minute); later runs install only when a lockfile changed. `.gitattributes` keeps `*.sh` with LF line endings, so the entrypoints also run from a checkout made on Windows.

## Backend unit tests and lint

```sh
cd backend
npm run check        # tsc, ESLint, unit tests
npm run test:unit
```

`npm run lint` includes the architecture rules from [conventions.md](conventions.md#enforced-by-the-build):

- **table-ownership** (`eslint/table-ownership.js`): only the owner in `src/domain/ownership.ts` writes to a table. It warns for now, and `--max-warnings` in `package.json` is set to today's count (114, most of them in the older routers in `src/routes`). **When an area moves into `domain/`, lower the number** so it can only go down. It becomes an error when those routers are gone.
- **No `setInterval`** outside `platform/scheduler.ts`. Timed jobs go in `src/jobs.ts`.

## On Windows

Run Vitest from `Z:\…` with a capital Z (PowerShell `Set-Location Z:\whoareyou\backend`). If the drive letter's case differs between paths, Vitest loads itself twice and fails with "failed to find the current suite".
