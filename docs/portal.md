# Family Portal

A separate, mobile-first view for extended family (grandparents, aunts, etc.) to view and interact with children's/pets' timelines.

## Concept

Grandparents receive a link (SMS/email), tap it, see their grandchildren growing up — photos, videos, milestones. Can like and comment. No app installation, no complex login.

## Architecture

### Isolation
- **Separate `portal_guests` table** — never in `users` table
- **Separate JWT type** (`type: 'portal'`) — rejected by main `authenticate` middleware
- **contactIds array** — every portal query filtered by allowed contact IDs
- **Separate sessions** — `portal_sessions` table

### Two Access Modes

**Guest Account** (email + password):
1. Admin creates a guest (`/api/portal-admin`)
2. Guest logs in (`POST /api/portal/auth/login`)
3. JWT contains `portalGuestId` + `tenantId` + `contactIds`

**Share Link** (no login):
1. Admin creates a link (`/api/portal-admin`), for a guest or for chosen people
2. Link format: `/portal/s#{48-byte-random-token}` (after `#`, so the token never reaches a server log)
3. Token validated → session created → JWT issued. A link for people makes its own guest (named after the link) on first use, and signs in as that guest from then on
4. Expiry: 30 days, 90 days, 1 year or never

### Access Control
```
Admin configures:
  Guest "Grandma" → can see [Ailo, Enya]
  Share link "For Aunts" → can see [Ailo]

Portal middleware resolves:
  JWT → portalGuestId → portal_guest_contacts → contactIds = [870, 851]
  Every API query: WHERE contact_id IN (870, 851)
```

### Controls
- **Switch in code**: `PORTAL_ENABLED` (env, `config.portal.enabled`), **off by default**, on in dev. See «The switch in code» below.
- **Global toggle**: `system_settings.portal_enabled` — system admin
- **Tenant toggle**: `tenants.portal_enabled` — household admin
- **Per-guest deactivation**
- **Per-guest rights** (below)
- **Per-link deactivation/expiry**

### Rights per guest

What a guest may do besides reading the shared posts about their people. Four columns on `portal_guests` (migration 128), set by a household admin under «Hva kan gjesten gjøre» in the guest's sheet:

| Right | Default | Opens |
|---|---|---|
| `can_post` | on | Writing posts and comments, changing their own posts and adding photos. |
| `see_wishlists` | off | Ønskelister: the lists of the guest's people. |
| `edit_own_wishes` | off | Their own list on Ønskelister: add, change and delete wishes. Needs the guest linked to a person («Kobles til person»), not sensitive. |
| `see_tree` | off | Slektstre: the guest's people and their closest family. |

- **One place decides.** `domain/portal/access.ts` (`guestAccess`, `requireGuestRight`) reads the rights fresh from the database on every request, so turning one off works at once, and the areas a right opens ask there: the posts service (`can_post`), gifts (`guestLists`, the guest wish writes) and relationships (`portalTree`). What is off answers 403. The pages only hide: the menu (`portalNav` in `portal-nav.ts`, from `GET /me`'s `rights`), the box to write a post, «Endre» on own posts, and the comment field.
- **`can_post` off still allows hearts, and deleting what the guest wrote.** Why: a heart is not writing, and a guest should always be able to take back their own words.
- **`GET /me` gives the rights as they work now:** `edit_own_wishes` is off while the guest has no linked person, whatever the admin set, so the page never offers what the API refuses.
- Why these four, and per guest: the owner wanted a child (Teo) to start with the portal only, and to choose for each guest what they see besides the posts (21–22 Dec 2026).

**Ønskelister** (`/portal/wishlists`, `GET /api/portal/wishlists`, `domain/gifts/queries.ts guestWishlists`):
- The lists are drawn as the share link's page draws them (`PublicWishlist`), one design for both. Why: the owner wanted the portal's wishlists and the plain share links to look alike. The share links (`/w/<token>`) stay as they are, for those who only want the list.
- **Whose lists:** with `see_wishlists` the guest's people (never sensitive); with `edit_own_wishes` their own (the linked person), first. Each person's list is the one a share link shows (their default list, else their first).
- **Which wishes** (`guestWishes` in `domain/gifts/access.ts`): as on a share link, only open wishes, never «Bare hjemme», no buyer, no fulfilled mark. On the guest's own list a wish bought as a surprise still shows as open (marked by hand, or by a gift whose occasion is not over), as on a member's own list, so the guest never learns what is coming; it goes when the occasion is over. The linked person's list follows this rule also when the guest only sees it (`see_wishlists`).
- **Own wishes** (`POST /wishes`, `PUT /wishes/:id`, `DELETE /wishes/:id`, `domain/gifts/service.ts`): title, note and a link to the shop, on their own list only, and only on wishes they see there. The first wish makes the list. A new wish gets a product of its own (no member as `created_by`), never the family's product of that name, since that one could be a surprise for them. A new link changes the wish's product only while nothing else uses it; otherwise the wish gets a new product, so a guest never changes a product the family uses. Deleting a wish deletes its product when a guest made it and nothing else uses it.
- Product pictures load through `/uploads` (the media cookie) only for a product on a wish the guest sees (`guestMaySeeProduct`, `middleware/uploads-access.js`).

**Slektstre** (`/portal/tree`, `GET /api/portal/tree`, `domain/relationships/queries.ts portalTree`):
- The server sends the guest's people and their closest family: parents, grandparents (through the parents, or stored as grandparents), siblings (stored, or the parents' other children), partners (not ended) and children. Names and pictures only: no years, no dates, no «død». Besides the guest's own people, only people shared with the family (not private), never sensitive.
- The page draws one person at a time (the chips of `PortalPeople`), with the app's own drawing: `closestFamily` and `layoutAround` in `lib/domain/tree.ts`, `TreeCanvas` and `TreeNode`. Read only: no menu, no editing. Why: the owner wanted the app's tree, limited to the guest's people.

## Backend

### Middleware (`middleware/portal-auth.js`)
- Validates portal JWT (`type: 'portal'`)
- Loads `contactIds` from `portal_guest_contacts` (always fresh from DB)
- Sets `req.portal = { guestId, tenantId, contactIds, displayName }`

### Routes

**Portal API** (`routes/portal.js`):
- `POST /auth/login` — guest login
- `POST /auth/link` — validate share link → session
- `POST /auth/refresh` — refresh portal session
- `GET /me` — the guest and their rights (`http/routes/portal.ts`)
- `GET /contacts` — list accessible contacts with avatars
- `GET /wishlists`, `POST /wishes`, `PUT /wishes/:id`, `DELETE /wishes/:id` — Ønskelister (see «Rights per guest»)
- `GET /tree` — Slektstre
- `GET /timeline` — paginated timeline about everyone the guest may see (shared posts only)
- `GET /contacts/:uuid/timeline` — the same for one person
- `GET /posts/:uuid/comments` — comments on a post
- `POST /posts/:uuid/comments` — add comment
- `POST /posts/:uuid/reactions` — toggle reaction

**Portal Admin** (`routes/portal-admin.js` → `domain/portal/queries.ts` and `service.ts`): see «Admin» below.

## Admin

Innstillinger → **Gjesteportal** (`/settings/portal`, household admins only; the tile is hidden for others and the API answers 403). The API is `/api/portal-admin`, contracts in `shared/contracts/src/portal-admin.ts`; reads are in `domain/portal/queries.ts`, writes in `domain/portal/service.ts`, and both check the admin role again (`requireAdmin`).

- **On/off for the household** (`tenants.portal_enabled`, saved through `PUT /api/auth/tenant/security`). `GET /settings` also says whether the portal is on in code and for the system (`available`); when it is not, the page says so and guests get nowhere whatever the household chooses.
- **Guests:** name, linked person, who they see, last sign-in, and active or not. «Ny gjest» and «Endre» open one sheet (`PortalAdminGuestSheet`): Navn, E-post, Passord (optional; on edit, a new one replaces the old), «Kobles til person» (the guest as a person in the family), «Hvem kan gjesten se» and «Hva kan gjesten gjøre» (the rights, see «Rights per guest»; on edit only the rights that changed are sent). The ⋯ menu has Aktiver/Deaktiver, «Varsler på e-post» (the digest e-mail, on or off; needs an e-mail), «Lag delingslenke» and «Slett gjest».
  - A password needs an e-mail. An e-mail belongs to one guest across all households, since the sign-in looks guests up by e-mail alone (409 otherwise).
  - People the admin cannot see right now (sensitive, outside sensitive mode) are not shown and are kept when the guest is saved.
  - **Deactivating or deleting a guest, or giving them a new password, signs out all their devices** (as a new password does for members). Deleting also revokes their links; their comments and hearts go with them, posts they wrote stay.
  - Guests a link made for itself show «Via delingslenke».
- **Share links:** «Ny lenke» (label, people, expiry; from a guest's ⋯ the link is for that guest). The link points at the address the admin is on (the request's `Origin`, when it is this site), else the first of `CORS_ORIGIN`. It is shown once, with «Kopier lenken»: the server keeps only the SHA-256 of the token. The list shows label, people, last used and expiry (expired ones are marked). «Trekk tilbake» stops the link; a link for people also deactivates the guest it made and signs out its devices, while a guest's own link leaves the guest and their devices alone (sign them out under «Tilkoblede enheter»).
- **Tilkoblede enheter:** each live guest session with guest, device, IP address with country, and last active, and «Logg ut» per device.

## Pages

The guests' pages are in the SvelteKit app under `web/src/routes/portal/`, mobile-first. The root layout treats `/portal` as a public path (`nav.ts isPublicPath`): no app menus, no member login, no realtime. The portal's own layout sends a guest whose login is gone to `/portal/login`.

**The frame:** the portal uses the app's own `AppShell`, with the portal's menu (`lib/domain/portal/portal-nav.ts`, `PORTAL_NAV`) and no search or «Legg til». Sign-in and share links (`PORTAL_BARE_PATHS`) have no frame. The guest's name sits where the member's does and leads to `/portal/me`. Why: guests get the look the family knows, and a new guest page (wishlists, the family tree) is one item in `PORTAL_NAV` plus one route. A page about the guest's people wraps its content in `PortalPeople`: the chips (only with more than one person), loading, errors and «nobody yet», and the choice is kept between pages. On Innlegg the chips are a filter: «Alle» first and chosen by default, then each person. A page without «Alle» (Bilder) shows the first person while «Alle» is chosen.

On a phone the frame is `AppShell`'s top bar and bottom bar. Nothing in a page may be wider than the screen: the browser then widens the page, which scrolls sideways and puts the fixed bottom bar below the visible part. The portal's lists are one-column grids with `minmax(0, 1fr)` for that reason (a long «… liker dette» line widened the feed).

- **Login** (`lib/api/portal.ts`): a client of its own, apart from the main app's (`lib/api/client.ts`, `auth.ts`). The access token is kept in memory only, never in storage. It is fetched with the `way_portal` cookie (`POST /auth/refresh`, header `X-Requested-With`) when a page loads and again on a 401, one request at a time. A 400, 401, 403 or 404 from refresh counts as signed out. Pictures need nothing: `<img src="/uploads/…">` sends `way_portal_media`. Reads and writes are in `lib/api/queries/portal.ts`, under the query key `['portal']`, which is cleared on sign-out.
- **`/portal/login`:** e-mail and password (`SignInFrame` with the portal's own line). A browser that still has a login goes straight to `/portal`. Wrong details, a portal that is off (403 or 404) and too many tries (429) each have their own words.
- **`/portal/s#<token>`:** a share link. The token is read from `location.hash` and taken out of the address at once (`replaceState`). It is sent in the body of `POST /auth/link`, then the guest goes on to `/portal`. A wrong or expired link says so and offers «Logg inn med e-post».
- **`/portal` (Innlegg, `PortalFeed`):** one feed, the posts about everyone the guest may see (`GET /timeline`), newest first; a person's chip shows only theirs (`GET /contacts/:uuid/timeline`). Each post says whom it is about. The feed is one column, at most `--feed-w` wide, beside empty space on a wide screen. Why: the owner found posts across the whole page too wide to read, and a column like this is how people know a feed from elsewhere. A box to write a greeting (`ComposerPrompt` with `who`) opens `PortalPostSheet`: text and up to 10 photos or videos, about the person shown; under «Alle» the sheet asks «Om hvem?» (a `Select`, needed before sharing; not asked when the guest has one person). Then the posts, 20 at a time with «Vis flere» (`PortalPost`: photos in `PhotoGrid`/`PhotoViewer`, hearts, comments through `PortalComments`, which draws them with the app's `CommentThread`). The guest's own posts have ⋯ with «Endre» (the text) and «Slett»; the guest may delete their own comments.
- **`/portal/photos` (Bilder, `PortalPhotos`):** `PhotoGallery`.
- **`/portal/wishlists` (Ønskelister, `PortalWishlists`, `PortalWishSheet`):** with `see_wishlists` or `edit_own_wishes`. The guest's own list has «Legg til ønske» and a pencil on each wish.
- **`/portal/tree` (Slektstre, `PortalTree`):** with `see_tree`.
- A page whose right is off is not in the menu, and says «Denne siden er ikke slått på for deg» when opened anyway.
- **`/portal/me`:** the guest's name, «Varsler på e-post» (`PortalPrefsSheet`; only when the guest has an e-mail, and it says so when the admin has not turned e-mail on) and «Logg ut», which asks first.
- A guest's post shows their display name as the writer when the guest has no contact of their own (the timeline's `author`).
- Not built: the «add to home screen» banner v1 had.

### The switch in code

`config.portal.enabled` (`backend/src/config/index.js`), from the environment variable `PORTAL_ENABLED`, is off unless it is `true`. Dev has it on (`docker-compose.yml`). Prod stays off until the owner has tried the portal on dev and says so; then `PORTAL_ENABLED=true` goes into prod's environment. While it is off:
- Every route under `/api/portal` answers 404, the logins (`/auth/login`), share links (`/auth/link`) and `/auth/refresh` too (`routes/portal.js`).
- `portalAuthenticate` (`middleware/portal-auth.js`) answers 404, so a portal token opens nothing, and the portal's fallback on `/uploads` (`app.js`) lets no guest in (401).
- No digest e-mails go to guests (`services/portal-notification-email.js`), since they link to the portal.
- The data (`portal_guests`, `portal_guest_contacts`, `portal_share_links`, `portal_sessions`, guests' posts, comments and hearts) is kept, and `/api/portal-admin` (household admins) still works.
- The portal's pages load, but sign-in and share links answer that the portal is off.

The system admin's toggle (Innstillinger → Systemadministrasjon → Innlogging) and the household's (`tenants.portal_enabled`) only count when the switch is on. Tests that use the portal set `config.portal.enabled = true` (`backend/test/api/post-notifications.test.ts`, `portal-off.test.ts`).

## Database Tables

| Table | Key Columns |
|-------|-------------|
| `portal_guests` | uuid, tenant_id, display_name, email?, password_hash?, is_active, linked_contact_id?, can_post, see_wishlists, edit_own_wishes, see_tree |
| `portal_guest_contacts` | portal_guest_id, contact_id (junction) |
| `portal_share_links` | token_hash (SHA-256), portal_guest_id?, contact_ids (JSON), expires_at |
| `portal_sessions` | portal_guest_id, refresh_token_hash, device_label, ip_address |

### Existing Table Modifications
- `post_comments` — added `portal_guest_id` (nullable), `user_id` made nullable
- `post_reactions` — added `portal_guest_id` (nullable), `user_id` made nullable
- `tenants` — added `portal_enabled` (boolean)
- `gift_products.created_by`, `gift_wishlists.created_by` — nullable (migration 128): a guest's wish and the list it makes have no member as maker
