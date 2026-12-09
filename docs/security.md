# Security

## Authentication Flow

### Login
```
POST /api/auth/login (email + password)
  → IP security check (isLoginAllowed)
  → bcrypt verify
  → If 2FA enabled + not trusted IP → return challengeToken (TOTP step)
  → If no 2FA + not trusted IP + trusted ranges configured:
      → email + SMTP available → send one-time email code, return challengeToken (email step)
      → otherwise → requires_2fa_setup (login cannot complete)
  → Else → create session: access JWT in the body, refresh token in an httpOnly cookie
```
- An unknown (or deactivated) e-mail is compared against a dummy bcrypt hash of the same cost, so the answer takes as long as a wrong password and the time does not tell who has an account (8 Dec 2026).

### JWT Structure
```json
{
  "userId": 1,
  "tenantId": 1,
  "homeTenantId": 1,
  "isSystemAdmin": false,
  "sid": "session-uuid",
  "iat": 1234567890,
  "exp": 1234568790
}
```
- Access token: 15-minute expiry. The app keeps it in memory only, never in localStorage or sessionStorage.
- Refresh token: 30 days (365 days on trusted IPs), stored as SHA-256 hash in `sessions` table, and given to the browser only as the httpOnly cookie below
- A session created on a trusted IP keeps working when the device leaves the network. On the first refresh from an untrusted IP it is downgraded: `is_trusted_ip = false` and `expires_at` capped to now + 30 days (never extended). Logged as `session.left_trusted_network`. Rationale: 2FA protects the *login* (stolen/guessed password); a session proven by password + presence on the home network is no weaker than one proven by password + TOTP, and a stolen refresh token is equally usable in both cases. Before 2026-12 such sessions were revoked, which locked out household members without 2FA as soon as they left home.

### Session cookie
The refresh token is the cookie `way_refresh` (`http/refresh-cookie.ts`), never in a JSON body (8 Dec 2026, docs/v2-plan.md §10). Before, it was in the body and both apps (v1 and v2) kept it in localStorage, where any script on the page (XSS) could read it.
- **Attributes:** `HttpOnly`, `SameSite=Strict`, `Path=/api/auth` (sent to nothing else, wherever the app is mounted), `Max-Age` = what is left of the session. `Secure` always in production (served over https only; an `Origin` claiming http does not turn it off, so prod cannot be signed into over plain http), elsewhere when the browser is on https: decided by the request's `Origin` (what the browser sees), since behind the external TLS proxy and the container's nginx node sees plain http; without an `Origin`, by `req.secure`. Plain-http dev (an IP address) gets a cookie without `Secure`.
- **Set** by every way in: `/login`, `/2fa/verify`, `/2fa/email/verify`, `/passkey/login`, `/invitation/accept` and `/register`. The body has the access token and who signed in (contract `SignedIn`).
- **`POST /refresh`** reads the cookie and answers `{ token }`. The refresh token is swapped on every refresh (`domain/auth/sessions.ts`). Two tabs refreshing at once sign nobody out: within a minute of a swap the token before gets an access token but no new cookie (the other answer carries it). A lost answer does not either: for ten minutes after the swap, while the new token has never been used, the token before gets a new cookie again (the one that never arrived is retired; the ten minutes do not start again). **Reuse detection** (8 Dec 2026): any other swapped-out token that comes back (the one before after those ten minutes, or an older one: every token a session swaps out is kept as a hash in `retired_refresh_tokens`, migration 120) is a copy, and the whole session is ended, for the thief and the owner alike (both sign in again), with `session.refresh_reuse` in the audit log. Before, the token before got a new cookie at any time and stayed good, so a stolen old token could be replayed forever while the owner was signed out. Each refresh also notes the session's IP address and browser (`ip_address`, `user_agent`, `device_label`), so the sessions list shows where it is used now. An unknown token clears the cookie (401).
- **`POST /logout`** ends the cookie's session (or, without a cookie, the access token's) and always clears the cookie, also when the session is already gone.
- **Revoking** (another device, all others, a new password, a password reset, an admin ending a member's session, an admin turning a member's login off) sets `is_active = false`; the cookie of that session can no longer refresh, and its access token stops at once (`authenticate` checks the session).
- **CSRF:** `/refresh` and `/logout` are POST, need the header `X-Requested-With` (a form or a link cannot send it; cross-site `fetch` with it needs a CORS preflight) and refuse an `Origin` that is neither in `CORS_ORIGIN` (compared whole: scheme, host and port) nor the site the request was sent to: the same host name and scheme, which is https in production (node cannot see the browser's scheme behind the proxies) and the request's own elsewhere, and the same port when the `Host` header has one (nginx's `$host` drops it). So `http://<the app's host>` is refused in prod (8 Dec 2026; before, only host names were compared). The ways in refuse such an `Origin` too. In dev (`CORS_ORIGIN` unset, `*`) the `Origin` is not checked, as with CORS. `SameSite=Strict` keeps the cookie off every cross-site request anyway.
- **Household:** switching household (`/switch-tenant`) is stored on the session (`sessions.active_tenant_id`, migration 118), and a refresh gives an access token for it while the user is still a member there, otherwise for their own.
- **The app** (`web/src/lib/api/auth.ts`) asks `/refresh` on every page load (the layout shows nothing until it answers; the public pages `/w/` and `/signage/` do not ask) and on a 401, one request at a time: callers in a tab share one, and tabs take turns through the Web Locks API. Signing in or out and switching household is told to the other tabs over a `BroadcastChannel`: signed out there, a tab forgets its token and data and shows the sign-in screen; a tab that misses it finds out at its next call.
- **The media cookie** `way_media` (8 Dec 2026): files under `/uploads` (pictures, videos, documents in `<img>`, `<video>` and links, which cannot send a header) are opened by a second cookie, set next to every access token (every way in, and every `/refresh`, also when the refresh cookie stays) and cleared with the refresh cookie (`/logout`, a refused `/refresh`). `HttpOnly`, `SameSite=Strict`, `Path=/uploads`, `Secure` as above, 12 hours. It holds a JWT with `purpose: 'media'`, the user and the session, which `authenticate` refuses (it has a `purpose`), so it opens files and nothing else; `authenticateMedia` (`middleware/auth.js`) checks the session is live and the user active on every file, and opens the household the session is in now (`active_tenant_id`). Before, the app put the access token (full power, 15 minutes) in the address as `?token=`, and with it into proxy access logs, HTTP cache keys and the history; `?token=` is not read any more, and the app's addresses carry none (`web/src/lib/api/media.ts`). The info screen (`/signage/<token>`, often in a frame on another site, where a `SameSite=Strict` cookie is never sent) and `/w/` links do not use it: their pictures come from `/api/signage/media/<token>` and `/api/public/wishlists/<token>/…`, the token in the path.
- **From localStorage:** every session there was before the switch is ended by migration 119, so everyone signs in once after the deploy. The refresh tokens v1 and v2 kept in localStorage (v1 had an XSS hole in prod, so they may have leaked) are worthless, in a body or in a cookie, and `/refresh` reads the cookie only. The app deletes the old keys (`token`, `refreshToken`) unread.
- **Not changed:** API tokens (`way_…`), the family portal's tokens, `/w/` links and signage tokens (in the path; the info screen works in a frame on another site, without cookies).

### Session Management
- Max 10 sessions per user
- Sessions visible in Innstillinger → Sikkerhet (device, IP, country, last activity)
- Revoke individual or all sessions
- Password change revokes all other sessions
- Hourly cleanup of expired sessions

## IP Security

### Client IP
Every rule below (whitelists, trusted networks, the login rate limits) and the audit log and sessions list use one address: `req.ip` (`getClientIp` in `utils/ip.js`), made by Express's `trust proxy` from `http/client-ip.ts` (8 Dec 2026). The chain in front of node: the client → the external proxy (Nginx Proxy Manager on the same host, for dev and prod; it adds the address it saw to `X-Forwarded-For`) → the container's nginx (`nginx.conf`, adds the external proxy's address) → node on loopback. Only the address the external proxy saw counts:
- hop 0, the socket, must be loopback (the container's nginx);
- hop 1, the address nginx saw, must be the external proxy: `TRUSTED_PROXIES` (addresses or CIDR, comma-separated; on this host `192.168.1.210`, the host's LAN address, which is what Nginx Proxy Manager connects from: checked on dev, 8 Dec 2026). Unset, any private address counts;
- nothing further left of `X-Forwarded-For` is ever read: that part is whatever the client sent.

So a client that writes `X-Forwarded-For: <the home address>` itself gets nowhere: through the proxy its header sits to the left of the address the proxy saw, and straight to the container's port (reachable on the LAN) it is not the external proxy, so its own address is used. Before, Express trusted every private address in the chain (`loopback, linklocal, uniquelocal`) and walked as far left as they went, so a client on any private network could name the home network and get the trusted-network rule (no 2FA, 365-day session, no downgrade) and its own login rate limit per made-up address. Without `TRUSTED_PROXIES` a client on a private network that reaches the container's port directly still can: set it. A bad value stops the server at start. Requests through the proxy get the same address as before.

### Scope — global, not just login
System-level IP and country whitelists apply to **every** request that touches the app, not only the login form. That includes:

- Main-app authentication (`/api/auth/*`)
- Authenticated API calls (`/api/contacts`, `/api/posts`, etc.)
- Portal guest login and portal API (`/api/portal/*`)
- Signage token endpoints (`/api/signage/feed/:token`, `/api/signage/media/:token`)
- Public wishlist share links (`/api/public/wishlists/:token`)
- File serving (`/uploads/*`)

Enforcement happens in the `accessControl` middleware ([backend/src/middleware/access-control.js](../backend/src/middleware/access-control.js)), mounted globally on `/api` and `/uploads` in [backend/src/index.js](../backend/src/index.js). Health and info endpoints (`GET /api/health`, `GET /api`) are registered before the middleware so monitoring can verify uptime even when the whitelist would otherwise block.

### IP Whitelist (system-level)
- CIDR notation (e.g., `192.168.1.0/24, 85.164.32.0/24`)
- If configured, ONLY listed IPs can reach the app at all — no login, no portal, no signage feed, no file downloads
- Checked before auth, before rate limits (actually after rate limits, so DB is protected from probes)
- Blocked requests receive HTTP 403 with `reason: ip_blocked`
- Stored in `system_settings.login_ip_whitelist` (name retained for backwards compatibility; scope is now global)

### Country Whitelist (system-level, optional)
- Requires ipgeolocation.io API key (free tier: 1000 lookups/day)
- ISO country codes (e.g., `NO, SE, DK`)
- Results cached in `ip_geo_cache` table for 30 days
- Only checked if IP whitelist is NOT configured
- Local IPs always pass — ensures the admin can recover from the same-server console if geolocation breaks. Local is exactly 10/8, 172.16/12, 192.168/16, 127/8, `::1`, `fc00::/7` and `fe80::/10`, also written as IPv4-mapped IPv6 (`isLocalIp` in `services/geolocation.js`). A missing or unparseable address is not local and gets no lookup, so it is refused (fail closed). Before 8 Dec 2026 every `172.x` address (most of them public) and an empty address counted as local.
- **Fail-closed**: if the country whitelist is configured but the lookup fails (no API key, quota exceeded, network error), the request is **DENIED** with `reason: geo_lookup_failed`. The admin explicitly restricted access; silently allowing everyone would defeat the intent. The admin UI shows a warning before saving when an API key is missing.
- Stored in `system_settings.login_country_whitelist` (name retained for backwards compatibility)

### Trusted IP Ranges (tenant-level)
- Per-tenant configuration in `tenants.trusted_ip_ranges`
- Users on trusted IPs skip 2FA requirement (and their sessions survive leaving the network, see Session Management above)
- Does NOT block login — only affects 2FA step
- Independent of IP/country whitelist — trusted-IP does not bypass whitelist enforcement

### Priority Order
1. IP whitelist (blocks entirely) → match = allowed, skip country check
2. Country whitelist (blocks entirely) → only if IP whitelist empty; fail-closed on lookup failure
3. Trusted IPs (skips 2FA only) → checked after successful password verify

### Changing them (system admins)
Innstillinger → Systemadministrasjon → «IP og land» (`PUT /api/system/ip-security`, `domain/auth/system-settings.ts`). The page asks first and says what will happen. The server then checks the settings about to be saved against the request's own address with the same rule as every request (`decideAccess` in `utils/ip.js`), and refuses (409, with the field) a list that would shut that address out: an IP whitelist without it, or a country whitelist without its country, or one whose lookup fails. A country whitelist without an API key is refused too (400), since every request from outside the local network would then be refused. Entries are checked like trusted networks (IPv4, IPv4 CIDR, single IPv6) and country codes must be two letters. Each change is audited as `system.access.update`.

### Recovery path (lockout)
The guard above means the admin who saves can still reach the page to undo it. Someone else can still be shut out (another network, or a list saved from inside the allowed network and used from outside). Access from the same LAN or loopback still works for the country check, because local IPs always pass it. For the IP whitelist: connect from a machine on the private network (or shell into the server directly) and clear `login_ip_whitelist` in the `system_settings` table.

## API tokens (AI agents)

Lets the user hand an AI agent (e.g. Claude Code) temporary access to register contact data, e.g. workplaces from a LinkedIn screenshot. Usage guide: [ai-agent.md](ai-agent.md).

- **Creation:** admin only, from a normal session, under Innstillinger → AI-tilgang. Token `way_` + 32 random bytes; only the SHA-256 hash is stored; plaintext shown once.
- **Lifetime:** 1 h / 4 h / 24 h / 7 days, revocable at any time. Bound to the user and the tenant it was created in; stops working if the user is deactivated or leaves the tenant.
- **Deny by default** ([api-token-policy.js](../backend/src/utils/api-token-policy.js)), checked in `authenticate` before any route runs:
  - Only `/api/contacts`, `/api/companies`, `/api/addresses`, `/api/relationships`, `/api/life-events`, `/api/labels`, `/api/gifts`.
  - `read` scope → GET only; `write` → GET/POST/PUT/PATCH. **DELETE is never allowed.**
  - Blocked even with `write`: contacts tools (trash, merge, duplicates), group tools (same-name groups, merge), address merge, label batch-remove, group import-from-label, logo/photo/product-image uploads, public wishlist share links (`/api/gifts/wishlist-shares` — outward-facing), merging gift products (`POST /api/gifts/products/:uuid/merge`, which deletes the other product) and setting relationship suggestions aside (`POST /api/relationships/suggestions/dismiss`).
  - The path is normalised before the check (decoded, lower-cased, duplicate slashes collapsed, `.`/`..` rejected) because Express matches routes case-insensitively.
- **No sensitive data:** `req.showSensitive` is always false; `isSystemAdmin` is always false for token requests.
- **Audit:** every request is logged (`api_token.read` / `api_token.write` with method, path, status; `api_token.denied` with reason). The user sees the log per token. Create/revoke are logged too.
- IP/country whitelist and the global API rate limit apply as for any other request.
- **Residual risk:** a leaked `write` token can add or overwrite contact data in the allowed areas until it expires or is revoked — keep lifetimes short. Data the agent reads is sent to the AI provider; sensitive content is excluded for that reason.

## Two-Factor Authentication
- TOTP with QR code setup (Google Authenticator, Authy, etc.)
- 8 backup codes (SHA-256 hashed, single use)
- Required for external login when trusted IPs are configured — users without TOTP get an email code instead (below)
- Disable requires password confirmation, and `POST /api/auth/2fa/disable` is behind the login rate limiter
- **Wrong codes lock the account's codes:** after 5 wrong codes (backup codes included) `POST /api/auth/2fa/verify` answers 429 for that account for 15 minutes, whatever challenge or address the next try comes with. A right code clears the count (`utils/totp-guard.js`).
- **A code works once:** the time step of the last code that let someone in is remembered, and the same code (or an older one in the ±30 s window) is refused.
- Both are kept in memory in the one API process; a restart forgets them.

### Email login code (fallback second factor)
For users without TOTP logging in from outside the trusted network. Implemented in [utils/email-login-code.js](../backend/src/utils/email-login-code.js), endpoints `POST /api/auth/2fa/email/verify` and `/2fa/email/resend` (both behind the login rate limiter).
- Only offered when the user has an email address and SMTP is configured; otherwise the old "set up 2FA first" response applies.
- 6 digits from `crypto.randomInt`, valid 10 minutes. Stored as `sha256(challengeId:code)` on the user row (migration 088) — the code only works with the challenge token it was issued for, and a new login replaces any earlier code.
- Max 5 wrong guesses per code (then wiped; password needed again), max 3 sends per login, 30 s between sends. A resend does not reset the wrong-guess counter.
- Audit: `login.success` with `method: 'password+email_code'`, `login.fail` with `reason: 'bad_email_code'`.
- Weaker than TOTP/passkey: anyone with the mailbox + the password gets in. Accepted as a usability trade-off for household members; after login, the user is offered a passkey (below).

## Passkeys (WebAuthn)
- Register in Innstillinger → Sikkerhet, or from the offer after a password login
- Login without password
- Bypasses 2FA (hardware auth is stronger)
- Requires HTTPS
- The challenges between the options and the answer are kept in memory for five minutes (`http/challenge-store.ts`). `/passkey/login-options` needs no login, so the store is swept as it goes and holds at most 10 000 (the oldest goes), and the route is under the general API limit

### Passkey offer after login
After a password sign-in (password only, + email code, + TOTP) the sign-in screen may show one extra, skippable step: «Logg inn raskere på denne enheten?» with «Lag passnøkkel» and «Ikke nå». Logic in `web/src/lib/domain/SignIn.svelte` and `passkey-offer.ts`, the browser part in `web/src/lib/api/passkey.ts`.
- Only when the device has a built-in unlock (`isUserVerifyingPlatformAuthenticatorAvailable()` — Face ID, fingerprint, Windows Hello, screen-lock PIN), no passkey is known in this browser for the user, and no «Ikke nå» is waiting.
- «Ikke nå» waits 30 days. It is stored in localStorage per user (`passkey.<uuid>.offer`), and so is the passkey made or used here (`passkey.<uuid>.credential`) — nothing server-side, no nagging banners in the app. A «never» stored by v1's «Ikke spør igjen på denne enheten» is still respected.
- Registration options are fetched when the step is shown, so the tap opens the system dialog immediately (Safari drops the dialog if a slow fetch comes between tap and `navigator.credentials.create`).
- «Already registered» (the authenticator matched `excludeCredentials`) is reported as «this device already has a passkey», not as an error.
- A browser that has created or used a passkey gets the passkey button as the primary login action.
- The passkey is named after the browser and device («Chrome på Windows»), so the list in Innstillinger → Sikkerhet says where each one lives. A passkey made on a phone does not sign in on a PC by itself, so each device gets its own offer; Sikkerhet says that a passkey belongs to its device or password manager, that the password still works, and that a phone's passkey signs in on a PC through the QR code the browser shows (WebAuthn hybrid). A passkey is never the only way in: the password is not touched.

## Tenant Isolation
- Every data table has `tenant_id`
- `tenantScope` middleware sets `req.tenantId` from JWT
- ALL queries MUST filter by `tenant_id`
- Cross-tenant access verified in security audits (3 rounds)

## Visibility (Four Levels)

| Level | Who sees | Icon | Default? |
|-------|----------|------|----------|
| `shared` | Family + portal guests (+ signage) | 🌐 globe | ✅ Yes |
| `family` | All tenant members (+ signage set to "shared + family") | 👥 people | |
| `circle` | Members of `posts.circle_id` + the creator (posts only) | `bi-person-heart` + circle name | |
| `private` | Only the creator | 🔒 lock | |

- Applies to: posts (all four), contacts / labels / gift orders (`shared` / `family` / `private`)
- **All main-app checks go through [utils/visibility.js](../backend/src/utils/visibility.js)** — never inline the rule:
  - `filterVisiblePosts(req)` / `filterVisibleContacts(req)` — Knex modifiers for list queries
  - `loadVisiblePost(req, uuid, { sensitive })` — single-post loader (404 if not visible); used by edit, delete, comments, reactions, media upload/delete/rotate
  - `resolvePostVisibility(req, visibility, circleUuid)` — validates input; a user can only post into a circle they belong to
  - `postAudienceUserIds(post, tenantId)` — who gets `family_post` / `family_comment` notifications
- Portal queries: `WHERE visibility = 'shared'` (family, circle and private are NEVER visible)
- Signage and books use explicit allow-lists (`shared`, or `shared` + `family`) — circle and private never appear
- `/uploads/posts/{uuid}/…` applies the same rule: main-app users only get files from posts they can see; portal guests only from `shared`, non-sensitive, non-deleted posts

### Visibility circles
Admin-defined subsets of tenant members (`visibility_circles` + `visibility_circle_members`), managed in Tenant admin → Kretser. Typical use: a "Foreldre" circle for notes about the children that the children (who have their own logins) must not see.
- Circles grant **visibility only** — no admin rights, no edit rights beyond what any member who can see a post already has.
- Membership is evaluated at query time: removing a user from a circle hides its posts from them immediately, and their stale `family_post` / `family_comment` notifications for those posts are deleted.
- Changing a post to a narrower audience also prunes notifications (which contain body previews) for users who can no longer see it.
- Deleting a circle converts its posts to `private` (creator-only) — never to a broader audience.
- A `circle` post whose `circle_id` is NULL (FK fallback) is creator-only.

## Gifts are secret from their recipients

A household member must not see what they are getting until the occasion is over, so a spouse or the children can have their own login. Enforced by the server on every read path, not by hiding things in the UI.

- **Who is a recipient:** the user's linked contact in the household (`getLinkedContactId`) is on the gift as a recipient, is in a group (`contact_companies`, current membership) that is a recipient, is a member of the plan's recipient the gift is for (`gift_orders.recipient_id` → `gift_event_recipient_members`, a couple or «Barna»), or is an honoree of the gift's occasion (`gift_event_honorees`). Incoming gifts («Fått», `order_type` 'incoming') are never secret: the household got them, so there is nothing to give away (owner's decision, 8 Dec 2026).
- **Until when:** from the day after the occasion's date, the gift is shown. Households have no time zone setting, so «today» is the server's (`TZ`, Europe/Oslo). A gift with no occasion, or an occasion without a date, is hidden until its status is `given`. Being given early does not reveal a gift on a dated occasion.
- **Who still sees it:** the one who made the gift (`created_by`) and a giver on it (they know already). Everyone else in the household sees it as before (private gifts only for their creator). **Admins are not exempt** when they are the recipient: the secret is about the person, not the role.
- **One helper:** `hideOwnSurprises(ctx, selfId)` in [domain/gifts/access.ts](../backend/src/domain/gifts/access.ts), applied by `visibleOrders`, which every read of `gift_orders` for a member uses (the older `/api/gifts/*` routes call the same domain code). Next to it: `visibleProducts` (a product that only a surprise for you uses is not there for you, unless you made it, a gift you see uses it, or it is on a wishlist), `secretWishIds` and `secretRecipientRows`, and `surpriseSecrets` for the export.
- **What the recipient sees instead:** the gift does not exist. No title, product, price, photo, count or total: occasion gift counts, the plan's totals and budgets, «Snart»/Kommer on Hjem, the person page's gift card and history, product lists, search and product history all leave it out. The plan leaves out the recipient rows with them in it (label, budget, comment) and does not list them as a person to give to.
- **Wishlists:** their own wishes still show, as open. A wish chosen for a gift they may not see (`fulfilled_by_order_id`) or marked as got by someone else (`is_fulfilled`, with `fulfilled_by` ≠ them, migration 113) is shown as open, and they cannot undo that mark (the change is ignored, without an error). Marking it as got themselves makes the mark theirs (`fulfilled_by` = them), and then it shows: their own «I have it» gives nothing away. Marks they make themselves show. A mark made by hand by someone else has no gift and no date, so it stays hidden from the wish's owner; older marks have no `fulfilled_by` and are treated the same. On their own list the owner may ask for them: `GET /api/gifts/wishlists/:uuid?bought=1` («Vis det som er kjøpt», off by default) shows hand marks by others as «Kjøpt av noen andre» (`bought_by_other`); wishes chosen for a gift that is still secret stay open even then (`secretWishIds(..., { handMarks: false })`).
- **Writes:** a hidden gift answers 404 to edit, status, photo and delete (`findVisibleOrder`), as does a hidden product (edit, links, picture, merge) and a hidden recipient row (edit, delete). Creating an idea from your own wish does not take over a wish that is chosen for a surprise.
- **Export:** the data export and the full backup leave out, for the one who makes them, their surprises, the products only those use, the plan's rows about them, the marks on their own wishes, and their own gift note (`withoutSurprises` in domain/export/backup.ts). What is left fits together for a restore. The manifest does not say what was left out (a count would give it away). A complete backup is made by someone who is not a recipient, or after the occasion.
- **Gift notes** (`gift_notes`, migration 115: sizes, likes, what they have, per person or group): read through `giftNotes` in `domain/gifts/notes.ts`, only for people the caller may see (`visibleContacts`), and never the caller's own: not the note about their contact, nor about a group they are in now (the same membership as the surprise rule). The plan, the person page's gift card and their own export leave those out, and `PUT /api/gifts/notes` answers 404 for them. Not under the gift secret otherwise.
- **Realtime:** `gift.order.changed` tells every screen to refetch `['gifts']` and `['contacts']`, not the person pages of the people on the gift, so the recipient is not told that something about them changed.
- **Notifications:** no notification or reminder carries gift content today. A new one must use `visibleOrders` for its receiver.
- **Merging people or groups** (8 Dec 2026): the preview and the report after the merge count only the gifts the caller may see, and say nothing of a plan row about a surprise for them or of the gift note about them or a group they are in (`hiddenFromMergeReport` in `domain/gifts/access.ts`, used by `domain/contacts/merge.ts` and `domain/groups/merge.ts`; `notes_joined` is false then too). The merge itself moves everything.
- **Removing someone from an occasion's list** (`deleteRecipient`) deletes only the gifts and ideas the caller may see (`visibleOrders`). The others (someone else's private idea, a surprise for the caller) stay and lose the row (`recipient_id` is `SET NULL`); they keep their recipients, so the plan shows them under those people for whoever may see them. The caller is told nothing about them.
- **CSV files** (8 Dec 2026): the app's table export and the gift plan's CSV put `'` in front of a cell that starts with `= + - @`, a tab or a line break, so a name like `=HYPERLINK(…)` stays text in Excel (CSV injection). Plain numbers, negative ones too, are left as they are (`csvCell` in `web/src/lib/ui/data-table.ts`).
- **Not covered:** the public wishlist link (`/w/{token}`) is anonymous and hides fulfilled wishes from everyone, so a recipient who opens their own link can see which wishes are gone. Members can see and copy the links (`GET /api/gifts/wishlist-shares`).

## Sensitive Content Mode

A second axis, **orthogonal to visibility**, that lets the user mark individual posts and contacts as sensitive (e.g. health notes, a private therapist contact) and toggle them on/off per device. Designed for the "I want to show family photos to a guest without exposing my dad's medical history" case. Not a security boundary against network-level adversaries — see "Threat model" below.

### How it works
- **Two new columns**:
  - `posts.is_sensitive` BOOLEAN
  - `contacts.is_sensitive` BOOLEAN — cascades to all posts where the contact is the subject (`posts.contact_id`) or tagged (`post_contacts`)
- **Per-session toggle**: `sessions.show_sensitive_until TIMESTAMP NULL`. NULL or past = off, future = on. Stored on the session row, **not the user**, so each device (phone, work laptop, home browser) has independent state. New sessions always start with the mode off.
- **Auth middleware** reads `show_sensitive_until` from the session row on every request and exposes `req.showSensitive` (boolean) to route handlers.
- **Filtering helper** (`utils/sensitive.js`) provides `filterSensitivePosts(req)` and `filterSensitiveContacts(req)` Knex modifiers used on every relevant query.

### Backend-enforced (not just UI)
The whole point is that sensitive items are *missing from the response payload* when the mode is off. A guest pulling DevTools out of the user's hand and inspecting network traffic still sees nothing. The filter is applied to:

- Every read of posts through `visiblePosts` (`domain/posts/access.ts`): `GET /api/posts/timeline`, `/posts/memories/day`, `/posts/map`, `/posts/:uuid/view`, `/posts/:uuid/comments`; and `/posts/gallery`
- `GET /api/contacts`, `/contacts/:uuid` (returns 404 for sensitive contacts), `/contacts/upcoming-birthdays/list`, `/contacts/search/global` (both contacts and posts results)
- `GET /api/relationships/graph` — the family tree, only people the caller may see
- `GET /api/contacts/birth-years/list` and `/api/posts/mg-imported` (admin)
- Photo books (`/api/books`): the people a book is about, the posts picked for it (`computePostUuids`: create, preview, regenerate), and `GET /api/books/:uuid/data`, which also leaves out posts the caller may not see

### Toggle endpoint
`POST /api/auth/sensitive-mode { enabled, durationMinutes }` updates `show_sensitive_until` on the current session only. Predefined durations in the UI: 4 hours (default), until midnight, 1 week, "until I turn it off" (50 years sentinel).

### UI cues
- The toggle is on the profile page (`/profile`), with the duration picker and the time it ends.
- Sensitive posts and people are marked (an eye with a line through it) when the mode is on, so the user knows what *would* be hidden from a guest.

### Default-off semantics
- Every new session starts with the mode off. Logging in on a new device → safe by default.
- The mode does NOT auto-propagate across devices. Turning it on at home leaves it off on the work laptop.
- The user must actively turn it on each time they want to see sensitive content. Auto-expiry (4h default) ensures it doesn't accidentally stay on indefinitely.

### Threat model
This is **not** a security boundary against network-level adversaries (you can't protect against someone with a TLS-stripping proxy, a compromised browser, or a malicious browser extension — they have your entire app already). It IS a meaningful boundary against:
- A guest who borrows your phone to look at family photos
- A coworker glancing at your screen
- Showing the app on a projector during a demo

The threat model is **physical proximity, short window**. The implementation is robust against that: the data isn't in the response payload at all when the mode is off.

### Out of scope (deliberate)
- Re-auth prompt to enable (deliberate — friction undermines the use case)
- Field-level sensitivity (e.g. a single field on a contact). All-or-nothing per contact for now.
- Sensitive `life_events`, `reminders`, `contact_fields`. Easy to add later if needed; not done yet.
- Portal guest visibility: portal already only sees `shared` posts; sensitive flag is also enforced on portal queries to be safe.

## Family Portal Security

### Architecture — defense in depth
- **Separate `portal_guests` table** — NOT in `users` table. Even with middleware bug, no user to escalate to.
- **Separate JWT type** (`type: 'portal'`) — main `authenticate` middleware rejects portal tokens.
- **contactIds loaded from DB** on every request via `portalAuthenticate` — never baked into JWT.
- **Separate rate limiting** — 200 req/15min (stricter than main app's 1000).

### Portal JWT
```json
{
  "portalGuestId": 3,
  "tenantId": 1,
  "type": "portal",
  "sid": "session-uuid"
}
```
- Access token: 15-minute expiry
- Refresh token: 365 days, stored as SHA-256 hash in `portal_sessions`

### Access Control
- All portal API queries filter by `contactIds` array (loaded from `portal_guest_contacts`)
- Tagged contacts in posts filtered to only those the guest has access to
- About-contact in posts filtered to only accessible contacts
- Media files validated against `contactIds` for contact photos and post media

### Share Links
- Token: 48 bytes random, stored as SHA-256 hash in DB
- Configurable expiry (30d, 90d, 1yr, permanent)
- Revocable by admin (`is_active = false`)
- Each use creates a fresh session (ephemeral guest linked to share link)

### Portal Toggles
- **In code**: `PORTAL_ENABLED` (`config.portal.enabled`), off by default until the app has portal pages (phase 8, 8 Dec 2026). While it is off, every `/api/portal` route and `portalAuthenticate` answer 404, the `/uploads` fallback lets no guest in, and guests get no digest e-mails ([portal.md](portal.md)). The data and `/api/portal-admin` stay.
- **Global**: `system_settings.portal_enabled` — system admin controls
- **Per-tenant**: `tenants.portal_enabled` — household admin controls
- Both checked in `portalAuthenticate` middleware on EVERY request

### Session Monitoring
- Admin can view all active portal sessions (IP, device, last activity)
- Admin can revoke individual sessions
- Guest deactivation revokes all sessions

### Accepted Risks
- localStorage for portal tokens: v1's portal pages kept them there. The portal has no pages now; its pages in the app (phase 8) should keep the refresh token out of the page, as the app does
- Query parameter tokens for media (needed for `<img src>`, short-lived tokens only)
- 365-day session expiry (designed for grandparents; admin can revoke)

## Web Push

- **VAPID keys** auto-generated on first use and stored in `system_settings` (`vapid_public_key`, `vapid_private_key`). The private key is never exposed via any endpoint — only signing happens server-side.
- **Subscriptions** are per (user, endpoint) in `push_subscriptions`. The `endpoint` URL points at the browser vendor's push service (Google, Mozilla, Apple, Microsoft) and is not sensitive on its own; `p256dh` + `auth` are the per-subscription keys used for payload encryption.
- **Payloads are encrypted** end-to-end by the web-push library with the subscription's keys. The push service only forwards the ciphertext.
- **Subscription cleanup** — the push service returns 404/410 for expired subscriptions; we delete those rows on the next send attempt so we don't retain stale data.
- **Unsubscribe** on the server requires the endpoint string and is scoped to the current user's rows only — one user cannot unsubscribe another's device.
- **Tenant isolation** — `sendPushToUser(userId, tenantId, ...)` queries by both; a subscription from one tenant is never sent to on behalf of another.
- **Defense against payload injection** — payloads are constructed server-side from the notification row. User-provided strings (post bodies, contact names) pass through the same renderer as the in-app bell.

## File Access Control
- `/uploads/` route requires authentication (main app OR portal tokens)
- In the app the login comes in the media cookie `way_media` (Session cookie above), which only `/uploads` accepts; scripts and API tokens send the `Authorization` header. A token in the address (`?token=`) is not read (8 Dec 2026)
- **Every folder is checked, unknown ones refused** (`middleware/uploads-access.js`, 8 Dec 2026). A file is `<kind>/<uuid>/<file>`, and the thing it belongs to must be in the caller's household: `contacts/` (contact), `posts/` (post, and visible to the caller: `filterVisiblePosts`), `products/` (gift product), `books/` (the book's owner only, never portal guests), `gifts/` (gift order, and visible to the caller through `visibleOrders`, so a surprise's photo is not served to the person it is for; never portal guests) and `companies/` (group). Any other folder (`temp/`, a new one nobody listed, a loose file) is 403, as is a path with `.` or `..`. Before, `gifts/`, `companies/`, `temp/` and anything else were served to every signed-in user of any household.
- **Portal guests**: additional check that file belongs to an accessible contact
- **Portal thumbnail exception**: Thumbnail avatars (`photo_*_thumb.*`) are accessible to all portal guests within the same tenant — needed for comment/reaction avatars from users outside the guest's contactIds. Full-size contact photos remain restricted to contactIds.
- **Never a page on the app's origin** (`utils/upload-types.js`): a video or document is stored under the extension of its allowed type (`video/mp4` → `.mp4`, `text/plain` → `.txt` …), never the file name the client sent, in `routes/uploads.js` and the portal. Files are served with `X-Content-Type-Options: nosniff`, and by their extension on disk: pictures, videos, PDFs and plain text inline (a PDF or text file opens in the browser when its row in a post is clicked); Word, Excel and CSV as downloads (`Content-Disposition: attachment`); anything else (`.html`, `.svg`, `.js` …, from before this or another way in) as a download of `application/octet-stream`.
- Served from `config.uploads.dir`, the folder they are written to.

## Wishlist Share Links

Public read-only links (`/w/{token}`) so relatives without an account can see what people want. A link (`wishlist_shares`) covers an explicit set of contacts (`wishlist_share_contacts`) — one person or the whole family; people not ticked are never included, and new household members are not added automatically.

- Token: 24 bytes `crypto.randomBytes` (base64url). Lookup by SHA-256 in `wishlist_shares.token_hash`; plaintext kept in `token` so members can copy the link again (same trade-off as signage).
- Revoke (`DELETE /api/gifts/wishlist-shares/:uuid`) deletes the row — the link stops working at once. Any member who can see the link may stop it, not only its creator or an admin (owner's decision, 8 Dec 2026; a link is easy to make again). Editing the people keeps the URL.
- Exposure: first/last name and avatar per person, plus title, description, price, product URL and image for **open** items on each person's default wishlist. Fulfilled items are hidden so the link can't reveal what has been bought, and so are wishes marked «Bare hjemme» (`on_shared_links` false, migration 114), in the list and in the image proxy. No UUIDs, no tenant data, no orders.
- Image proxy only serves avatars of the shared people (by position) or the uploaded image of an open item on their lists (by item id) — never an arbitrary path. The item's picture must be in its product's own folder (`/uploads/products/<that product's uuid>/…`) and an avatar in the folder of a contact in the same household; `image_url` is text a member can set, so before 8 Dec 2026 it could point the link at any upload (a private post's picture). A merged product whose picture still sits in the removed product's folder shows none.
- Rate limit 120 req/min per IP. Subject to the global IP/country whitelist: with a whitelist active, recipients outside it cannot open the link.

## Links from users

Addresses that someone typed or a scraped page gave us are only opened when they are `http://` or `https://` (8 Dec 2026). A `javascript:` or `data:` link would otherwise run in the app's page for everyone who clicks it.

- **Server, on write:** a post's link card (`LinkPreviewInput`: `url` and `image_url`) and a product's shop links (`GiftProductInput.url`, `GiftProductLinkInput.url`) must be http(s), or the request is refused with 400. A shop address typed without a scheme (`komplett.no/…`) gets `https://`. `isWebUrl` in `shared/contracts/src/common.ts`.
- **Server, on read:** link cards stored before the check go through `safeLinkPreview` (`shared/contracts/src/posts.ts`) in the post routes and the timeline: no card when the link is not http(s), no picture when the picture is not.
- **The app:** every href or image from user data goes through `safeHref()` (`web/src/lib/safe-href.ts`): http(s) only, plus `mailto:`, `tel:` and `sms:` where a field is meant to be one (contact fields). Control characters anywhere make it no link, since browsers drop them inside a scheme (`java\tscript:`).

## HTTP headers on the pages

nginx sends these with the app's pages (`nginx.v2.conf`, and `nginx.v2-dev.conf` in dev), since 8 Dec 2026:

- `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'`: the app is never shown in someone else's frame (clickjacking).
- The info screen is the exception: it is meant to be shown in a frame on any site (an info-screen system, a dashboard), so `/signage/<token>` (only that path, `^/signage/[A-Za-z0-9_-]+/?$`, the token is base64url) gets no `X-Frame-Options` and `frame-ancestors * http: https:`. Any other path under `/signage/` is a 404 from nginx with the frame-denying headers: served the app there, a framed `/signage/x/y` would show the app's 404 page, which links on to the whole app. As a second wall, the app itself (`web/src/routes/+layout.svelte`) shows nothing and asks for no login when it is in a frame (`window.top !== window`) on any page but the info screen. The info screen's own requests (`/api/signage/feed` and `/api/signage/media`, the token in the path, no cookie) are same-origin inside the frame.
- `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
- The rest of the header's CSP: `base-uri 'self'; object-src 'none'; form-action 'self'`.
- `server_tokens off` (no nginx version in `Server` or on error pages) and `absolute_redirect off` (nginx's own redirects, such as `/api` → `/api/`, give only the path, not `http://` and the container's host behind the TLS proxy).
- The API's own answers (and `/uploads`) get helmet's headers from Express.

### Content-Security-Policy for scripts

The app is one page, `200.html` (adapter-static's fallback, served for every app path), with two inline scripts: the theme script in `web/src/app.html` and SvelteKit's start script. SvelteKit's `csp` setting (`mode: 'hash'`, in `web/vite.config.ts`) puts the policy into `200.html` as a `<meta http-equiv="content-security-policy">` at build time and adds the start script's hash; `vite.config.ts` adds the theme script's hash, computed from `app.html` when it builds. `%sveltekit.head%` comes first in `app.html`, so the meta tag is above the theme script and covers it. The browser enforces both policies, the meta tag's and nginx's header (a meta tag cannot carry `frame-ancestors`, so that one is in nginx). The policy in the meta tag:

| Directive | Sources | Why |
| --- | --- | --- |
| `default-src` | `'self'` | |
| `script-src` | `'self'` + the two hashes | no `'unsafe-inline'`, no `'unsafe-eval'` |
| `style-src` | `'self' 'unsafe-inline'` | `style=""` in the markup: Svelte builds the DOM from HTML templates, and `app.html` has one. Styles set from script (Svelte's `style:`, Leaflet) are not covered by CSP |
| `img-src` | `'self' https: data: blob:` | uploads (`/uploads`, `/api/signage/media`); pictures in link cards and on shop products, loaded straight from their sites (not through our server), and map tiles from `tile.openstreetmap.org` (`https:`); the QR code for two-step login and Leaflet's own icons (`data:`); pictures chosen on the device, shown before upload (`blob:`) |
| `media-src` | `'self'` | videos in `/uploads` |
| `font-src` | `'self'` | Inter, bundled |
| `connect-src` | `'self'` | the API, the event stream (`/api/events`) and SvelteKit's version check |
| `worker-src` | `'self'` | the service worker (`/sw.js`, Web Push) |
| `manifest-src` | `'self'` | `manifest.json` |
| `frame-src` | `'none'` | the app shows no frames (PDFs open in their own tab) |
| `object-src`, `base-uri`, `form-action` | `'none'`, `'self'`, `'self'` | as in the header |

zod would try `Function('')` once to see whether it may compile its checks, which the policy reports as a violation, so in the browser `shared/contracts/src/common.ts` sets `z.config({ jitless: true })` before any schema is made (the API keeps the compiled checks). Web Locks and BroadcastChannel (the login shared between tabs) are not governed by CSP. Only the build has the policy: the Vite dev server injects scripts and styles of its own and talks to its websocket, so dev has only nginx's header.

**Tests:** every e2e test fails if the page reports a `securitypolicyviolation` (`web/e2e/fixtures.ts`). That only bites in `scripts/isolated-test.sh <name> e2e-built --ignore-snapshots`, which builds the app and serves it with nginx and the repo's `nginx.conf` and `nginx.v2.conf`, as in the prod image, and runs the whole suite against it. There, `web/e2e/frames.spec.ts` also checks nginx's headers (frames allowed on `/signage/<token>`, a 404 deeper under `/signage/`, denied elsewhere, no version in `Server`). In both modes it shows the info screen in a frame on another origin (with its pictures), and other pages in such a frame showing nothing. Run `e2e-built` after changing the policy, `app.html`, or anything that loads from a new place.

## Signage Security

Token-based, read-only display for TVs — conceptually similar to portal share links but entirely passive (no write operations, no login).

### Token
- 48 bytes `crypto.randomBytes`, stored as SHA-256 hash in `signage_screens.token_hash`.
- URL: `/signage/{token}`. Token IS the authentication — no cookies, no headers.
- `POST /:uuid/regenerate-token` issues a new token and invalidates the old URL.

### Data exposure
- Only returns posts matching the screen's configured contacts, visibility filter, and date range.
- Respects `is_sensitive` filter (default: exclude sensitive content).
- Response contains only: post body (if configured), post_date (if configured), contact first names (if configured), image file paths, reaction counts, last 3 comments. No UUIDs, no user IDs, no metadata.
- `Cache-Control: private` — shared CDN edge nodes won't cache family data.

### Media proxy
- `/api/signage/media/:token?path=...` — serves images without requiring a JWT.
- **Only pictures the screen's own feed can show** (8 Dec 2026): the path must be the `file_path` or `thumbnail_path` of an image (`image/*`) on a post that passes the screen's filters (`screenPosts` in `routes/signage.js`, the same query the feed reads from: its household, its people, visibility, sensitive, days back). Anything else is 404, even a file that exists: another household's files, private and circle posts, documents and videos, profile pictures. Before, a token (which sits in other sites' frames) opened every file under `/uploads` of every household.
- Path traversal hardened: rejects `..`, absolute paths (`/`, `\`), null bytes. Uses `path.join` (not `path.resolve`) and `startsWith(uploadsDir + path.sep)` to prevent both directory escape and prefix-collision attacks (`/app/uploads-secret/` cannot match `/app/uploads`).

### Rate limiting
- Dedicated signage limiter: 60 req/min per IP (stricter than the general 1000/15min API limiter).
- Public path matching uses anchored regex (`/^\/(?:feed|media)\/[^/]+$/`) to prevent accidental auth bypass on future routes.

### Deactivation
- `is_active = false` immediately blocks all feed and media requests.
- Delete removes the screen row entirely — token becomes permanently invalid.

## URL Scraping (SSRF Protection)
- The link preview (`GET /api/posts/link-preview`), the shop page reader (`GET /api/gifts/products/scrape`) and the remote picture (`GET /api/media/remote-image`) fetch external URLs server-side, all through `platform/remote-image.ts` (`fetchPublicPage`, `fetchRemoteImage`; the scrapers since 8 Dec 2026, before which they used `fetch` with a host blocklist that a DNS name or a redirect got around)
- **Only http(s) on ports 80 and 443**, no user:password in the URL, no single-label or `.local`/`.internal`/`.localhost` names
- **Public addresses only, checked on every connection**: the DNS answer itself is checked (`publicLookup`), so a name that points inside, or changes to after a first check, is refused. Not public: 0/8, 10/8, 100.64/10, 127/8, 169.254/16, 172.16/12, 192.0.0/24, documentation and benchmark ranges, 192.168/16, multicast and reserved; `::`, IPv4-mapped (checked as the IPv4 address), NAT64 (`64:ff9b::/96`, `64:ff9b:1::/48`), `100::/64`, `2001::/23`, `2001:db8::/32`, 6to4 (`2002::/16`), `fc00::/7`, `fe80::/10`, `ff00::/8`
- **Redirects** are followed by hand (at most 4), each new address checked the same way
- **Size and time**: a page is read up to 1 MB, a picture up to 10 MB; 10 seconds in all
- A refused address is a 400; other failures leave the scrapers' answer empty
- **Bot-detection**: discards results from Cloudflare/captcha pages
- Tests (`backend/test/api/scrape-ssrf.test.ts`) replace DNS and the HTTP client, so nothing goes out

## Rate Limiting
- All API: 1000 req/15 min, `/api/auth` included (8 Dec 2026; before, `/refresh`, `/passkey/login-options` and the rest under `/api/auth` without a stricter limit had none). The info screen's `/api/signage/feed` and `/api/signage/media` have limits of their own instead
- Auth endpoints: 20 req/15 min (login, register, 2FA, forgot-password, invite, member-edit (where an admin turns off a member's two-factor), invitation lookup, accept and resend, and the routes that check your own password: `/2fa/disable` and `/change-password`)
- The codes from the authenticator app have a limit per account as well (Two-Factor Authentication above)
- Portal API: 200 req/15 min
- Portal auth: 20 req/15 min (login, link validation)

## Password Reset
- Token: 32 bytes random, stored as SHA-256 hash in `users.reset_token_hash`
- Expires after 1 hour
- Single-use (cleared after successful reset)
- All sessions revoked on password reset
- Rate limited (20 req/15 min)
- Generic response prevents user enumeration
- Configurable toggle in system settings (`password_reset_enabled`)

## Multi-Tenant Access
- Users can be members of multiple tenants/households via `tenant_members` table
- Switching tenant requires explicit membership — no exceptions, not even for system admins
- **Auth middleware validates membership on every request** — if user is on a non-home tenant, `tenant_members` is checked. Revoked memberships immediately block access (403)
- System admins can manage tenants (reset passwords, delete) but NOT access their data
- Tenant switching generates a new JWT with the target `tenantId`
- `homeTenantId` in JWT preserves the user's original tenant
- `linked_contact_id` is stored per-tenant in `tenant_members`, NOT on the user — prevents cross-tenant data leakage
- All data queries filter by `req.tenantId` from JWT — switching tenant switches all data context
- Auto-created contact when user is invited to a new tenant
- Membership is managed by tenant admins (invite) or system seed (migration)
- **The role is per household.** In the home household it is `users.role`; in any other household it is `tenant_members.role`. The auth middleware puts the role in the active household on `req.user.role`, `domain/auth/household.ts` (`roleIn`, `requireAdmin`) checks the same, and `/api/auth/me` and `/api/auth/my-tenants` show it. An admin of a household can change the role and linked person of a member whose home is elsewhere, but not their name, e-mail, password or sign-in (403). Moving the home role into `tenant_members` only would rewrite data, so it is not done.
- **The last admin is counted per household**, with the rows locked in the transaction, so two admins stepping down at once cannot leave a household without one.

## Roles and permissions (RBAC)

Each household is on its own. The role is per membership (`users.role` at home, `tenant_members.role` elsewhere), and neither an admin role in another household nor `is_system_admin` gives anything in this one: `requireAdmin` (`domain/auth/household.ts`) and the admin checks in the older routers read only the role here. System administration (`/api/system`) is separate.

- **Roles:** `admin` (Administrator), `member` (Medlem) and `limited` (Begrenset, for children, say). Admins may always do everything.
- **Permissions:** a fixed list of actions (`shared/contracts/src/permissions.ts`), each `all`, `own` or `none` for members and limited members: `contacts.create`, `contacts.edit`, `contacts.delete`, `posts.delete`, `gifts.delete`, `groups.delete`, `labels.manage`, `circles.manage`, `cleanup`. Members, invitations, roles, trusted networks, sessions, AI access, import and the family portal are admin-only and not in the list. The MomentGarden import (`/api/import`, every route) also reads and writes only posts and people the admin may see ([integrations.md](integrations.md)).
- **Export is admin-only again** (8 Dec 2026): the backup holds every member's private and circle posts and the whole household, so no role can be given `export`. It stays in `Permissions` (`/auth/me` says `none` for others, so screens can ask), but not in the matrix (`PermissionAction`, `PERMISSION_ACTIONS`): `PUT /api/auth/permissions` refuses it (400), and its only scope for other roles is `none` (`ACTION_SCOPES`), so a grant stored before is ignored. The security log (`audit_log`: sign-ins, IP addresses and devices of every member) is not in the backup (`LEFT_OUT` in `domain/export/tables.ts`).
- **«own»** is the row's `created_by`. Every action whose rows have it can be `own`: contacts, posts, gift orders, occasions, products, wishes and product links, and groups, labels and circles (migration 097 added the column; older rows have none). A row without `created_by` is never anyone's own. Adding people, export and clean-up are all or nothing.
- **What the actions cover:** `contacts.edit` also covers a person's addresses and relationships (`domain/addresses`, `domain/relationships`). A change to an address must be allowed for everyone linked to it when the address itself changes.
- **Relationships are looser** (owner's decision, 8 Dec 2026, replacing «allowed for both people»): anyone with `contacts.edit` at `all` or `own` may add a relationship between two people they can see, whoever added the people. Changing or deleting one is for whoever added it (`relationships.created_by`, migration 116) or anyone with `contacts.edit` at `all`; older relationships have no maker and are changed only with `all`. `none` adds nothing. The person page and the family graph say per relationship whether it is the caller's (`mine`), so the app greys out what they cannot change. The older routers go through the same service. `gifts.delete` also covers wishes and product links. `labels.manage` covers putting people on labels and taking them off, also through `PUT /api/contacts/:uuid` (`labels`) and «Konverter til gruppe» when the label is removed; sending the labels a person already has needs nothing. With `circles.manage` set to `own`, the list of circles has only the caller's own.
- **Changing a post** (8 Dec 2026): the one who wrote it (`created_by`) may do everything with it. Anyone else needs `posts.delete` at `all` (admins always have it) to change its text, people, groups, place, day or link card, move it («Flytt»), or add, remove or turn its photos (`updatePost`, `addMedia`, `removeMedia`, `rotateMedia`); changing who sees it (visibility and circle) is for the writer or an admin only. Before, anyone who could see a post could rewrite it, widen a circle post to everyone and delete its photos. Sending the audience a post already has (a form that sends every field) is no change. The rules are `mayEditPost` and `mayChangeAudience` in `domain/posts/access.ts`; the app gets them per post as `can_edit` and `can_change_visibility` and shows «Endre», «Flytt», «Hvem ser det» and «Roter» only when allowed. Comments and reactions are open to everyone who sees the post, as before.
- **Defaults** (no rows in `household_permissions`): members keep what they could do before (everything with people, posts, gifts, groups and labels), but not circles, export or clean-up. Limited members add and change people, and delete only their own people, posts and gifts.
- **Enforced in the backend** by one helper, `can(ctx, action, row)` / `requirePermission` in `domain/auth/permissions.ts`, called by the services and by guards on the older routers that have no service yet. A refusal is 403 `forbidden`. API tokens act with the role of the user who made them. Portal guests have their own rules in the services.
- **Admins change the matrix** in Innstillinger → Husstand og medlemmer → Roller og tilgang (`GET/PUT/DELETE /api/auth/permissions`, admins only). Each change is logged as `household.permission` (reset: `household.permission_reset`) and reaches every screen through `household.changed`.
- **The bin and the duplicate tools are now checked by the server** (`cleanup`); before, only the UI kept them to admins.
- **Duplicate posts have the same audience** (8 Dec 2026): posts with the same text at the same second are copies («Like innlegg», and one card in the timeline) only when they also have the same visibility and circle, and for private posts the same writer (`twinOf` in `domain/posts/duplicates.ts`). A merge of a group with different audiences is refused (409). Before, merging could turn a private or circle copy's people, photos and comments into part of a shared post.
- **Groups with the same name** (Opprydding → Like grupper, `/api/companies/tools/*`: list, set aside, merge preview and merge) need `cleanup` too, like merging people. The list covers the household's groups with the same name (case and spaces aside); a merge moves every row that points at the group that goes (`GROUP_REFERENCES` in `domain/groups/merge.ts`, a test checks it against the foreign keys) and deletes it. Blocked for API tokens, like the contact tools.

## System administration
For users with `users.is_system_admin` only, whatever their role in a household, and never through an API token: Innstillinger → Systemadministrasjon (`/settings/system`), the routes under `/api/system` and `GET /api/auth/tenants`, and the services `domain/auth/system.ts` (households) and `system-settings.ts` (settings, e-mail, who may reach the app). The services read the flag from the database on every call (`requireSystemAdmin`), and the router refuses others first. Being a system admin gives nothing inside a household (see Roles and permissions).

- **Households:** list, create (with a first admin; without an e-mail the admin has no login), a new password for one account there (signed out everywhere, told by e-mail without the password), and delete with the system admin's own password. The system admin's home household and the one they are in cannot be deleted. Audited as `system.tenant.create`, `system.password.reset` and `system.tenant.delete`.
- **Settings:** open registration (through the API only; the app has no page for it), «Glemt passordet?» and the family portal (`system.settings.update`).
- **E-mail:** the SMTP settings. The password is never sent back (a mask), and sending the mask or nothing keeps it. `host: ''` clears SMTP; `host` left out changes only the rest (the e-mail on a new sign-in). `system.smtp.update`.
- **Who may reach the app:** see IP Security above.

## Forgotten password
Only when a system admin has turned `password_reset_enabled` on. `POST /api/auth/forgot-password` answers the same whether the address has an account; if it has, the user gets a link to `/reset-password#<token>` that lasts an hour (links sent before the switch, with `/v2`, still work: `lib/domain/redirects.ts`). The token is 32 random bytes, stored as its SHA-256 hash, sent after `#` so it never reaches a server log, and posted back in the body of `POST /api/auth/reset-password`. Using it sets the password, clears the token and «must change password», and ends every session of the account (`domain/auth/password-reset.ts`). Both are audited (`password.reset.request` with the address and whether it has an account, `password.reset.apply`). For an address with an account the request also writes the token (one indexed UPDATE) before answering, a few milliseconds more than for an unknown one; accepted, as moving it off the request would delay the e-mail's link.

## Who can sign in
Only the household's members sign in. An invitation from an admin of the household is the only way in; the public pages that are shared out (such as a wish list) work without signing in.

- **The sign-in screen** (`web/src/lib/domain/SignIn.svelte`) is shown on every page while nobody is signed in, and at `/login`. It has e-mail and password, passkeys, the code from the app or by e-mail, «Glemt passordet?» (only when `password_reset_enabled` is on) and a new password when the first came by e-mail. It never offers registration, whatever the setting says. It calls the login routes in `routes/auth.js`; `backend/test/api/signin.test.ts` pins their answers to the contracts (`SignedIn`, `LoginStep`).
- **The invitation page** (`/invite#<token>`) reads the token after `#` and sends it in POST bodies only.
- **No tokens in the page's storage:** the refresh token is an httpOnly cookie and the access token is kept in memory (Session cookie, above).

- **Open registration is off by default.** `POST /api/auth/register` and `GET /api/system/registration-status` read the system setting through one helper, `domain/auth/registration.ts`: a missing `registration_enabled` means off. The very first user of a fresh install may always register (or nobody could). A system admin can still turn registration on. API tests turn it on for the test database (`createFamily`), and a test checks that register is refused when the setting is missing.

## Member Invitation
Admins add members in Innstillinger → Husstand og medlemmer, through `POST /api/auth/invite` (`domain/auth/members.ts`, admin of the household required). Without login (a child) only a name and a person are made.

**By link (`by_link: true`, what the app sends)**, in `domain/auth/invitations.ts`:
- The member is a `users` row without a usable password, and inactive, until they accept. A row in `invitations` holds the SHA-256 hash of a 32-byte random token, never the token.
- The admin chooses how long the link lasts: 7 days (the default), 30 days, or until it is used (`expires_at` null).
- The e-mail has the link `<app>/invite#<token>`. The token is after `#`, so it is never in a server or proxy log; the page sends it in a POST body. The answer to the admin has the link once, to share another way when e-mail is not set up.
- `POST /api/auth/invitation` tells what a link is for (household, and the e-mail only while it can be used). `POST /api/auth/invitation/accept` sets the password the member chose, activates them, marks the invitation used and signs them in. The row is locked, so a link cannot be used twice. Expired, withdrawn or used links are refused (409); unknown ones are 404. Both are behind the login rate limiter.
- Admins can send a new link (`POST /api/auth/members/:uuid/invitation`; the old one stops working) or withdraw it (`DELETE …/invitation`), also after it expired. Logged as `member.invite_resend` and `member.invite_revoke`; accepting as `member.invite_accept`.

**With a password** (the API only; v1 did this, the app always sends a link):
- Password auto-generated (12-byte base64url) if not provided
- `must_change_password` flag set when welcome email sent with credentials
- On login, user is redirected to profile with forced password change prompt
- Flag cleared after successful password change
- Password sent in email only once (initial invite) — no resend option, and it does not expire; deactivating the member is how it is withdrawn
- All login paths (direct, 2FA, passkey) check and enforce the flag
- The welcome e-mail escapes the name, household and password in its HTML

**Checks on members** (`PUT /api/auth/members/:uuid`): only admins of the household; nobody deactivates themselves; e-mail validated and unique; names cannot be emptied; a new password signs the member out everywhere and they are told by e-mail; turning their login off ends all their sessions (8 Dec 2026; before, turning it on again brought the old sessions back); turning off their two-factor needs the admin's own password; the linked person must be one the admin can see and not linked to another member (404, 409).

**No taking over an account that opens more** (8 Dec 2026, `mayTakeOver` in `domain/auth/members.ts`): a member's sign-in (a new password, a changed e-mail, two-factor turned off, login turned off or on) opens every household they are in. An admin may change it for a member at home in their household only when that gives the admin nothing they do not have: for a system admin only when the admin is a system admin too, and for a member who is admin in another household only when the admin is admin there too (or a system admin). Otherwise 403. Their name, role here and linked person can still be changed, and an unchanged e-mail or login state (as a form sends them) is no change.

## Trusted networks and the household's sessions
- `PUT /api/auth/tenant/security` checks every entry: an IPv4 address, an IPv4 range (CIDR, /0–32) or a single IPv6 address. An IPv6 range is refused: `utils/ip.js` cannot match it, and it would have counted every IPv6 address as trusted.
- `DELETE /api/auth/tenant-sessions/:uuid` (an admin signs a member out of one device) only finds sessions of members of the active household. Before the move to `domain/auth/household.ts` it always answered 500.

## The bin
Deleted people and posts can be restored or deleted for good from Innstillinger → Papirkurv (clean-up: admins, and whoever they let; checked by the server). The bin shows only what the caller could see before it was deleted: people shared with the family or made by them, and sensitive people and posts only in sensitive mode. Deleting for good is always a user's choice after a danger confirm; it removes the person, their photos and fields, and their links in the other areas through those areas' own services in one transaction (posts and addresses stay), then the files.

## Audit Logging

Security-relevant events are persisted to the `audit_log` table via [utils/audit.js](../backend/src/utils/audit.js). Write path is fire-and-forget so audit failures cannot break the user's action; errors still go to stderr so silent breakage is detectable.

### Events logged today

| Action | Trigger |
|--------|---------|
| `login.success` | Signed in, with `details.method`: `password`, `password+totp`, `password+backup_code`, `password+email_code` or `passkey` |
| `login.fail` | Wrong email (user_id null) or wrong password; a wrong, reused or locked code from the app (`bad_totp`, `bad_totp_locked`, `totp_reused`, `totp_locked`), a wrong e-mail code, a passkey that did not verify |
| `logout` | A session signed out with its cookie (or, without one, its access token) |
| `access.blocked` | `accessControl` middleware rejected by IP or country whitelist |
| `session.revoke` | Admin revoked a tenant member's session; a user ended one of their own sessions, or all their others |
| `password.reset.request` / `password.reset.apply` | «Glemt passordet?» asked for (with the address and whether it has an account) and used |
| `password.change` | A user changed their own password |
| `twofa.enable` / `twofa.disable` | A user turned their own two-factor on or off |
| `tenant.switch` | User switched active tenant |
| `member.invite` | Admin added a new member (stores role, email, login_enabled) |
| `member.update` | Admin changed another member's fields (stores the list of changed keys, never the new password) |
| `member.invite_resend` | Admin sent a new invitation link (stores when it expires) |
| `member.invite_revoke` | Admin withdrew an invitation |
| `member.invite_accept` | An invited member chose a password and signed in |
| `household.permission` | Admin changed what a role may do (stores role, action and scope) |
| `household.permission_reset` | Admin set every role back to the defaults |

Rows capture `tenant_id`, `user_id`, `portal_guest_id`, `action`, `entity_type`, `entity_id`, structured `details` (JSON), `ip_address`, and `user_agent`. Pre-auth events (blocked IPs, failed logins without a matched user) have null `tenant_id` and `user_id` — migration 081 relaxed the schema so this works.

### Not logged yet (planned)
- Passkey register/remove
- Tenant-IP-security setting changes
- Export start/download
- Portal guest actions
- Signage token usage

Guidance for future code: prefer a single `logAuditFromReq(req, { action, ... })` call at the point where the event completes; do NOT wrap it in `await` (fire-and-forget). Action names are in [utils/audit.js](../backend/src/utils/audit.js) — extend that vocabulary rather than inventing ad-hoc strings.

## Accepted (by design)

Found in the review of 8 Dec 2026 and kept as they are:

- **Address ids are numbers** that can be read within the household: addresses belong to the household, and every member may see them.
- **One system admin can act on another** through system administration (a new password, for example): system admins are trusted with the whole installation. A household admin cannot (Member Invitation above).
- **The wish «oracle»**: what a recipient can tell about surprises from their own wish list (a wish that is taken or marked as bought). Hiding it would make the list lie to its owner.

## Security Audit History
- Round 1: Initial implementation review
- Round 2: Route-by-route review — fixed HIGH/MEDIUM issues (label-tenant injection, file-tenant bypass, type-validation)
- Round 3: Admin security — password validation, session revocation, rate limiting on admin routes, 2FA reset requires password
- Round 4: Portal security — contact leakage fix, rate limiting, ephemeral guest traceability, idempotent migrations
- Round 5: Comments/reactions overhaul — XSS fix in data-people attribute (JSON in HTML), tenant_id check on portal comment deletion, thumbnail regex tightened to match only photo files (not arbitrary paths with `_thumb`)
- Round 6: Portal posts + link preview — SSRF protection on URL scrape endpoints (blocklist for internal hosts/IPs, protocol whitelist), post_date validation (reject non-date values), portal post creation enforces tenant_id + contactIds access, portal media upload restricted to own posts
- Round 7: Member invitation — forced password change on first login when credentials sent via email, must_change_password flag on all login paths (direct, 2FA, passkey)
- Round 8: Multi-tenant — tenant_members junction table, switch-tenant requires membership (no system admin bypass), auth middleware validates membership on every request (revoked members blocked immediately), system.js tenant creation adds to tenant_members, idempotent migration, tenant switcher on profile page. Verified with API tests: forged JWT for non-member tenant returns 403.
- Round 9: Author model — `author_contact_id` replaces `created_by` → `tenant_members` → `contacts` join chain for author display. Direct FK to contacts table — survives user/guest/membership deletion. All contact lookups in mg-imported endpoint defensively filter by tenant_id. PUT /posts/:uuid/author validates contact, user, and guest against tenant_id. Image rotation endpoint validates post ownership + tenant scope.
- Round 10: Global access control + broad review — triggered by the discovery that the system-level IP/country whitelist only fired on login routes. Scope changed to global (`accessControl` middleware on every `/api` and `/uploads` request). Fail-closed on geolocation when a country whitelist is configured. Follow-up review uncovered several MEDIUM/HIGH issues also fixed in this round:
  - `DELETE /api/auth/tenant-sessions/:uuid` now scoped by `tenant_members` — previously an admin in tenant A could revoke any session in tenant B by UUID
  - `POST /api/posts/:uuid/comments` and `/reactions` now require the same visibility filter the GET-side uses — previously any tenant member with a private post's UUID could attach comments or reactions the post author would not expect
  - `GET /api/posts/:uuid/reactions` likewise enforces visibility
  - MomentGarden sync (`user_map` lookups) now filters contact UUID by `tenant_id` — previously a user-supplied map could reference a contact from another tenant
  - `req.user.is_system_admin` → `req.user.isSystemAdmin` in 4 places where the snake_case name never existed (middleware sets camelCase). Fixed silently-broken admin gate on MG-admin endpoints
  - `JWT_SECRET` + `CORS_ORIGIN` now fail-fast at startup in production — previously `JWT_SECRET` would fall back to `'change-me-in-production'` and CORS would default to `*` if env vars were missing
  - `audit_log` table was created in migration 019 but never used; wired up via `utils/audit.js` for login/session/tenant/member events and the `access.blocked` middleware
- Round 11: Contact visibility on member lists — `GET /api/companies/:uuid` (current + previous members) and `GET /api/labels/:id/contacts` returned other users' `private` contacts and sensitive contacts (name + avatar). Both now apply `filterVisibleContacts(req)` (new, `utils/visibility.js`) and `filterSensitiveContacts(req)`. Also fixed `GET /api/contacts` using `visibility = 'shared'` only, which hid `family` contacts from other members' contact list and search.
- Round 12: Post visibility centralized (`utils/visibility.js`) while adding visibility circles. Every inline `visibility IN ('shared','family') OR created_by` check on posts and contacts replaced with the shared helpers. Holes found and fixed on the way:
  - `GET /api/posts/geo` (map) had **no visibility filter** — other users' private posts' photos, GPS and body text appeared on the map
  - `GET /api/posts/:uuid/comments` had no visibility filter — comments on a private post were readable by UUID
  - `POST/DELETE /api/posts/:uuid/media`, `POST …/rotate` had no visibility filter — any member could add/delete/rotate media on a private post by UUID
  - `DELETE /api/posts/:uuid/comments/:id` now requires the post to be visible
  - `/uploads/posts/…` served media from private posts to every tenant member, and media from `family`/sensitive posts to portal guests whose contacts were tagged
  - `GET /api/posts/trash` listed other users' deleted private posts (with body); restore/permanent-delete likewise
  - `GET /api/posts/gallery` used `shared` only — `family` posts were missing from galleries (functional bug)
  - `GET/POST /api/export/data|full` were open to every member and include all private posts/contacts/gifts of the household — now admin-only (the Settings UI was already admin-only)
