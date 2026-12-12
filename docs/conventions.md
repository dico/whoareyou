# Code conventions

The rules that keep the backend and the app from growing two of everything. They apply to every change. UI look and behaviour is in [design.md](design.md), and the component catalogue is in [web/README.md](../web/README.md#components).

## Before you add something

1. **Search for it first.**
   - Backend: `backend/src/domain/<area>/` (`service.ts`, `queries.ts`, `access.ts`) and `backend/src/platform/`.
   - App: `web/src/lib/ui/` (design system), `web/src/lib/domain/` (app pieces), `web/src/lib/api/queries/<area>.ts` (data) and `web/src/lib/ui/format.ts` (formatting).
2. **Extend what nearly fits.** Add a prop, a parameter or an option instead of making a second function or component that looks or works almost the same.
3. **If it really is new,** put it in the one place the table below names. Add it to the catalogue (and `/_ui` for `lib/ui`) in the same commit.

## One place per thing

| Need | The one place | Never |
|---|---|---|
| Write to a table | The owner's `domain/<area>/service.ts` (owners in `domain/ownership.ts`) | `db('<table>')` writes in a route, an import or another area |
| Who may see which people and posts | `visibleContacts(ctx)` in `domain/contacts/access.ts`, `visiblePosts(ctx)` in `domain/posts/access.ts`. The older routers use `utils/visibility.js` and `utils/sensitive.js` with the same rules: change both | Own `WHERE` clauses for visibility |
| Who may edit a post or change its audience | `mayEditPost`, `mayChangeAudience` in `domain/posts/access.ts` | Checks in routes or pages |
| Who may see which gifts (gift secrecy) | `visibleOrders` / `hideOwnSurprises` in `domain/gifts/access.ts` | Filtering gifts anywhere else ([security-access.md](security-access.md#gifts-are-secret-from-their-recipients)) |
| What a role may do | `can()` / `requirePermission()` in `domain/auth/permissions.ts`; the action list in `shared/contracts/src/permissions.ts` | `role === 'admin'` checks for actions in the list |
| Who is «nær» (family, followed people and groups) | `buildCloseness` in `domain/contacts/closeness.ts` | Own family or favourite checks in timeline, memories or notifications |
| Which sections and tabs a person page has | `domain/contacts/profile.ts` | Pages guessing whether a card should show |
| Who gets a notification | `events/subscribers/notifications.ts` (rules per `source`) and `domain/notifications/rules.ts` | Creating notifications or push in routes and services |
| Side effects of a write (notify, realtime) | A subscriber in `events/subscribers/`, fed by events from `withTx` | Side effects inside a service |
| Timed jobs | `src/jobs.ts`, run by `platform/scheduler.ts` | `setInterval` |
| Errors | `AppError` family in `platform/errors.ts`; codes in `shared/contracts/src/errors.ts` | `res.status(…).json({…})` shapes of your own |
| Images (resize, WebP, rotate) | `services/image.js` | `sharp` directly |
| E-mail | `services/email.js` | `nodemailer` directly |
| Fetching a remote page or image (SSRF-safe) | `platform/remote-image.ts` | `fetch` of a user-supplied URL |
| Columns that point to a person (merge) | `CONTACT_REFERENCES` in `domain/contacts/merge.ts` (a test checks it against the foreign keys) | Merge code that lists tables itself |
| Tables in the backup | `domain/export/tables.ts` (with, or `LEFT_OUT` with the reason; a test fails on a missing table) | — |
| API calls (app) | `lib/api` (`client.ts`, `queries/<area>.ts`, `mutations.ts`) | `fetch` in components and pages |
| Dates, numbers, amounts, age | `lib/ui/format.ts` | `toLocale…String` in pages |
| Links and images from user data | `safeHref()` in `lib/safe-href.ts` | Raw `href={…}` from data |
| CSV | `toCsv` / `csvCell` in `lib/ui/data-table.ts` (escapes formulas) | Joining strings with commas |
| Dialogs and confirmation | `Sheet`, `confirmDialog()`, `toast()` | `confirm()`, `alert()`, own modals |
| Colours, spacing, radius, fonts | Tokens in `lib/ui/tokens.css` | Hex or px in pages and `lib/domain` |
| Texts | `t('area.key')` with keys in `nb.json` and `en.json` | Strings in markup |

## Backend

**Layers:** `http/routes/*.ts` → `domain/<area>/` → `platform/`.

- **Routes are thin.** A route parses input with the contract (`http/parse.ts`), calls one service function, and answers. It has no database access.
- **`ctx`, not `req`.** Middleware builds `ctx` (`platform/ctx.ts`) once: `{ tenantId, actor, userId, … }`. `actor` is `user`, `apiToken`, `portalGuest` or `system`. Services and visibility filters take `ctx`, so AI tokens, import and users get the same rules. `asSource(ctx, 'import')` marks import.
- **Services in `domain/<area>/`:**
  - `service.ts` writes.
  - `queries.ts` reads.
  - `access.ts` decides who sees what.
  - Pure rules sit in their own file with unit tests (`planning.ts`, `memories.ts`, `families.ts`).
- **Transactions and events.** `withTx(ctx, async (tx, emit) => …)` (`platform/tx.ts`) sends events only after commit.
  - Events are typed (`post.created`, `gift.order.changed`, `group.changed` …), and each carries `source`: `ui`, `import`, `portal`, `api-token` or `system`.
  - Side effects live in the subscribers: `notifications` (the only place that decides who is notified) and `realtime`.
- **Error format:** `{ error: message, code, fields? }`. Throw `ValidationError`, `NotFoundError`, `ConflictError`, `ForbiddenError` …; `http/middleware/error.ts` answers.
- **TypeScript** runs directly on Node 24 (type stripping). Only erasable syntax: no `enum`, `namespace` or parameter properties.
- **Older routers (`src/routes/*.js`).** The app and AI tokens still reach some endpoints through them, and they call the domain services.
  - New code never goes there.
  - When you change a write in one of them, move it into the owner's service, and lower `--max-warnings` in `backend/package.json`.
  - `events/v1-bridge.ts` turns their writes into coarse `v1.changed` realtime events until they are gone.
- **Migrations:** additive by default. Numbering and how to make one: [database.md](database.md#migration-conventions).

## Frontend (`web/`)

**Layers:** `routes/` → `lib/domain/` → `lib/ui/` (plus `lib/api`, `lib/i18n`). Who may import what is in [web/README.md](../web/README.md#layout).

- **Pages only assemble components.** They do layout (grid/stack), but have no colours, px or fonts of their own. Stylelint checks this.
- **`lib/ui`** is the design system. Each pattern has exactly one component:
  - One `Sheet` (bottom on a phone, dialog on desktop). Only one is open at a time; `confirmDialog()` may open over it.
  - One `Field` family, one `Combobox` that every picker builds on, one `Menu`, one `DataTable`.
- **`lib/domain`** holds app pieces built from `ui`: rows, cards, pickers and the edit sheets. Every page that edits the same thing opens the same sheet.
- **Data:**
  - Reads are queries in `lib/api/queries/<area>.ts`.
  - Writes are mutations, and each says which queries it makes stale.
  - Small changes (status, check marks) are optimistic. Old data shows while new loads, with `Skeleton` instead of spinners.
- **Always fresh.** The SSE client makes queries stale when the server says something changed. Data is also refetched on focus and reconnect, so nobody needs to reload.
- **URL state.** Tabs, filters and the selected item are in the URL, so links and the back button work.
- **Types a page imports** go in `.ts` files, not in a component's `<script module>` (typed ESLint can't see those).
- **Accessibility:**
  - Focus is managed in sheets and menus.
  - Touch targets are at least 44 px.
  - Status is always a dot plus words, never colour alone.

## Realtime

1. A service commits and emits an event. The `realtime` subscriber sends a short message to the tenant's open clients, for example `{ type, keys: [["posts"], ["contact", uuid, "posts"]] }`.
2. **The message carries no data.** The client refetches through the normal API, where visibility applies, so realtime can never leak.
3. Notifications and account changes go only to that user's connections.
4. The stream ends when the access token expires. The client renews and reconnects, and refetches everything only after an error.
5. nginx: `/api/events` needs `proxy_buffering off` and passes `X-Accel-Buffering: no` to the proxy in front.

## Enforced by the build

`npm run check` runs in the Docker build, so a broken check never reaches prod.

- **Backend ESLint:**
  - `table-ownership`: writes outside the owner. It warns, with a ratchet in `--max-warnings`.
  - No `setInterval` outside the scheduler.
- **Web ESLint:**
  - No `fetch` outside `lib/api`.
  - No `confirm` or `alert`.
  - Links go through `resolve()`.
- **Stylelint:** colour literals only in `tokens.css`. In `routes/` and `lib/domain/`, spacing, radius and font size must use tokens.
- **svelte-check** with `--fail-on-warnings`. `t()` keys are typed, so a misspelt key fails the check.

There is no dependency-cruiser or jscpd. Layering and duplication are kept by review and by this document.

## Done means

1. The contract is in `shared/contracts`.
2. The logic is in the service, and the route is thin.
3. The event is emitted, and side effects are in a subscriber.
4. The rule has a test. For notifications: who is notified for each `source`.
5. The screen uses existing components. Anything new is in the catalogue and on `/_ui`.
6. `npm run check` is green. When to run API and browser tests: [testing.md](testing.md#when-to-run-what).
7. The docs are updated in the same commit, describing how things are now.
