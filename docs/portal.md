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
- **Switch in code**: `PORTAL_ENABLED` (env, `config.portal.enabled`), **off by default**. See «Off until phase 8» below.
- **Global toggle**: `system_settings.portal_enabled` — system admin
- **Tenant toggle**: `tenants.portal_enabled` — household admin
- **Per-guest deactivation**
- **Per-link deactivation/expiry**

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
- `GET /me` — guest profile + accessible contacts
- `GET /contacts` — list accessible contacts with avatars
- `GET /contacts/:uuid/timeline` — paginated timeline (shared posts only)
- `GET /posts/:uuid/comments` — comments on a post
- `POST /posts/:uuid/comments` — add comment
- `POST /posts/:uuid/reactions` — toggle reaction

**Portal Admin** (`routes/portal-admin.js` → `domain/portal/queries.ts` and `service.ts`): see «Admin» below.

## Admin

Innstillinger → **Gjesteportal** (`/settings/portal`, household admins only; the tile is hidden for others and the API answers 403). The API is `/api/portal-admin`, contracts in `shared/contracts/src/portal-admin.ts`; reads are in `domain/portal/queries.ts`, writes in `domain/portal/service.ts`, and both check the admin role again (`requireAdmin`).

- **On/off for the household** (`tenants.portal_enabled`, saved through `PUT /api/auth/tenant/security`). `GET /settings` also says whether the portal is on in code and for the system (`available`); when it is not, the page says so and guests get nowhere whatever the household chooses.
- **Guests:** name, linked person, who they see, last sign-in, and active or not. «Ny gjest» and «Endre» open one sheet (`PortalAdminGuestSheet`): Navn, E-post, Passord (optional; on edit, a new one replaces the old), «Kobles til person» (the guest as a person in the family) and «Hvem kan gjesten se». The ⋯ menu has Aktiver/Deaktiver, «Varsler på e-post» (the digest e-mail, on or off; needs an e-mail), «Lag delingslenke» and «Slett gjest».
  - A password needs an e-mail. An e-mail belongs to one guest across all households, since the sign-in looks guests up by e-mail alone (409 otherwise).
  - People the admin cannot see right now (sensitive, outside sensitive mode) are not shown and are kept when the guest is saved.
  - **Deactivating or deleting a guest signs out all their devices.** Deleting also revokes their links; their comments and hearts go with them, posts they wrote stay.
  - Guests a link made for itself show «Via delingslenke».
- **Share links:** «Ny lenke» (label, people, expiry; from a guest's ⋯ the link is for that guest). The link is shown once, with «Kopier lenken»: the server keeps only the SHA-256 of the token. The list shows label, people, last used and expiry (expired ones are marked). «Trekk tilbake» stops the link; a link for people also deactivates the guest it made and signs out its devices, while a guest's own link leaves the guest and their devices alone (sign them out under «Tilkoblede enheter»).
- **Tilkoblede enheter:** each live guest session with guest, device, IP address with country, and last active, and «Logg ut» per device.

## Pages

The portal has no pages now. v1 had them (`/portal/login`, `/portal`, `/portal/s/<token>`, and a Portal tab under the household admin), and they went with v1 at the switch to the new app. They are listed in [todo.md](todo.md#later-phase-8-pages-that-went-with-v1).

### Off until phase 8

Until the pages are back, the portal is off in code: `config.portal.enabled` (`backend/src/config/index.js`), from the environment variable `PORTAL_ENABLED`, is off unless it is `true`. While it is off:
- Every route under `/api/portal` answers 404, the logins (`/auth/login`), share links (`/auth/link`) and `/auth/refresh` too (`routes/portal.js`).
- `portalAuthenticate` (`middleware/portal-auth.js`) answers 404, so a portal token opens nothing, and the portal's fallback on `/uploads` (`app.js`) lets no guest in (401).
- No digest e-mails go to guests (`services/portal-notification-email.js`), since they link to the portal.
- The data (`portal_guests`, `portal_guest_contacts`, `portal_share_links`, `portal_sessions`, guests' posts, comments and hearts) is kept, and `/api/portal-admin` (household admins) still works.
- Links already sent (`/portal`, `/portal/s/<token>`) open the app's sign-in screen, where guests cannot sign in («Fant ikke siden» for a member who is signed in).

The system admin's toggle (Innstillinger → Systemadministrasjon → Innlogging) and the household's (`tenants.portal_enabled`) only count when the switch is on. Phase 8 turns it on (`PORTAL_ENABLED=true` in the compose file, or the default changed) together with the pages. Tests that use the portal set `config.portal.enabled = true` (`backend/test/api/post-notifications.test.ts`, `portal-off.test.ts`).

## Database Tables

| Table | Key Columns |
|-------|-------------|
| `portal_guests` | uuid, tenant_id, display_name, email?, password_hash?, is_active |
| `portal_guest_contacts` | portal_guest_id, contact_id (junction) |
| `portal_share_links` | token_hash (SHA-256), portal_guest_id?, contact_ids (JSON), expires_at |
| `portal_sessions` | portal_guest_id, refresh_token_hash, device_label, ip_address |

### Existing Table Modifications
- `post_comments` — added `portal_guest_id` (nullable), `user_id` made nullable
- `post_reactions` — added `portal_guest_id` (nullable), `user_id` made nullable
- `tenants` — added `portal_enabled` (boolean)
