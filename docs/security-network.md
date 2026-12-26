# Security: network, headers, uploads and outside content

Part of [security.md](security.md).

## Client IP

Every rule below, the login rate limits, the audit log and the sessions list use one address: `req.ip` (`getClientIp` in `utils/ip.js`). Express's `trust proxy` sets it from `http/client-ip.ts`.

- **The chain:** client → external proxy (Nginx Proxy Manager, which adds its address to `X-Forwarded-For`) → the container's nginx → node on loopback.
- **Only the address the external proxy saw counts:**
  - Hop 0 (the socket) must be loopback.
  - Hop 1 must be the external proxy: `TRUSTED_PROXIES` (addresses or CIDR, here `192.168.1.210`). When unset, any private address counts, so set it in prod.
  - Nothing further left in `X-Forwarded-For` is read.
- **Spoofing doesn't work.** A client writing its own `X-Forwarded-For` gets its real address.
- A bad `TRUSTED_PROXIES` value stops the server at start.
- **A proxy that isn't named is never the local network.** When the address nginx saw is not the external proxy but passed on an address of its own, or the named proxy passed on none, `req.ip` is that proxy's address for everyone (`unknownProxy`). Such a request is on no list and in no country (`networkIp` in `utils/ip.js`): the whitelists refuse it when one is set, 2FA is required, and address locks on screens and AI keys refuse it. The log says so, once an hour. So a wrong `TRUSTED_PROXIES` shuts people out instead of letting everyone in; the own address shown under «IP og land» tells whether it is right.

## IP and country whitelists

System-level lists that apply to **every** request to `/api` and `/uploads`: login, API, portal, signage, public wishlists and files.

- **Where it runs:** the `accessControl` middleware (`middleware/access-control.js`), mounted after the rate limits. `GET /api/health` and `GET /api` are registered before it, so monitoring still works.
- **Blocked requests** answer 403 with `reason: ip_blocked` or `geo_lookup_failed`, and are logged as `access.blocked`.
- **IP whitelist** (`system_settings.login_ip_whitelist`, CIDR list). If set, only those addresses reach the app.
- **Country whitelist** (`login_country_whitelist`, ISO codes). It is used only when the IP whitelist is empty. Countries come from the local database ([Country lookups](#country-lookups)).
  - **Local addresses always pass:** exactly 10/8, 172.16/12, 192.168/16, 127/8, `::1`, `fc00::/7` and `fe80::/10`, also IPv4-mapped (`isLocalIp`).
  - **A missing or unparseable address** is refused.
  - **Fail closed.** If the country is unknown (no database yet, or an address it lacks), the request is denied (`geo_lookup_failed`).
- **Order:**
  1. The IP whitelist (a match means allowed).
  2. The country whitelist.
  3. Trusted networks, which only skip 2FA.
- **Changing them:** Innstillinger → Systemadministrasjon → «IP og land» (`PUT /api/system/ip-security`).
  - The server checks the new lists against the request's own address with the same rule as every request (`decideAccess`). It refuses (409, with the field) a list that would shut that address out, and a country list while it has no country database (400).
  - The page shows the database's date, the country of your own address, and the DB-IP credit.
  - Logged as `system.access.update`.
- **Lockout recovery.** Local addresses always pass the country check. For the IP whitelist, clear `login_ip_whitelist` in `system_settings` from the server.

## Country lookups

One helper gives the country of an address: `countryOf(ip)` in `platform/geoip.ts` (`placeOf` and `countryCodeOf` for lists). The whitelist, the audit log, login history, the sessions lists, `export_log` and the security alerts all use it.

- **Local, so no address is sent out.** The database is DB-IP's free «IP to Country Lite» (MaxMind DB format, read with `mmdb-lib`), licensed CC BY 4.0. The licence asks for a link to db-ip.com where countries are shown: `GeoCredit` sits under «IP og land», Logg, Sikkerhet → Innlogginger and the household's devices.
- **Answers:** an ISO code; `LOCAL` for the local network (never looked up); `null` when unknown.
- **The file:** `uploads/.geoip/dbip-country-lite.mmdb` (or `GEOIP_FILE`). `/uploads` never serves it: `uploads-access.js` refuses any folder but its own.
- **How it gets there, and why at runtime.** The `geoip.update` job (`jobs.ts`) runs at start and then daily. When the file is missing, or older than this month, it fetches `https://download.db-ip.com/free/dbip-country-lite-<YYYY-MM>.mmdb.gz` (last month's when there is no file and this month's is not out). It checks the file (a country database, 8.8.8.8 in the US), writes it next to the old one and renames it, so a failed download leaves the old one in use.
  - Not at image build: the image is built on every push, but nothing makes it rebuild monthly, and dev runs an old image with hot reload. At runtime the file stays fresh on its own, and lives in the uploads volume, so a new image doesn't fetch it again.
  - The only outbound call is the download itself, with no address in it.
- **Without the file** every address outside the local network is unknown. The whitelist then fails closed, saving a country list is refused, and Logg says countries are missing. A brand-new server has the file within a minute of starting.
- **Watched:** the `geoip` check tells Pulse when a country list is set and there is no database, or when the database is over two months old.

## Trusted networks (per household)

- **Where:** `tenants.trusted_ip_ranges`, edited by the household's admins (`PUT /api/auth/tenant/security`).
- **What they do:** users on a trusted network skip the 2FA requirement and get 365-day sessions ([security-auth.md](security-auth.md#jwt)). They block nothing and bypass no whitelist.
- **Allowed entries:** an IPv4 address, an IPv4 CIDR or a single IPv6 address. An IPv6 range is refused, because `utils/ip.js` can't match it.

## Rate limits

All in `backend/src/app.js`. A refusal is logged as `[rate-limit] <limiter>: refused …`, and `GET /api/health/limits` answers 503 while anyone was refused in the last two minutes. Pulse watches it.

- **The whole API:** 5000 requests / 15 min **per login** (the verified access token, otherwise the IP), `/api/auth` included. It is per login so one looping client can't lock the whole household out.
- **Login routes:** 20 / 15 min per IP. That covers login, register, 2FA, forgot and reset password, invite, the invitation routes, `/2fa/disable`, `/change-password` and `PUT /profile`.
- **Passwords per account:** after 10 wrong passwords for one account, `/login` answers 429 for it for 15 minutes, from any IP, even with the right password (`utils/login-guard.js`). Passkeys still work. Audited as `login.fail` with `reason: 'locked'`.
  - Counted by the account's id, since MySQL finds one account by several spellings («kåri@», «kari@»). An address without an account counts the same way, by its letters without accents, so the 429 doesn't tell whether an account exists.
  - A try is counted before the password is checked, so tries at the same time all count.
  - The family portal's `/auth/login` has the same lock per guest.
- **TOTP codes** also have a per-account lockout ([security-auth.md](security-auth.md#two-factor-authentication)).
- **E-mail codes** have limits per account too ([security-auth.md](security-auth.md#e-mail-login-code)).
- **An IPv6 address counts as its /64** (`addressKey` in `http/client-ip.ts`), since one customer has all of it.
- **Export:** 10 / hour.
- **Portal API:** 200 / 15 min; portal login 20 / 15 min.
- **Signage:** feed 60 / min and media 600 / min per IP, instead of the API limit.
- **Public wishlists:** 120 / min per IP.

## HTTP headers on the pages

nginx sends these with the app's pages (`nginx.v2.conf`, and `nginx.v2-dev.conf` in dev). The API's answers and `/uploads` get helmet's headers from Express.

- **No framing:** `X-Frame-Options: DENY` and `frame-ancestors 'none'`.
  - **The exception is the info screen,** which is meant for frames: only `^/signage/[A-Za-z0-9_-]+/?$` gets no `X-Frame-Options` and `frame-ancestors * http: https:`. Any other path under `/signage/` is a 404 from nginx.
  - **Second wall:** in a frame, the app (`web/src/routes/+layout.svelte`) shows nothing and asks for no login, except on the info screen.
- **Other headers:**
  - `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains` on the pages, the same value helmet sends on `/api`, so each answer has it once.
  - In the header's CSP: `base-uri 'self'; object-src 'none'; form-action 'self'`.
  - `server_tokens off` and `absolute_redirect off`.

### Content-Security-Policy for scripts

**How it is built.** The app is one page, `200.html`, with two inline scripts: the theme script in `app.html` and SvelteKit's start script.
- SvelteKit's `csp` setting (`mode: 'hash'`, `web/vite.config.ts`) writes a `<meta http-equiv="content-security-policy">` into `200.html` with the start script's hash. `vite.config.ts` adds the theme script's hash.
- `%sveltekit.head%` comes first in `app.html`, so the meta tag covers the theme script.
- The browser enforces both the meta tag and nginx's header. `frame-ancestors` can only be in the header.

| Directive | Sources | Why |
| --- | --- | --- |
| `default-src` | `'self'` | |
| `script-src` | `'self'` + the two hashes | no `'unsafe-inline'`, no `'unsafe-eval'` |
| `style-src` | `'self' 'unsafe-inline'` | Svelte's `style=""` in markup |
| `img-src` | `'self' https: data: blob:` | link-card and shop pictures loaded from their sites, map tiles, the 2FA QR code and Leaflet icons, previews before upload |
| `media-src`, `font-src`, `connect-src`, `worker-src`, `manifest-src` | `'self'` | videos, Inter, API and `/api/events`, `/sw.js`, `manifest.json` |
| `frame-src` | `'none'` | PDFs open in their own tab |
| `object-src`, `base-uri`, `form-action` | `'none'`, `'self'`, `'self'` | |

- **zod** runs with `z.config({ jitless: true })` in the browser (`shared/contracts/src/common.ts`), since its `Function('')` probe would break the policy.
- **Only the build has the policy.** The Vite dev server injects its own scripts.
- **Tests:** every e2e test fails on a `securitypolicyviolation` (`web/e2e/fixtures.ts`). That only bites in `scripts/isolated-test.sh <name> e2e-built --ignore-snapshots`, which builds the app and serves it with the prod nginx configs. `web/e2e/frames.spec.ts` checks the headers and framing there.
  - Run `e2e-built` after changing the policy, `app.html`, or anything that loads from a new place.

## Uploads

- **Login.** `/uploads/` requires a login: the media cookie `way_media` in the app ([security-auth.md](security-auth.md#session-cookie)), the `Authorization` header for scripts and tokens, or a portal token. `?token=` is not read.
- **Every folder is checked** (`middleware/uploads-access.js`). A file is `<kind>/<uuid>/<file>`, and the thing it belongs to must be in the caller's household:

  | Folder | Rule |
  | --- | --- |
  | `contacts/` | The contact is in the household |
  | `posts/` | The post is visible to the caller; for a portal guest also nothing sensitive (`guestSafePosts`) |
  | `products/` | The gift product is in the household |
  | `books/` | The book's owner only; never portal guests |
  | `gifts/` | The gift is visible to the caller through `visibleOrders`, so a surprise's photo isn't served to its recipient; never portal guests |
  | `companies/` | The group is in the household |

  Any other folder, a loose file, or a path with `.` or `..` answers 403.
- **Portal guests** get only files belonging to their contacts. The exception is thumbnail avatars (`photo_*_thumb.*`), which every guest in the household may get, for comment avatars.
- **Never a page on the app's origin** (`utils/upload-types.js`). Videos and documents are stored under the extension of their allowed type, never the client's file name. Files are served with `nosniff`, by their extension on disk:
  - Pictures, videos, PDF and plain text are shown inline.
  - Word, Excel and CSV are downloads.
  - Anything else is a download as `application/octet-stream`.

## Fetching remote pages and pictures (SSRF)

The link preview (`GET /api/posts/link-preview`), the shop page reader (`GET /api/gifts/products/scrape`) and remote pictures (`GET /api/media/remote-image`) fetch external URLs, and Web Push posts to the address the browser gave. All of them go through `platform/remote-image.ts` (`fetchPublicPage`, `fetchRemoteImage`, `postPublic`).

- **What may be fetched:**
  - Only http(s) on ports 80 and 443, with no user:password.
  - No single-label host names, and no `.local`, `.internal` or `.localhost`.
- **Public addresses only, checked on every connection.** The DNS answer itself is checked (`publicLookup`).
  - Refused IPv4: private, loopback, link-local, CGNAT, documentation, benchmark, multicast and reserved ranges.
  - Refused IPv6: IPv4-mapped (checked as IPv4), NAT64, 6to4, ULA, link-local and multicast.
- **Redirects** are followed by hand (at most 4), each checked again.
- **Limits:** a page up to 1 MB, a picture up to 10 MB; 10 s in all.
- **Pictures** must be jpeg, png, gif, webp or avif, judged by their content. They are answered with `nosniff` and a closed CSP.
- **Web Push** (`postPublic`): https only, no redirects, and only the status is read. A refused address is a 400 when the device subscribes, and is checked again on every send.
- **Failures:** a refused address answers 400. Other failures give an empty result, and Cloudflare or captcha pages are discarded.
- **Tests** (`backend/test/api/scrape-ssrf.test.ts`, `push-address.test.ts`) replace DNS and the HTTP client.

## Links from users

Addresses typed by users or taken from scraped pages are only opened when they are http(s). A `javascript:` link would otherwise run in the app for everyone who clicks it.

- **On write.** Link cards (`url`, `image_url`) and shop links must be http(s), or the answer is 400. A shop address without a scheme gets `https://` (`isWebUrl` in `shared/contracts/src/common.ts`).
- **On read.** `safeLinkPreview` (`shared/contracts/src/posts.ts`) drops a card whose link isn't http(s), and the picture when that isn't.
- **In the app,** every href or image from user data goes through `safeHref()` (`web/src/lib/safe-href.ts`).
  - Only http(s), plus `mailto:`, `tel:` and `sms:` where the field is meant for one.
  - Control characters anywhere mean no link.
- **CSV** cells starting with `= + - @`, a tab or a line break get a `'` in front (`csvCell` in `web/src/lib/ui/data-table.ts`).
