# web: WhoareYou

SvelteKit 3 (Svelte 5, TypeScript) as a single-page app at `/`, in the same container and on the same domain as the API (`/api`). It replaced v1 (vanilla JS in `frontend/`, removed in phase 7). The plan is [docs/v2-plan.md](../docs/v2-plan.md), and the design is [_design/a-oversikt](../_design/a-oversikt/).

## Run it

**On the dev server (easiest):** the `web` service in `docker-compose.yml` (container `whoareyou-web`) runs Vite with hot reload. The app's nginx sends everything that is not `/api` or `/uploads` to it, so the app is at **https://whoareyou.dev.krokenlab.no/** (home network only, through Nginx Proxy Manager on KrokenProd); it is also at **http://192.168.1.210:7650/**, where Vite proxies `/api` and `/uploads` to the `app` service. It also works from a phone on the home network. Start or restart it with `docker compose up -d web` in `/var/www/whoareyou`. `node_modules` live in named volumes, so the Linux binaries don't mix with the Windows ones in the shared folder.

**Locally:**

```sh
npm run setup            # from the repo root: npm ci in shared/contracts and web
npm run dev:web          # Vite on http://localhost:5173/
npm run check            # types, Prettier, ESLint, Stylelint, Vitest (also runs in the Docker build)
```

Set `web/.env.local` (gitignored) to point the dev server at a running API:

```
DEV_PROXY_TARGET=http://192.168.1.210:7600
```

Vite proxies `/api` and `/uploads` to that address. That means the app and the API share one origin in dev, just like in prod.

**Windows:** run npm scripts from `Z:\…` with a capital Z. If the drive letter's case differs between paths, Vitest loads itself twice and fails with "failed to find the current suite".

## Layout

| Folder            | What                                                                                                                     | May import       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| `src/lib/ui/`     | Design system: tokens and the catalogue in plan §4.5 (`AppShell`, `Sheet`, `Menu`, `Field` …). See them all at `/_ui`    | `lib/i18n` only  |
| `src/lib/i18n/`   | `t()` with typed keys, the language, `tHtml()` for the few texts with markup                                             | `#locales`       |
| `src/lib/domain/` | App pieces built from `ui` (menu, `PersonRow`, `PostCard` …) and their logic (`people.ts`)                               | `ui`, `api`      |
| `src/lib/api/`    | `client.ts` (API calls), `auth.ts` (the shared login), `realtime.svelte.ts` (SSE), `queries/<area>.ts`, the query client | `#contracts`     |
| `src/routes/`     | Pages. Only assemble components: no colours, px or fonts                                                                 | everything above |
| `e2e/`            | Playwright: behaviour and screenshots of the style guide and the pages (docs/testing.md)                                 |                  |

- `#lib/*` maps to `src/lib/*`, through subpath imports in `package.json`.
- `#contracts` maps to `../shared/contracts/src`, through `paths` in `tsconfig.json` and `resolve.alias` in `vite.config.ts`. This is not an npm link, because symlinks don't work on the SMB share.
- `#locales` maps to `src/locales` the same way.

## Components

The catalogue is in plan §4.5, and every component is shown in its states at **`/_ui`** (light and dark). Before making a new one, check there: extend what nearly fits instead of making a variant.

- **One sheet** (`Sheet`, on `<dialog>`): from the bottom on a phone, a dialog on larger screens. Only one is open at a time. `confirmDialog()` (`ConfirmDialog`) may open over it.
- **`toast()`** for receipts and undo, **`confirmDialog()`** before something that cannot be undone. Both are shown by hosts in the layout.
- **`Menu`** shows its items in a `Sheet` on a phone.
- **Forms:** `Input`, `Textarea`, `Select`, `DateInput` and `Combobox` sit in `Field`, which draws the label, hint, error and frame. `Combobox` is the base for every picker: the caller does the search.
- **Pickers and edit sheets** (`lib/domain`): `PersonPicker` (search, or a new person from the typed name), and `PersonSheet`, `ContactFieldSheet`, `AddressSheet` and `RelationSheet`. The person page and the tree open the same sheets. Errors from the API go next to the field, or in `FormError`.
- **Work surfaces** (the tree): `pageMeta.bleed = true` lets the page fill the space beside the menu. `TreeCanvas` pans, zooms and has the minimap and hints; `TreeNode` is one card; `SidePanel` is the panel beside it (a sheet that peeks from the bottom on a phone). Sections in it can use `@container panel (…)`.
- **Resizing:** `ResizeHandle` on the edge of a sidebar or panel. The menu and the tree's panel use it; the width is kept in `localStorage`.
- **Types a page imports** go in a `.ts` file (`lib/ui/menu.ts`, `lib/domain/people.ts`), not in a component's `<script module>`: ESLint's type checks cannot see those and treat them as `any`.
- **Links built from a string:** `v2Path('/contacts/…')` from `lib/domain/nav.ts`, where SvelteKit's typed `resolve()` does not know the path. Old addresses (v1's) are sent on to the same page by `lib/domain/redirects.ts`; `[...rest]` shows «Fant ikke siden» for the rest.

## Texts

Every text a user sees goes through `t('area.key', { param })` from `#lib/i18n/i18n.svelte.ts`. The keys are typed from `src/locales/nb.json`, so a misspelt key fails `npm run check`.

- **New texts** go in both `nb.json` and `en.json`, under the area they belong to. The frame of the app is under `shell`, generic component texts under `ui`. A test fails if a language is missing a key or a `{placeholder}`.
- **`t()` returns plain text.** Svelte escapes it when it is shown, so params are safe. For the few texts with markup, use `{@html tHtml(key, params)}`: it escapes the params.
- **The language:** `localStorage.locale`, then the user's setting from `/api/auth/me`. Norwegian is bundled, and English is loaded when someone picks it.
- Dates and numbers go through `lib/ui/format.ts`, which follows the language.

## Rules the build enforces

- **ESLint:** no `fetch` outside `src/lib/api`, and no `confirm`/`alert`. Links go through `resolve()`, except inside `lib/ui`, which receives resolved hrefs.
- **Stylelint:** colour literals only in `src/lib/ui/tokens.css`. In `routes/` and `lib/domain/`, spacing, radius and font sizes must use tokens, and `font-family` and `box-shadow` are not allowed.
- **svelte-check** runs with `--fail-on-warnings`.

## Production

- The Dockerfile's first stage runs `npm run check` and `npm run build`. The output (`build/`, with `200.html` as the SPA fallback) is copied to `/app/web`.
- nginx serves `/` from there (`nginx.v2.conf`; dev proxies to Vite with `nginx.v2-dev.conf`).
  - `/_app/immutable/*` is cached for a year.
  - `/signage/*` may be shown in a frame; every other page may not.
  - Everything else revalidates.
  - Unknown paths get `200.html`.
