# Security model

**What:** Who may reach what in this app, what is public on purpose, and why.
**Read this before** changing authentication or access control, or before acting on a security finding.
**See also:** [principles.md](principles.md) §4, and [security.md](security.md) for how each rule is built.

> **Rule for agents and reviewers:** a finding that contradicts this document is a question for the owner, not a fix. Something open that is *not* listed here is a bug until the owner says otherwise. If this document is wrong, update it in the same commit as the code.

## Users and trust boundaries

- **Household members** sign in (password + 2FA or e-mail code outside trusted networks, or a passkey). An admin's invitation is the only way in; open registration is off. Roles per household: Administrator, Medlem, Begrenset ([security-access.md](security-access.md#roles-and-permissions)).
- **Households are watertight.** Every row has `tenant_id`; a role in one household, or system admin, gives nothing in another ([security-auth.md](security-auth.md#several-households)).
- **Inside a household** there are further walls: visibility (`private`, `circle`), sensitive mode per session, and gifts secret from their recipients until the occasion is over ([security-access.md](security-access.md)).
- **System admins** run the installation (households, SMTP, IP lists) but don't get into households' data.
- **Anonymous visitors** reach only what is listed below.
- **All of `/api` and `/uploads`** (except health) is behind the system-wide IP and country whitelist when one is set.

## Public by design

| Surface | Why it is public | What protects it instead | Owner decision |
|---|---|---|---|
| `GET /api/health`, `GET /api` | Uptime monitoring (Pulse) | Says only status, version and environment; registered before the IP whitelist on purpose | 2026-12 (v2 plan) |
| `GET /api/health/limits` | Pulse's «WhoAreYou rate limit» monitor | Says only whether a limit refused anyone in the last 2 min; no addresses or logins | 2026-12-09, Robert |
| Login routes under `/api/auth` (`/login`, `/2fa/*`, `/passkey/login*`, `/forgot-password`, `/reset-password`, `/invitation*`, `/refresh`, `/logout`) | Signing in | Login rate limit (20/15 min), TOTP lockout, same answer and timing for unknown accounts, cookie with `SameSite=Strict` + `X-Requested-With` + `Origin` check ([security-auth.md](security-auth.md)) | 2026-12-08, Robert |
| `POST /api/auth/register`, `GET /api/system/registration-status` | First user of a fresh install | Registration off unless a system admin turns it on; only the first user may always register | 2026-12-05, Robert |
| `/w/<token>` and `/api/public/wishlists/<token>[/image]` | Grandparents without an account see the children's wishlists | 24-byte token (hash stored), explicit people per link, only open wishes not marked «Bare hjemme», only the product's own picture, revocable by any member, 120/min, `noindex`/`no-referrer` ([security-public.md](security-public.md#wishlist-share-links)) | 2026-12-07/08, Robert |
| `/signage/<token>`, `/api/signage/feed/<token>`, `/api/signage/media/<token>` | Info screens on a TV, also framed on other sites | 48-byte token (hash stored), made and managed only by the household's admins, optionally only from chosen addresses or countries (else a 404 like an unknown token), only posts matching the screen's filters, media only from its own feed, can be turned off or given a new token, 60 and 600/min ([security-public.md](security-public.md#signage-info-screen)) | 2026-12-08 and 2026-12-22 (admins only, address and country lists), Robert |
| `/api/portal/*` (family portal) | Guests (grandparents) with their own login or a share link | **Switched off in code** (`PORTAL_ENABLED`, 404 everywhere) until the app has portal pages | 2026-12-08, Robert |
| `GET /api/extension`, `GET /api/extension/<zip>` | The browser extension for the family to download from Innstillinger | Only the extension's own files (no tests, config, data or secrets); the same code is public on GitHub, and the extension reaches nothing until the user signs in to WhoareYou; public API rate limit and IP whitelist | 2026-12-22, Robert |
| The app's static files (`/`, `/_app/*`, `/sw.js`, `manifest.json`, icons) | It's an SPA: the sign-in screen must load | Holds no data; every data call needs a login | 2026-12-08, Robert |

## Authenticated surfaces and roles

- Every other `/api` route needs `authenticate` + `tenantScope` (`backend/src/app.js`), and files under `/uploads` need the media cookie or a header, with a check per folder ([security-network.md](security-network.md#uploads)).
- What each role may do: [security-access.md](security-access.md#roles-and-permissions). The check lives in `can()` / `requirePermission()` in `domain/auth/permissions.ts`; visibility in `domain/*/access.ts` (and, for the older routers, `utils/visibility.js` with the same rules).
- Admin-only: members, invitations, roles, trusted networks, sessions, AI access, import, the portal, export, info screens.

## Service-to-service and tokens

- **API tokens for AI agents** (`way_…`): made by an admin, 1 h–7 days, read or write, never DELETE, only seven areas, optionally locked to IP addresses, logged per request ([security-auth.md](security-auth.md#api-tokens-ai-agents)).
- **Web Push**: VAPID keys in `system_settings`; payloads encrypted per subscription ([security-public.md](security-public.md#web-push)).
- **Outgoing fetches** (link previews, shop pages, remote pictures, Web Push) only to public addresses, checked on every connection ([security-network.md](security-network.md#fetching-remote-pages-and-pictures-ssrf)).
- **SMTP**: the password is in `system_settings`, never sent back to the client. Countries are looked up in a local file, so no address leaves the server ([security-network.md](security-network.md#country-lookups)).

## Incidents

Suspected break-in: follow the shared runbook, `Z:\homelab\app-standard\security\incident-runbook.md`, and tell the owner at once. In this app:

- **Sessions:** a user ends their other devices on their account page; a household admin ends a member's session, turns their login off, or signs out everyone in the household with its portal guests (Husstand → Sikkerhet i husstanden → «Logg ut alle»); a system admin signs out the whole installation (Systemadministrasjon → Innlogging → «Logg ut alle»); a new password ends all of a user's sessions ([security-auth.md](security-auth.md#sessions)).
- **AI tokens:** revoked under Innstillinger → AI-tilgang ([security-auth.md](security-auth.md#api-tokens-ai-agents)).
- **Portal guests and shared links:** turned off per guest, wishlist link or info screen ([security-public.md](security-public.md)).
- **Logs:** `audit_log` (logins, failures, blocks, token calls, writes, admin changes; system admins read it under Systemadministrasjon → Logg, each user their own sign-ins under Sikkerhet → Innlogginger), `export_log`, and the container's stdout (rate-limit refusals) through Pulse.
- **What an attacker read:** `access_log`, one row per call by an account, AI token or portal guest, 12 months back. Download it as CSV per account, token or guest and period: Systemadministrasjon → Logg → «Hva ble lest» (every household), or Husstand → Sikkerhet → «Hva ble lest» (a household admin, their own). Directly in MySQL: `SELECT * FROM access_log WHERE user_id = ? AND created_at BETWEEN ? AND ?` ([security.md](security.md#access-log)).
- **Lock everyone out:** set `login_ip_whitelist` in `system_settings` ([security-network.md](security-network.md#ip-and-country-whitelists)).
- **Backups and restore tests** are Pulse's job, not the app's (S-17).

### Changing a secret

Secrets are never in git. Environment values live in the stack's settings in Pulse; the rest in `system_settings`. `JWT_SECRET` was changed on dev on 2026-12-22 (S-16): the app started on the new key, old access tokens were refused, and `/api/auth/refresh` needs only the cookie and the hashed row in `sessions`, so signed-in devices carry on.

| Secret | Where | How to change | What happens |
|---|---|---|---|
| `JWT_SECRET` | Pulse env | Generate a new one in Pulse (hex:32), deploy | Access tokens (15 min), media cookies and half-done 2FA steps stop. Refresh tokens are random values hashed in `sessions`, so devices get a new access token on their own. To throw everyone out as well: Systemadministrasjon → Innlogging → «Logg ut alle» |
| `DB_PASSWORD` (and `DB_ROOT_PASSWORD` with `with-db`) | Pulse env | Set the new password in MySQL first (`ALTER USER`), then in Pulse, deploy | The app is down between the two steps |
| SMTP password | `system_settings` | System admin → Innstillinger, after changing it at the provider | None |
| VAPID keys | `system_settings` (`vapid_*`) | Delete both rows and all `push_subscriptions`; the app makes new keys | Every device must turn push on again |
| AI tokens, share links, portal and signage tokens | Database, as hashes | Revoke and make new ones in the app | The old link or token stops at once |
| `PULSE_EVENTS_KEY` | Pulse env | New key in Pulse, deploy | None |

## Accepted risks

| Risk | Reason | Accepted by / date | Review by |
|---|---|---|---|
| Address ids are numbers that can be read within the household | Addresses belong to the household; every member may see them | Robert, 2026-12-08 | 2027-12 |
| One system admin can act on another (e.g. set a new password) | System admins are trusted with the whole installation; a household admin can't | Robert, 2026-12-08 | 2027-12 |
| The wish «oracle»: a recipient can tell a wish is taken from their own list or link | Hiding it would make the list lie to its owner | Robert, 2026-12-08 | 2027-12 |
| Sensitive mode only guards against people near the screen | It is meant for guests and projectors, not a compromised browser | Robert, 2026-12 (design) | 2027-12 |
| The e-mail login code is weaker than TOTP or a passkey | Usability for family members; a passkey is offered after login | Robert, 2026-12 | 2027-12 |
| No second factor on a trusted (home) network, admins and system admins included | Being on the home network is the second factor; 2FA is required everywhere else, and a session that leaves the network is capped at 30 days | Robert, 2026-12-22 | 2027-12 |
| Portal sessions last 365 days (when the portal is back) | Made for grandparents; admins can revoke | Robert (v1) | When the portal is rebuilt |
| TOTP lockout and passkey challenges are kept in memory | One API process; a restart only resets counters | Robert, 2026-12-08 | 2027-12 |
| The Chrome extension zip is not signed or checksummed outside the server (S-29) | It is installed by hand, rarely, by one family, and never updates itself; someone who can swap the zip already owns the server. Publish a SHA-256 or use the Chrome Web Store if others start using it | Robert (left to Claude), 2026-12-22 | 2027-12 |
| The audit log has no before/after for content changes (S-09) | It records who changed what, when and from where; deleted things can be restored from the bin. Worth building when people outside the family use the app | Robert (left to Claude), 2026-12-22 | 2027-12 |
| A system admin can point SMTP and Pulse at an address on the local network | Mail servers and Pulse are often there, so the rule for outgoing fetches can't apply. The saved password or key is never sent to a new address | Robert, 2026-12-26 | 2027-12 |
| An import reads a ZIP of up to 1 GB into memory | Only the household's admin can; what it unpacks to is limited (`utils/zip-limits.js`) | Robert, 2026-12-26 | 2027-12 |
| The Chrome extension may read any site (`host_permissions`) | It reads products from any shop, only in a tab it opened itself or one the user clicked in; only WhoareYou's own https pages can ask it | Robert, 2026-12-26 | 2027-12 |
| The SMTP password, the VAPID private key, the Pulse key and the authenticator-app secrets are stored readable in the database (S-44) | The app must be able to use them; a key to encrypt them with would lie on the same server. Backups of the database hold them too | Robert, 2026-12-26 | 2027-12 |
| An open live page keeps running up to 15 minutes after sign-out | The access token lives that long; closing it at once would need a lookup on every message | Robert, 2026-12-26 | 2027-12 |
| Invitations are limited per address only | Only a household admin can send them | Robert, 2026-12-26 | 2027-12 |
| Personal data is kept until a member deletes it | It is the household's own archive | Robert, 2026-12-26 | 2027-12 |
