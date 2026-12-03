# Frontend Guide

## Components (12 files)

Reusable UI building blocks. Check here before creating new patterns.

| Component | File | Usage |
|-----------|------|-------|
| `contactRowHtml()` | `contact-row.js` | Standardized contact row: avatar + name + meta. Used in search, sidebar, dialogs. |
| `confirmDialog()` | `dialogs.js` | Replaces `window.confirm()`. Returns Promise\<boolean\>. Options: `title`, `confirmText`, `confirmClass`, `size`. |
| `contactSearchDialog()` | `dialogs.js` | Modal contact search. **Never call from inside another modal** — use inline search instead. |
| `groupSearchDialog()` | `dialogs.js` | Modal group/company search. Same pattern as `contactSearchDialog`. Returns `{ uuid, name, logo_path }`. |
| `renderPostList()` | `post-list.js` | Timeline post list with edit, delete, move, comments, reactions, media lightbox. Supports `portalMode`. Post dropdown includes "Move post" section for moving between contact walls, group walls, and main timeline. |
| `addContactModalHtml()` / `initAddContactModal()` / `showAddContactModal()` | `add-contact-modal.js` | Reusable new-contact modal. Used on timeline and contacts page. |
| `renderNavbar()` | `navbar.js` | Main navigation bar with search, notifications, user dropdown. |
| `showPhotoViewer()` | `photo-viewer.js` | Lightbox for contact photos. Navigate, set primary, delete, drag-and-drop upload. |
| `showCropper()` | `image-cropper.js` | Pan+zoom image cropper for profile photos. Square viewport, "Upload original" option. |
| `attachMention()` | `mention.js` | @-mention autocomplete for textareas. |
| `createProductPicker(container, onSelect, { deferCreate, placeholder })` | `product-picker.js` | Inline product search/create for gift forms. Dropdown shows 32px thumbnail + name + price. URL-paste auto-fetch (the scraped link, image and price stay with the title even if the suggestion isn't clicked). `deferCreate: true` makes «Opprett …» return a draft (`{ uuid: null, isNew: true, … }`) instead of saving the product and opening the edit modal — the caller creates it. |
| `productChipHtml()` | `product-chip.js` | Visual mirror of `contactRowHtml` / `.contact-chip` for products: rounded thumbnail + title in a pill. Global click delegate opens the product detail modal when `product_uuid` is set. Used in gift list rows and gift add modal drafts. |
| `showProductDetailModal(uuid, { giftUuid })` | `product-detail-modal.js` | Product detail modal with links, image, gift history (newest first by event date, with notes). Every history row has a «Bytt produkt» button; with `giftUuid` (passed by product chips with `data-gift-uuid`, the contact gift history and the gifts dashboard) that gift is listed first, marked «Denne gaven», and gets a «Bytt produkt» button in the footer. After a swap it reopens on the new product. |
| `showSwapProductModal({ order, current, sharedCount })` | `swap-product.js` | «Bytt produkt» — point ONE gift at another product, e.g. a generic imported «Genser» → the exact sweater. Search existing products, type a new name, paste a shop link (scraped), and/or take a photo (`<input capture="environment">` opens the phone camera; «Velg bilde» picks a file). A photo goes on the new product; an existing product that already has an image keeps it (photo option hidden). Sends `PUT /gifts/orders/:uuid { product_uuid, title }`, fires `gift-updated` + `product-updated`. Retries after a failed upload reuse the product already created. |
| `openContactGiftModal()` / `giftContactLinkAttrs()` | `contact-gift-modal.js` | Modal shown when clicking a contact name anywhere in the gift app. Shows avatar, name, "open profile" button, and the contact's received/given gift history. Pages mark contact links with `giftContactLinkAttrs(contact)` — a global click delegate handles every link. |
| `attachContactSearch()` | `contact-search.js` | Reusable inline contact search dropdown. Floating dropdown, keyboard navigation, modal-aware. |
| `showMediaPicker()` | `media-picker.js` | Modal picker for selecting one or more existing images. Source-agnostic — currently supports `{ contactUuid }` (combines profile photos + post gallery) and `{ items }` (preloaded). Returns a Promise of selected items. Uses `.contact-gallery-grid` styling. New sources (groups, multi-contact, books) can be added in `loadFromSource`. |
| `openPostComposer()` / `composerTriggerHtml()` / `attachComposerTrigger()` | `post-composer.js` | The only way to create a post in the main app. Modal on desktop, fullscreen on mobile (`modal-fullscreen-sm-down`, Publish in the header so the keyboard can't hide it). Author + target, then visibility picker and **date chip** (backdating — sent as `post_date`; a chosen date wins over the EXIF `suggestedDate`), mention text, link preview, media/doc preview, tag chips, and an icon-only toolbar (media, document, tag person, tag group/label, sensitive). Tagging uses an inline panel (no modal-in-modal). Options: `about` (profile post), `company` (group post — `memberCount` adds a “Tagg medlemmer (N)” shortcut), `tags`, `files`, `pickMedia`, `onPosted`. Confirms before discarding unsaved text/files; Ctrl/Cmd+Enter publishes. Timeline opens it from the header «Publiser» button (files dropped on the feed open it pre-filled); contact and group pages show a `composerTriggerHtml()` card (click, image button, or drop files). |
| `tagGroupDialog()` / `attachTagSourceSearch()` / `fetchTagSourceMembers()` | `tag-group-dialog.js` | Bulk-tag a post with every member of a group (current members only) or a label. Members are expanded to regular `post_contacts` tags (snapshot — later membership changes don't alter old posts), so contact profiles, books and portal work unchanged. Sensitive contacts are always skipped (tagging one would cascade-hide the whole post). `attachTagSourceSearch(input, results, { onSelect })` is the search itself — used inline by the composer and inside `tagGroupDialog()` (post edit mode). Posts with >7 tags show 6 chips + a “+N til” chip. |
| `visibilityPickerHtml()` / `attachVisibilityPicker()` / `visibilityIconHtml()` / `visibilityMenuItemsHtml()` / `loadMyCircles()` / `invalidateCircles()` | `visibility-picker.js` | Post visibility dropdown (Alle / Familie / Bare meg, then one entry per circle the user is in under a «Kretser» header) with a hint line per option. `attachVisibilityPicker(el).value()` returns `{ visibility, circle_uuid? }` ready to spread into the POST body. Used by the post composer. `visibilityMenuItemsHtml()` builds the same options for the post `…` menu; `visibilityIconHtml(post)` renders the header icon (circle posts show a badge with the circle name). Circles come from `GET /api/circles/mine`, cached per login session — call `invalidateCircles()` after changing circles. |
| `renderContactFields()` | `contact-fields.js` | Contact info fields grouped by category (contact, web, social). |
| `openContactNotificationModal({ contact, onSaved })` | `contact-notification-modal.js` | Per-contact notification overrides (follow rule / always / never per type), with a «Ingen varsler om denne personen» shortcut that sets every type to never. Used from `/settings/notifications` («Spesifikke kontakter», add + edit) and the contact profile ⋯ menu («Varsler»). `contact: null` shows a contact search first. Also exports the shared type label/icon/colour maps. |
| `attachGroupSearch()` / `attachParentPicker()` / `openCreateGroupDialog()` / `openAddSubgroupDialog()` | `group-picker.js` | Group hierarchy UI. Inline group search (results below the input, path shown — works inside modals), a parent-group field for forms (chip or search, `getValue()` → uuid or null), the full create-group dialog (list page «Ny gruppe»), and «Legg til undergruppe»: one dialog with tabs **Velg eksisterende** (default — search, click moves it here) and **Opprett ny** (name + type; the search text carries over as the name). Also exports `GROUP_TYPES` / `GROUP_TYPE_ICONS`. |
| `listRowHtml()` | `list-row.js` | Standardized list row: icon/thumb + title/meta + actions. Used by book list, signage screens, MG author reassignment. Handles dropdown z-index fix once for all consumers. See [design-guidelines.md](design-guidelines.md) rule 34. |

## Pages (28 files)

Each page exports a `render*()` function called by the router in `app.js`.

### Main Pages
| Page | Route | Function |
|------|-------|----------|
| Timeline | `/`, `/timeline` | `renderTimeline(contactUuid?)` |
| Contacts | `/contacts` | `renderContacts()` |
| Contact Overview | `/contacts/overview` | `renderContactOverview()` — filterable table (who: group/label/name/relation/has-or-missing field…, show: own fields or fields of related people such as parents). State lives in `?v=<json>`; the contacts page link carries its filters over as plain params. Header shows «N mangler» per column. Print (`@media print`) and CSV (semicolon + BOM). Phone layout turns rows into cards. Route must stay before `/contacts/:uuid`. |
| Contact Detail | `/contacts/:uuid` | `renderContactDetail(uuid)`. Also exports `loadGalleryInto()` for reusable photo gallery. |
| Map | `/map` | `renderMap()` |
| Address Detail | `/contacts/:uuid/addresses/:id` | `renderAddressDetail(uuid, id)` |
| Memories | `/memories` | `renderMemories()` — "on this day" view, posts from same MM-DD in earlier years, grouped by year via DOM post-processing |
| Notification Settings | `/settings/notifications` | `renderNotificationSettings()` — per-user three-layer rules: global per-type scope + three delivery channels (app, push, email), plus per-contact `always`/`never` overrides. Also includes the push-subscription flow (Enable/Test/Disable). Linked from the navbar user dropdown (accessible to all users, not admin-gated). |
| AI access | `/settings/ai-access` | `renderAiAccessSettings()` (`settings-ai-access.js`) — admin creates short-lived API tokens for an AI agent (name, read/write, 1 h–7 days), copies the token once, sees each token's activity log and revokes. See [ai-agent.md](ai-agent.md). |
| Groups | `/groups` | `renderCompanies()` — companies, schools, clubs, teams. Browsing shows top-level groups (with subgroup count and members incl. subgroups); search and type filter list every level with its path («Åsly skole › 9A») |
| Group Detail | `/groups/:uuid` | `renderCompanyDetail(uuid)` — breadcrumb, subgroup cards (drill down; ⋯ «Fjern fra …» moves a subgroup up a level), members, info/timeline, photos. Switch «Vis medlemmer i undergrupper» (default on, remembered in `localStorage` `groups.includeSubgroups`) toggles members, posts and gallery between all and direct. Only direct memberships are editable here; subgroup members show their subgroup as a truncated meta line under the name (never a badge — long group names would squeeze the name away). «+ Legg til undergruppe» card and ⋯ menu open `openAddSubgroupDialog()`. ⋯ menu: edit (incl. parent group), add subgroup, remove from parent, delete |

### Gift Pages
| Page | Route | Function |
|------|-------|----------|
| Gifts Dashboard | `/gifts` | `renderGifts()` |
| Gift Events | `/gifts/events` | `renderGiftEvents()` |
| Event Detail | `/gifts/events/:uuid` | `renderGiftEventDetail(uuid)` |
| Products | `/gifts/products` | `renderGiftProducts()` |
| Wishlists | `/gifts/wishlists` | `renderGiftWishlists()` |
| Planning | `/gifts/planning` | `renderGiftPlanning()` |

### Book Pages
| Page | Route | Function |
|------|-------|----------|
| Book list + wizard | `/settings/generate-book` | `renderGenerateBook()` — list of existing books with inline create wizard. Per-row ellipsis menu (edit info, delete) reuses `showEditInfoModal` from [book-preview.js](../frontend/js/pages/book-preview.js). |
| Book Preview | `/books/:uuid/preview` | `renderBookPreview(uuid)` — HTML book reader with two view modes, printable via browser (`window.print()` + `@media print` rules in [book.css](../frontend/css/components/book.css)). |

**Book preview view modes** (selected via segmented control in toolbar; persisted in URL hash as `#view=flip|grid`):
- **Flip** (default) — one page at a time, keyboard arrow navigation + swipe gestures on mobile, URL hash `#view=flip&p=N` preserves position across refresh. Optional "spread" sub-mode shows two pages side by side. Pencil on hover opens the dedicated editor for that page (page editor / batch editor / cover editor depending on page type). **Lazy mounting**: only `currentPage ± FLIP_WINDOW` (default ±2, total 5 pages) are kept in the DOM. Critical for iOS Safari PWA — mounting all pages with full-resolution images previously crashed the process at ~250MB decoded image memory. Navigation calls `remountFlipWindow()` to swap the DOM. The flip view also serves thumbnail-quality images (`media.thumbnail_path`) by default; only the cover background and full-bleed templates use full quality.
- **Grid** — thumbnail grid of every packed page. Click to jump to that page in flip view; pencil on hover opens the right editor.

The dedicated **Editor view** was removed — its job (per-post weight, image inclusion/rotation) is now handled inline by the page-edit and batch-edit sub-views opened from the pencil on each page. Rendering hundreds of scaled previews in a vertical list didn't scale and duplicated functionality.

**Sub-editors** (each takes over the stage with its own preview + side panel; "Done" or back returns to the previous view):
- **Page editor** (`renderPageEditView`) — opened from the pencil on a post page in flip or grid. Side panel: 3-state weight selector (full / small / hidden), template picker (only shows variants that make sense for the image count), custom text override (auto-saved, debounced), per-image exclude + per-image rotation, comment visibility toggle, hide-page button. Click images in the preview to set focal point.
- **Batch editor** (`renderBatchEditView`) — opened from the pencil on a shared/batch page. Side panel: layout variant picker (per post-count: horizontal/vertical for 2, big-left/big-top for 3, grid/rows/columns for 4), reorder posts within the batch with up/down arrows, per-post caption modal (`showCaptionModal`), per-post **promote-to-full** button (sets weight = `full` and rebuilds), per-post rotation of the primary image. Focal point on click.
- **Cover editor** (`renderCoverEditView`) — opened from the pencil on the cover page. Inline title/subtitle edit, "Pick from book" (uses `showMediaPicker`) and upload buttons for the cover image, solid color picker, title position (4 variants), accent color, font family dropdown, body text size, custom back-cover text. All fields auto-save.

**Weight-based packing** (`buildPages()`): posts have a 3-state importance weight (`full | small | hidden`). Auto-weight is computed from `likes × 4 + comments × 6 + bodyLen / 40` and is `full` only when score ≥ 18 (`FULL_PAGE_THRESHOLD`) — by default, posts go to shared (small) pages. Having an image is no longer a poenggivende factor; an unloved photo with a short caption stays on a shared page. Override per post in the page editor. `small` posts pack into shared 2/3/4-up batch pages adaptively (1-post batches are promoted to full pages to avoid wasted space). The same score also influences template selection — high-engagement posts with a single image use `full-bleed` for impact, others get `hero-top`. The threshold and formula MUST stay in sync with the backend in [routes/books.js](../backend/src/routes/books.js) (`FULL_PAGE_THRESHOLD`, `scorePostRow`).

**Templates** (7 total): `hero-top` (default 1-image), `full-bleed` (high-impact 1-image), `grid-2`/`grid-3`/`grid-4` (multi-image), `text-heavy` (long body), `image-side` (image left + comment sidebar right — auto-picked when comments ≥ 4 with 1-2 images). Templates adapt to actual image count: requesting `grid-4` on a 1-image post falls through to `full-bleed` so empty slots are never shown.

**Overrides** (stored in `book.layout_options.overrides`, auto-saved via debounced PATCH): `postWeight`, `excludedMedia`, `mediaFocal`, `mediaRotation`, `templates`, `customText`, `hideComments`, `batchOrder`, `batchVariant`. All validated against allow-lists/regex before rendering. `mediaRotation` is keyed by `file_path` and accepts `90 | 180 | 270` only; applied via inline `transform: rotate(...)` on the rendered `<img>`.

**Snapshot model**: a book's post list is **frozen** at creation time into `book.layout_options.snapshot = { generatedAt, postUuids }`. `/data` returns posts in snapshot order, ignoring new timeline activity until the user explicitly regenerates. The toolbar dropdown has a **Regenerate** action; if new posts are detected by `GET /api/books/:uuid/regenerate-preview` (called once on book load), a yellow `+N −M` badge appears next to the dropdown. Confirming a regenerate calls `POST /api/books/:uuid/regenerate`, which builds a fresh snapshot, prunes overrides referencing posts no longer in the book, and reloads `/data`. Per-post overrides are preserved as long as the post UUID still exists.

**Engagement on shared pages**: batch cells render a small `❤ N` / `💬 N` badge in the bottom-left when the post has reactions or comments, so the social signal is preserved even on the most compact layout.

**Theme** (stored in `book.layout_options.theme`, set in cover editor): `coverImage`, `coverBg`, `titlePosition`, `accent`, `fontFamily`, `fontSize`, `backText`. Applied via CSS custom properties (`--book-accent`, `--book-font`, `--book-text-scale`, `--book-page-width`, `--book-page-height`) on `.book-viewer`, scoped so the main app theme is not affected.

**Page sizes** — `layout_options.pageSize` selects from a registry in `book-preview.js` with two groups: Bokfabrikken (Norwegian printer, default — 130×210, A5, 170×240, A4) and Blurb ImageWrap Hardcover (mini/small/large square + standard portrait/landscape + large landscape). The wizard and edit-info modal share `pageSizeOptionsHtml()` so the option list is defined once. Sizes flow into both screen rendering (CSS variables) and print (`@page` rule injected via JS at print time).

**Metadata edit** uses `showEditInfoModal()` (exported from [book-preview.js](../frontend/js/pages/book-preview.js)) — a bootstrap modal with fields for title, subtitle, language, chapter grouping, page size, comments/reactions/page-numbers toggles. Used both from the preview toolbar ellipsis and the book list row ellipsis.

**Wizard preview** — when the user picks contacts and dates in the create wizard, a debounced (350ms) call to `POST /api/books/preview` returns post + estimated page count, displayed inline as "N posts → ≈ M pages" so the user can see what they're about to create.

### Admin Pages
| Page | Route | Function |
|------|-------|----------|
| Settings | `/settings` | `renderSettings()` |
| Profile | `/profile` | `renderProfile()` — 3 tabs: Account, Security, Sessions |
| Tenant Admin | `/admin/tenant` | `renderTenantAdmin()` — Members, invites, contact linking, visibility circles (tab "Kretser", implemented in [admin-circles.js](../frontend/js/pages/admin-circles.js)), portal, sessions, security |
| System Admin | `/admin/system` | `renderSystemAdmin()` — 4 tabs: Tenants, Settings, Email, IP Security |
| Integrations | `/admin/integrations` | `renderIntegrations()` |
| MomentGarden | `/admin/integrations/momentgarden` | `renderMomentGarden()` |
| MG Authors | `/admin/integrations/momentgarden/authors` | `renderMgAuthors()` — bulk reassign post authors for MG-imported posts. Inline avatar picks per row for family members + portal guests, plus contact search (+) button for any contact. Uses `PUT /posts/:uuid/author` with `contact_uuid`. |
| Labels | `/admin/labels` | `renderLabelAdmin()` |
| Addresses | `/admin/addresses` | `renderAddressMerge()` |
| Relationships | `/admin/relationships` | `renderRelationshipSuggestions()` |
| Duplicates | `/admin/duplicates` | `renderDuplicates()` |
| Consistency | `/admin/consistency` | `renderConsistencyReport()` |
| Export Data | `/admin/export-data` | `renderExportData()` — JSON and full backup download |
| Trash | `/admin/trash` | `renderTrash()` — restore or permanently delete contacts/posts |
| Security | `/admin/security` | `renderSecurityAdmin()` |
| Signage | `/admin/signage` | `renderSignage()` — CRUD for TV display screens (token-based) |

### Signage Display (separate entry point)
| Page | Route | File |
|------|-------|------|
| Signage viewer | `/signage/{token}` | `signage.html` + `js/signage.js` + `css/signage.css` |

Standalone fullscreen page — no navbar, no SPA router, no Bootstrap. Fetches `/api/signage/feed/{token}` and renders either a **slideshow** (fade transitions, configurable interval) or a **feed** (1–6 cards, horizontal or vertical). Images served via `/api/signage/media/:token?path=...` proxy. Auto-refreshes data periodically. Multi-image posts render as a CSS grid collage (2–4 images). Overlay (names, text, date, likes, comments) is configurable per screen. Image fit: `contain` (ratio preserved, black bars) or `cover` (fill screen, crop).

### Public Wishlist (separate entry point)
| Page | Route | File |
|------|-------|------|
| Shared wishlist | `/w/{token}` | `wishlist.html` + `js/wishlist-public.js` + `css/wishlist-public.css` |

Standalone read-only page for share links created from `/gifts/wishlists` (the "Del" button at the top covers anyone; the per-person button opens the same dialog with that person preselected). One person → single list; several → sticky name bar and one section per person. No navbar, SPA router or i18n bundle — the handful of strings live in the script, picked by browser language (nb/en). Fetches `/api/public/wishlists/{token}`. `noindex` via meta and `X-Robots-Tag`.

### Portal Pages
| Page | Route | Function |
|------|-------|----------|
| Portal Login | `/portal/login` | `renderPortalLogin()` |
| Portal Timeline | `/portal` | `renderPortalTimeline()` |
| Share Link | `/portal/s/:token` | `handleShareLink(token)` |

## Utilities

| File | Exports | Purpose |
|------|---------|---------|
| `api/client.js` | `api.get()`, `api.post()`, `api.put()`, `api.patch()`, `api.delete()`, `api.upload()` | Fetch wrapper with JWT auth, auto-refresh on 401 |
| `utils/i18n.js` | `t()`, `setLocale()`, `getLocale()`, `formatDate()`, `formatDateLong()` | Internationalization |
| `utils/auth-url.js` | `authUrl(path)` | Appends `?token=...` to upload URLs for auth |
| `utils/drop-zone.js` | `enableDropZone(el, onFiles, opts)` | Drag-and-drop + paste for files. `{ acceptDocuments: true }` for non-image files, `{ paste: false }` to ignore pasted images (e.g. a whole feed area with comment fields) |
| `utils/datepicker.js` | Auto-init (MutationObserver), `attachDatePicker(input, overrides)` | Replaces `<input type="date">` with flatpickr. Locale-aware (dd.mm.yyyy for nb). No manual calls needed. `attachDatePicker()` is for custom UIs that need other flatpickr options (the composer date chip uses `allowInput: false` + `static: true` so it works inside a modal without the mobile keyboard). |
| `utils/visibility.js` | `toggleVisibilityBtn()` | Shared/private pill toggle handler |
| `utils/age.js` | `ageAt()`, `ageLabel(contact)`, `ageHtml(contact)` | The only place to show a contact's age. Stops at `deceased_date` («† 2015 · ble 96 år», flower icon) instead of counting on. Used by contact cards, group members, profile (year-only) and the family tree. Birthday notifications and «upcoming birthdays» skip deceased contacts in the backend. |
| `utils/address-paste.js` | `parseAddress(text)`, `attachAddressPaste(street, postal, city)` | Pasting a full address («Karl Johans vei 49, 7100 Rissa», line breaks, or a trailing country) into the street field fills postal code and city. Ordinary pastes are left alone. Used by the add and edit address forms on the contact profile. |
| `utils/passkey.js` | `createPasskey(user, options?)`, `shouldOfferPasskey(user)`, `snoozePasskeyOffer()`, `stopPasskeyOffer()`, `rememberPasskeyHere()`, `anyPasskeyHere()` | Passkeys on this device, shared by the login page and Profile → Security. Remembers per user in localStorage which passkey was made/used here (shown as «Denne enheten» in the list) and whether the offer was declined. Device name is guessed (iPhone, Mac, Windows …) — no naming prompt |
| `utils/scroll.js` | `reloadKeepingScroll(fn)` | Background re-render without losing the scroll position (holds page height, restores `scrollY`). Use when a modal event refreshes the page behind — see [design-guidelines.md](design-guidelines.md) rule 36 |

## Patterns

### Adding a New Page
1. Create `frontend/js/pages/my-page.js` exporting `renderMyPage()`
2. Add route in `app.js`: `'/my-route': () => renderMyPage()`
3. Add import at top of `app.js`
4. Add i18n keys to both locale files

### Adding a New Component
1. Check if an existing component can be extended
2. Create `frontend/js/components/my-component.js`
3. Export functions (not classes)
4. Document in this file

### Media Upload Flow
```
User selects file → preview (img/video/doc icon) → submit post
  → POST /api/posts (creates post)
  → POST /api/posts/:uuid/media (FormData with files)
    → Images: sharp processing (resize, WebP, thumbnail)
    → Videos: stored as-is
    → Documents: stored as-is with original extension
```

### Inline Search Pattern (for modals)
Instead of opening a search modal from a modal:
```javascript
// Search input + dropdown results
<input type="text" class="form-control" id="search-input">
<div id="search-results" style="position:absolute;..."></div>

// On input: debounced API call → render contactRowHtml() → click to select
```
