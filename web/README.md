# web: WhoareYou

SvelteKit 3 (Svelte 5, TypeScript) as a single-page app at `/`, in the same container and on the same domain as the API (`/api`). The code rules are in [docs/conventions.md](../docs/conventions.md), the UI rules in [docs/design.md](../docs/design.md), and the design drafts in [_design/a-oversikt](../_design/a-oversikt/).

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
| `src/lib/ui/`     | Design system: tokens and the components in the catalogue below. See them all at `/_ui`                                  | `lib/i18n` only  |
| `src/lib/i18n/`   | `t()` with typed keys, the language, `tHtml()` for the few texts with markup                                             | `#locales`       |
| `src/lib/domain/` | App pieces built from `ui` (menu, `PersonRow`, `PostCard` …) and their logic (`people.ts`)                               | `ui`, `api`      |
| `src/lib/api/`    | `client.ts` (API calls), `auth.ts` (the shared login), `realtime.svelte.ts` (SSE), `queries/<area>.ts`, the query client | `#contracts`     |
| `src/routes/`     | Pages. Only assemble components: no colours, px or fonts                                                                 | everything above |
| `e2e/`            | Playwright: behaviour and screenshots of the style guide and the pages (docs/testing.md)                                 |                  |

- `#lib/*` maps to `src/lib/*`, through subpath imports in `package.json`.
- `#contracts` maps to `../shared/contracts/src`, through `paths` in `tsconfig.json` and `resolve.alias` in `vite.config.ts`. This is not an npm link, because symlinks don't work on the SMB share.
- `#locales` maps to `src/locales` the same way.

## Components

Every component is shown in its states at **`/_ui`** (light and dark). Before making a new one, check the catalogue: extend what nearly fits (a prop, a tone, a size) instead of making a variant. A new component goes in the catalogue and on `/_ui` in the same commit.

- **One sheet** (`Sheet`, on `<dialog>`): from the bottom on a phone, a dialog on larger screens. Only one is open at a time. `confirmDialog()` (`ConfirmDialog`) may open over it.
- **`toast()`** for receipts and undo, **`confirmDialog()`** before something that cannot be undone. Both are shown by hosts in the layout.
- **`Menu`** shows its items in a `Sheet` on a phone.
- **Forms:** `Input`, `Textarea`, `Select`, `DateInput` and `Combobox` sit in `Field`, which draws the label, hint, error and frame. `Combobox` is the base for every picker: the caller does the search.
- **Pickers and edit sheets** (`lib/domain`): `PersonPicker` (search, or a new person from the typed name), and `PersonSheet`, `ContactFieldSheet`, `AddressSheet` and `RelationSheet`. The person page and the tree open the same sheets. Errors from the API go next to the field, or in `FormError`.
- **Work surfaces** (the tree): `pageMeta.bleed = true` lets the page fill the space beside the menu. `TreeCanvas` pans, zooms and has the minimap and hints; `TreeNode` is one card; `SidePanel` is the panel beside it (a sheet that peeks from the bottom on a phone). Sections in it can use `@container panel (…)`.
- **Resizing:** `ResizeHandle` on the edge of a sidebar or panel. The menu and the tree's panel use it; the width is kept in `localStorage`.
- **Types a page imports** go in a `.ts` file (`lib/ui/menu.ts`, `lib/domain/people.ts`), not in a component's `<script module>`: ESLint's type checks cannot see those and treat them as `any`.
- **Links built from a string:** `v2Path('/contacts/…')` from `lib/domain/nav.ts`, where SvelteKit's typed `resolve()` does not know the path. Old addresses (v1's) are sent on to the same page by `lib/domain/redirects.ts`; `[...rest]` shows «Fant ikke siden» for the rest.

### Catalogue (`lib/ui`)

| Component                                                        | Use it for                                                                                                      |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `AppShell`                                                       | The frame: side menu (desktop), rail (tablet), top bar and bottom bar with + (phone)                            |
| `PageHeader`                                                     | Title, overline and actions (`phoneTitle` for the top bar)                                                      |
| `Toolbar`                                                        | The row above a list: search, buttons, menus, `Segmented`, one height                                           |
| `Card`, `CardHeader`                                             | A surface with border. `flush` for cards of rows, `tone="highlight"`                                            |
| `List`, `Row`                                                    | Rows with start (avatar, icon), title, subtitle and end; link, button or plain; `menu` adds ⋯                   |
| `Avatar`, `AvatarStack`                                          | Picture or initials coloured from the name                                                                      |
| `Button`, `IconButton`                                           | Primary, tonal, secondary, ghost, danger. Never `size=sm` beside an `Input` ([design.md §5](../docs/design.md)) |
| `Tabs`, `Segmented`                                              | Page tabs as links (state in the URL); segmented choice, `nav` for pill links                                   |
| `Sheet`                                                          | Every dialog and form sheet (`full`, `beforeClose`, `action`)                                                   |
| `ConfirmDialog` + `confirmDialog()`                              | Asking before something that can't be undone                                                                    |
| `Toaster` + `toast()`                                            | Receipts and undo                                                                                               |
| `Menu`                                                           | ⋯ and context menus; a `Sheet` on a phone (`inSheet`, `hint`)                                                   |
| `Popover`                                                        | A box under a button that stays open while you work in it (column filter); a `Sheet` on a phone                 |
| `Floating`                                                       | A box next to a point on screen (the «@» list at the caret)                                                     |
| `PeekPanel`                                                      | A quick look without leaving the page (person, product, gift, wish): right panel on desktop, sheet on a phone   |
| `SidePanel`                                                      | Panel beside a work surface (the tree), resizable                                                               |
| `ResizeHandle`                                                   | Drag a sidebar or panel wider; width kept in `localStorage`                                                     |
| `Fold`                                                           | A foldable part of a panel with title, count and chevron; open state remembered                                 |
| `ScopeSwitch`, `HiddenNote`                                      | «Nære \| Alle» with one line of what is shown, and «N om andre · Vis» at the end                                |
| `Field`, `FieldRow`                                              | Label, hint, error and frame around an input; fields side by side that stack when narrow                        |
| `Input`, `Textarea`, `Select`, `DateInput`, `Checkbox`, `Toggle` | Form inputs (inside `Field`)                                                                                    |
| `Combobox`                                                       | Searchable picker, the base of every picker (`chips`, `addFirst`, `oneLine`)                                    |
| `FormError`                                                      | An error for the whole form, above the fields                                                                   |
| `SettingRow`, `ToggleGroup`                                      | One setting in a card (text left, control right); on/off buttons side by side                                   |
| `Status`                                                         | Dot plus words (`ok`, `warn`, `bad`, `idea`, `none`); `button` for a step menu                                  |
| `Tag`, `Chip`, `Badge`                                           | Quiet label; interactive pill (person, thing, removable); filled unread count                                   |
| `IconTile`                                                       | Icon on a soft tile or a logo, sm–xl, tones `primary`, `grey` and six colours                                   |
| `Tile`                                                           | A card that is one link: photo and text, or with `icon` a settings row                                          |
| `Fact`                                                           | One fact in a card: icon, small label («BOR») and the value                                                     |
| `DateBadge`                                                      | A date as a calendar leaf («17 DES»)                                                                            |
| `Thumb`                                                          | Small square picture of a thing (product, gift), or a quiet icon                                                |
| `Photo`, `PhotoGrid`, `PhotoViewer`                              | One photo with label; post photos as 1, 2 or 3+; big viewer with arrows, thumbnails and an `overlay` (tags)     |
| `PhotoInput`, `ImageCropper`, `CropSheet`                        | Pick, shoot or drop pictures; fit to a square before upload                                                     |
| `Secret`                                                         | Blurred content with «Vis» (gifts for someone in the household)                                                 |
| `MapView`                                                        | Leaflet map with pins and clusters; `interactive={false}` for a still                                           |
| `TreeCanvas`, `TreeNode`                                         | The family tree work surface and one card in it                                                                 |
| `DataTable`                                                      | A table to work in: sort, filter, columns, edit in cells, CSV, print; cards on a phone                          |
| `Progress`, `EmptyState`, `Skeleton`                             | Progress, empty state, loading shapes (no spinners)                                                             |
| `SearchPalette`                                                  | Global search (Ctrl K)                                                                                          |
| `BrandPanel`                                                     | The logo half of the sign-in screen                                                                             |

Helpers next to them: `format.ts` (dates, numbers, amounts, age), `data-table.ts` (CSV: `toCsv`, `downloadCsv`; `moveKey`), `drag-grip.ts` (drag a row by its grip, also by touch), `map.ts`, `menu.ts`, `confirm.svelte.ts`, `theme.svelte.ts`, `page-meta.svelte.ts`.

### App pieces (`lib/domain`)

Built from `ui`, one per thing; reuse them before writing a new row, card or sheet:

- **People:** `PersonRow`, `PersonPicker`, `PersonPeek`, and the sheets `PersonSheet`, `ContactFieldSheet`, `AddressSheet` (a person's addresses, list and `AddressEditor`), `RelationSheet`, `LifeEventSheet`, `ReminderSheet`.
- **Posts:** `PostCard`, `Timeline`, `Composer`, `ComposerPrompt`, `PostComments` (drawn by `CommentThread`), `PostSheets` (edit and move, hosted in the layout), `LinkCard`, `DocumentRow`, `PhotoGallery`.
- **Photos:** `ProfilePhotos` (a person's pictures, then the photos they are tagged in), and the tags in any `PhotoViewer`: `PhotoTagLayer` (its `overlay`) and `PhotoTagBar` (in its footer), sharing one `PhotoTagging` ([docs/features.md](../docs/features.md#photo-tags)).
- **Family portal** (`lib/domain/portal/`, for guests: [docs/portal.md](../docs/portal.md#pages)): `PortalPost`, `PortalComments`, `PortalPostSheet`, `PortalPrefsSheet`, built on the post pieces above.
- **Groups:** `GroupRow`, `GroupPicker`, `GroupSheet`, `MemberRow`, `MemberSheet`, `MembershipSheet`, `SubgroupSheet`, `FamilyCard`.
- **Gifts:** see [docs/gifts.md](../docs/gifts.md#where-the-code-is).
- **Shell:** `nav.ts` (menus, `v2Path`), `redirects.ts`, `QuickAdd` (the + sheet), `AppearanceSettings`.
- **Security:** `GeoCredit`, the DB-IP credit under every list that shows an address's country (the licence asks for it). `AccessLogExport`, «Hva ble lest» as CSV for a system admin or a household admin (`access-log.ts`; [docs/security.md](../docs/security.md#access-log)).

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
