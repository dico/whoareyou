# Security: public entrances and push

Part of [security.md](security.md). These are the ways in without a member's login: share links, the info screen and the family portal.

## Wishlist share links

Read-only links (`/w/<token>`) so relatives without an account can see what people want.

- **Scope.** A link (`wishlist_shares`) covers an explicit set of contacts (`wishlist_share_contacts`). New household members are never added automatically.
- **The token** is 24 random bytes (base64url), looked up by SHA-256 (`token_hash`).
  - The plaintext is kept in `token`, so members can copy the link again.
  - The `note` («Delt med bestemor») is only for members.
- **Revoking** (`DELETE /api/gifts/wishlist-shares/:uuid`) deletes the row, and the link stops at once.
  - Any member who can see the link may revoke it.
  - Changing who is on it keeps the URL.
- **What the page shows:** first and last name, and avatar, per person. For **open** wishes on each person's default list: title, description, price, product URL and image.
  - Fulfilled wishes and «Bare hjemme» wishes (`on_shared_links` false) are left out, from the list and from the image proxy.
  - No UUIDs, no household data, no gifts.
- **The image proxy** serves only:
  - avatars of the shared people, from a household contact's folder;
  - an open wish's picture, from its product's own folder (`/uploads/products/<uuid>/…`).
- **The page itself** (`routes/(public)/w/[token]`) sends `noindex` and `no-referrer`, has no login, menu or realtime, and checks the answer against the `PublicWishlist` contract.
- **Limits.** 120 requests per minute per IP. The IP and country whitelists apply, so relatives outside them can't open the link.

## Signage (info screen)

A token-based, read-only display for a TV (`/signage/<token>`), allowed in frames on other sites ([security-network.md](security-network.md#http-headers-on-the-pages)).

- **Only the household's admins manage screens:** list, make, change, turn off, new token, delete (`requireAdmin` in `domain/signage/service.ts`, and in the list route). Everyone else gets 403, a limited member too. Why: a screen is a public link to the family's pictures (owner, 2026-12-22).
- **The token** is 48 random bytes, stored as SHA-256 (`signage_screens.token_hash`). The token is the authentication: no cookies, no headers.
  - `POST /:uuid/regenerate-token` makes the old URL stop working.
- **Where it may be shown from (optional).** `allowed_ips` (IPv4 addresses and ranges, single IPv6 addresses) and `allowed_countries` (two-letter codes) per screen, checked on feed and media by `screenAllows` (`domain/signage/access.ts`). It is the rule of the system's IP and country whitelists (`decideAccess` in `utils/ip.js`, the lists checked by the same `tidyRanges` / `checkCountries`):
  - An address list, when set, decides alone; the country list is then not used.
  - Under a country list the local network (`countryOf` → `LOCAL`) always passes, so a TV at home keeps working if the lookup breaks. An address whose country is unknown (no country database, or not in it) is refused, as the system's list does.
  - A refused request gets the same 404 as an unknown token, so it learns nothing. A refused feed is logged as `signage.blocked` (the household, `details.reason`); a refused picture is not, as a screen asks for one per picture.
  - The system whitelist applies first, to every request.
- **Data.** The feed returns only posts that match the screen's people, visibility, sensitive filter (default: exclude) and days back.
  - **Excluding what is sensitive** (`nothingSensitive` in `domain/posts/access.ts`, the portal's rule too) leaves out sensitive posts, and posts about or tagging a sensitive person, whoever else is in them. Names, comments and hearts of a sensitive person are left out as well.
  - It contains only the configured fields, image paths, reaction counts and the last 3 comments. No UUIDs or user ids.
  - Sent with `Cache-Control: private`.
- **Media** (`/api/signage/media/<token>?path=`) serves only the `file_path` or `thumbnail_path` of an image on a post that passes the screen's filters (`screenPosts` in `routes/signage.js`, the same query as the feed). Everything else answers 404, even existing files.
  - **Path traversal:** `..`, absolute paths and null bytes are refused, and the path is checked with `startsWith(uploadsDir + path.sep)`.
- **Limits.** Feed 60 and media 600 requests per minute per IP. The public paths match an anchored regex (`/^\/(?:feed|media)\/[^/]+$/`).
- **Turning a screen off** (`is_active = false`) blocks feed and media at once. Deleting it makes the token invalid for good.

## Family portal

**A switch in code** (`PORTAL_ENABLED`, `config.portal.enabled`, default off): on in dev, off in prod until the owner says ([portal.md](portal.md#the-switch-in-code)). While it is off:
- Every `/api/portal` route and `portalAuthenticate` answer 404.
- The `/uploads` fallback lets no guest in.
- Guests get no digest e-mails.

The data and `/api/portal-admin` stay. Architecture: [portal.md](portal.md).

- **Defence in depth:**
  - Guests live in `portal_guests`, not `users`, so there is no user to escalate to.
  - The JWT has `type: 'portal'`, which the main `authenticate` refuses.
  - `contactIds` are loaded from `portal_guest_contacts` on every request, never baked into the token.
- **Tokens:** the access token lasts 15 minutes. The refresh token lasts 365 days, stored as SHA-256 in `portal_sessions`.
  - The refresh token is the cookie `way_portal` (`http/refresh-cookie.ts`), never in a JSON body or the page: `HttpOnly`, `SameSite=Strict`, `Path=/api/portal/auth`, `Secure` as the app's `way_refresh`. Set by `/auth/login` and `/auth/link`; read by `/auth/refresh` and `/auth/logout`, which need `X-Requested-With` and a same-site `Origin` (the sign-ins refuse another site's `Origin` too). It is not swapped on refresh (the app's is).
  - Files: the cookie `way_portal_media` (`Path=/uploads`, 12 hours, set with every access token) holds a JWT with `purpose: 'portal-media'`. `portalAuthenticate` refuses it, and `portalAuthenticateMedia` checks the guest, the session and the people on every file. `?token=` is never read.
  - A wrong e-mail takes as long as a wrong password (a dummy bcrypt compare), and a guest made for a share link (no password) cannot sign in with one.
- **Access:**
  - Every portal query filters by `contactIds`, and only `shared` posts with nothing sensitive in them (`guestSafePosts` in `domain/posts/access.ts`): reading, hearts, comments and files alike.
  - Tagged and subject contacts are filtered to the accessible ones.
  - Media is checked against `contactIds`. A product's picture only for a wish the guest sees on Ønskelister.
- **Rights per guest** (`can_post`, `see_wishlists`, `edit_own_wishes`, `see_tree`; [portal.md](portal.md#rights-per-guest)): read from the database on every request in `domain/portal/access.ts`, and checked by the service that does the work, so what is off answers 403 whatever the page shows.
  - **Wishlists** keep the share link's rules: open wishes only, never «Bare hjemme», no buyer and no fulfilled mark. On the guest's own list a wish bought as a surprise still shows as open until its occasion is over, so the guest never learns what is coming.
  - **Own wishes** change only the list of the person the guest is linked to, and never a product the family uses: a guest's wish gets a product of its own.
  - **The family tree** holds names and pictures only, of the guest's people and their closest family; never a sensitive person, and nobody private besides the guest's own people.
- **Share links:** 48 random bytes (SHA-256), with a set expiry (30 d, 90 d, 1 year, never). They are revocable, and each use creates a fresh ephemeral guest session.
- **Switches:** `system_settings.portal_enabled` (system admin) and `tenants.portal_enabled` (household admin), both checked on every request.
- **Sessions** are visible to admins and revocable. Deactivating a guest revokes all of their sessions.
- **Rate limits:** 200 / 15 min for the API, 20 / 15 min for login, and the app's lock per account after 10 wrong passwords, with the same security alert ([security-network.md](security-network.md#rate-limits)).
- **Accepted:** 365-day sessions (made for grandparents; admins can revoke).

## Web Push

- **VAPID keys** are generated on first use and stored in `system_settings`. The private key is never exposed.
- **Subscriptions** are per user and endpoint (`push_subscriptions`). The payloads are encrypted end-to-end with the subscription's keys (`p256dh`, `auth`).
- **Expired subscriptions** (the push service answers 404 or 410) are deleted on the next send.
- **The address is the browser's word,** so it is called by the rules for any address a user gives: https, public addresses only, 10 s ([security-network.md](security-network.md#fetching-remote-pages-and-pictures-ssrf)).
- **Unsubscribing** is limited to the current user's own rows.
- **Sending:** `sendPushToUser(userId, tenantId, …)` filters on both. Payloads are built on the server from the notification row, through the same renderer as the bell.
