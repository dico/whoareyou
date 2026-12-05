# Testing

Three kinds of tests, and one rule: **a test of today's behaviour comes before code is moved** (docs/v2-plan.md, phase 1).

| What | Where | Runs |
|---|---|---|
| **web**: types, lint, Vitest | `web/src/**/*.test.ts` | `npm run check` in `web/`, and in the Docker build |
| **backend unit**: types, lint, Vitest without a database | `backend/test/unit/` | `npm run check` in `backend/`, and in the Docker build |
| **backend API**: the real routes (`app.js`) against MySQL | `backend/test/api/` | by hand in Docker on the dev server, before a deploy |

If `npm run check` fails in either package, the image is not built, so it never reaches Docker Hub or prod.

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

### Writing one

Use the helpers in `test/api/helpers.ts`:

- `createFamily(['Ola', 'Kari'])` registers a tenant through `/api/auth/register` and invites the rest with login, like the app does. Each member gets a token minted with the app's own `generateAccessToken`, which skips 2FA.
- `as(member).post(url).send(body)`: a supertest request with that member's token.
- `settle()`: waits for work the routes do after responding (notifications, events).
- `notificationsFor(member, type?)`: the notifications a member got.

Each file makes its own families, so files do not depend on each other. Close the pool in `afterAll` with `db.destroy()`.

### Contracts

`test/api/contracts.test.ts` parses real responses with the schemas in `shared/contracts`, strictly: a field the API sends but the contract does not list fails the test. Change the route and the contract in the same commit.

## Backend unit tests and lint

```sh
cd backend
npm run check        # tsc, ESLint, unit tests
npm run test:unit
```

`npm run lint` includes the architecture rules from plan §5.2:

- **table-ownership** (`eslint/table-ownership.js`): only the owner in `src/domain/ownership.ts` writes to a table. It warns for now, and `--max-warnings` in `package.json` is set to today's count (298, all in v1 routes). **When an area moves into `domain/`, lower the number** so it can only go down. It becomes an error when v1's routes are gone.
- **No `setInterval`** outside `platform/scheduler.ts`. Timed jobs go in `src/jobs.ts`.

## On Windows

Run Vitest from `Z:\…` with a capital Z (PowerShell `Set-Location Z:\whoareyou\backend`). If the drive letter's case differs between paths, Vitest loads itself twice and fails with "failed to find the current suite".
