# Security: sign-in, sessions and accounts

Part of [security.md](security.md). The routes are in `routes/auth.js`; the services are in `domain/auth/` (`sessions.ts`, `members.ts`, `invitations.ts`, `password-reset.ts`, `registration.ts`, `household.ts`, `system.ts`, `system-settings.ts`).

## Login

```
POST /api/auth/login (email + password)
  → IP security check (isLoginAllowed)
  → bcrypt verify
  → 2FA on + not a trusted IP → challengeToken (TOTP step)
  → no 2FA + not a trusted IP (also when no trusted network is set):
      → e-mail + SMTP available → send a one-time e-mail code, challengeToken (e-mail step)
      → otherwise → requires_2fa_setup (login cannot complete)
  → else → session: access JWT in the body, refresh token in an httpOnly cookie
```

- **Unknown or deactivated e-mail.** It is compared against a dummy bcrypt hash of the same cost, so the answer takes as long as a wrong password.
- **Every way in** (password, 2FA, passkey) enforces `must_change_password`.

## JWT

```json
{ "userId": 1, "tenantId": 1, "homeTenantId": 1, "isSystemAdmin": false, "sid": "session-uuid", "iat": 0, "exp": 0 }
```

- **Access token:** lasts 15 minutes. The app keeps it in memory only, never in localStorage or sessionStorage.
- **Refresh token:** 30 days (365 days on a trusted IP). It is stored as a SHA-256 hash in `sessions`, and given to the browser only as the cookie below.
- **Leaving the trusted network.** A session created on a trusted IP keeps working when the device leaves the network. On the first refresh from an untrusted IP it is downgraded: `is_trusted_ip = false`, and `expires_at` is capped at now + 30 days. This is logged as `session.left_trusted_network`.
  - Why: 2FA protects the login. A session proven by password plus presence on the home network is no weaker than one proven by password plus TOTP.

## Session cookie

The refresh token is the cookie `way_refresh` (`http/refresh-cookie.ts`), never in a JSON body.

- **Attributes:** `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, and `Max-Age` = what is left of the session.
  - `Secure` is always set in production.
  - Elsewhere it is decided by the request's `Origin`, since node sees plain http behind the TLS proxy and the container's nginx. Without an `Origin`, `req.secure` decides. Plain-http dev on an IP address gets no `Secure`.
- **Set** by every way in: `/login`, `/2fa/verify`, `/2fa/email/verify`, `/passkey/login`, `/invitation/accept` and `/register`. The body has the access token and who signed in (contract `SignedIn`).
- **`POST /refresh`** reads the cookie and answers `{ token }`. The refresh token is swapped on every refresh (`domain/auth/sessions.ts`).
  - **Two tabs at once:** within a minute of a swap, the previous token gets an access token but no new cookie.
  - **A lost answer:** for ten minutes after the swap, while the new token is unused, the previous token gets a new cookie again.
  - **Reuse detection:** any other swapped-out token that comes back is a copy. It ends the whole session, for thief and owner alike, and logs `session.refresh_reuse`. Swapped-out tokens are kept as hashes in `retired_refresh_tokens`.
  - Each refresh notes the session's IP, browser and `device_label`. An unknown token clears the cookie (401).
- **`POST /logout`** ends the cookie's session (or the access token's), and always clears the cookie.
- **Revoking** sets `is_active = false`. That happens for another device, all others, a new password, a password reset, an admin ending a session, or an admin turning a login off. The cookie can no longer refresh, and the access token stops at once, because `authenticate` checks the session.
- **CSRF.** `/refresh` and `/logout` are POST, and need the header `X-Requested-With`.
  - They refuse an `Origin` that is neither in `CORS_ORIGIN` nor the request's own site. Scheme, host and port are compared, and the scheme is https in production.
  - The ways in refuse such an `Origin` too.
  - In dev (`CORS_ORIGIN` unset) the `Origin` is not checked.
- **Household.** `/switch-tenant` is stored on the session (`sessions.active_tenant_id`). A refresh gives a token for it while the user is still a member there, otherwise for their own household.
- **The app** (`web/src/lib/api/auth.ts`) asks `/refresh` on every page load and on a 401, one request at a time.
  - Tabs take turns through the Web Locks API.
  - Sign-in, sign-out and switching household reach the other tabs over a `BroadcastChannel`.
  - The public pages `/w/` and `/signage/` don't ask.
- **The media cookie `way_media`** opens files under `/uploads` (`<img>`, `<video>` and links can't send a header).
  - It is set next to every access token, and cleared with the refresh cookie: `HttpOnly`, `SameSite=Strict`, `Path=/uploads`, 12 hours.
  - It holds a JWT with `purpose: 'media'`, which `authenticate` refuses, so it opens files and nothing else.
  - `authenticateMedia` checks on every file that the session is live, and uses the session's active household.
  - `?token=` in a file address is never read.
- **Not cookies:** API tokens (`way_…`), `/w/` links and signage tokens (the token is in the path). The family portal has cookies of its own (`way_portal`, `way_portal_media`): [security-public.md](security-public.md#family-portal).

## Sessions

- At most 10 sessions per user.
- They are listed in Innstillinger → Sikkerhet (device, IP, country, last activity), and can be ended one by one or all at once.
- Changing the password ends all other sessions. Expired sessions are cleaned up hourly.
- An admin can end a member's session (`DELETE /api/auth/tenant-sessions/:uuid`), but only sessions of members of the active household.
- **«Logg ut alle»** (`domain/auth/sessions.ts`), confirmed in a dialog, with the count in a toast, audited as `session.revoke_all`:
  - A household admin, under Husstand → Sikkerhet i husstanden (`DELETE /api/auth/tenant-sessions`): every session of everyone in the household (members, and those whose home it is), and every session of the household's portal guests. A member of several households is signed out of all of them, since a session is the person's, not the household's.
  - A system admin, under Systemadministrasjon → Innlogging (`DELETE /api/system/sessions`): every session and every portal guest session in the installation.
  - The caller's own current session stays. Ended sessions stop at once (`authenticate` checks the session), and each user signed out gets `account.changed`.

## Login history

Innstillinger → Sikkerhet → Innlogginger shows the user's own sign-ins and failed attempts from the last 90 days, at most 30 (`GET /api/auth/login-history`, `loginHistory` in `domain/auth/audit-log.ts`, contract `LoginHistory`): time, method or reason, IP, country (or local network) and browser.

- **Read from `audit_log`:** `login.success` and `login.fail` rows with the user's own `user_id`, nothing else.
- **A failure counts as theirs** when the typed address has an account: a wrong password, a wrong code, a failed passkey, and the address lock after ten wrong passwords (`reason: 'locked'`). An attempt for an address without an account has no user and shows nowhere but the system log.

## Two-factor authentication

- **Setup:** TOTP with a QR code, plus 8 backup codes (SHA-256 hashed, single use: the row is locked while one is taken off).
- **When it is required:** for every login from outside the trusted networks. With none set, that is everywhere. Users without TOTP get an e-mail code instead (below).
  - Without TOTP, a passkey, SMTP or a trusted network, a password alone can't sign in (`requires_2fa_setup`). A new installation therefore needs `TRUSTED_IP_RANGES` or SMTP before the first session ends.
- **Turning it off** needs the password, and `POST /api/auth/2fa/disable` is behind the login rate limit.
- **Lockout.** After 5 wrong codes (backup codes included), `/2fa/verify` answers 429 for that account for 15 minutes. A right code clears the count (`utils/totp-guard.js`).
- **A code works once:** the time step of the last accepted code is remembered.
- Both counters are in memory in the one API process, so a restart forgets them.

### E-mail login code

The fallback second factor for users without TOTP, logging in from outside the trusted network (`utils/email-login-code.js`, `POST /api/auth/2fa/email/verify` and `/resend`, behind the login rate limit).

- **When it is offered:** only when the user has an e-mail address and SMTP is set up.
- **The code:** 6 digits from `crypto.randomInt`, valid for 10 minutes. It is stored as `sha256(challengeId:code)`, so it works only with its own challenge.
- **Limits:**
  - 5 wrong guesses per code, then the password is needed again.
  - 3 sends per login, with 30 s between sends.
  - Per account, whatever login they belong to: 10 guesses in 15 minutes and 10 codes sent in an hour, then 429. In memory (`utils/attempt-guard.js`).
  - A guess is counted before it is compared, and the code is used up by the one that is let in.
- **Audit:** `login.success` with `method: 'password+email_code'`, or `login.fail` with `reason: 'bad_email_code'`.
- **Accepted as weaker than TOTP:** mailbox plus password gets in. After login the user is offered a passkey.

## Passkeys (WebAuthn)

- **Basics.** Login without a password, and no 2FA step after it. Requires HTTPS.
- **Registering.** Add one in Innstillinger → Sikkerhet, or from the offer after a password login. Adding and removing are audited (`passkey.register`, `passkey.remove`, with the name).
- **Challenges** are kept in memory for five minutes (`http/challenge-store.ts`), at most 10 000. `/passkey/login-options` needs no login and is under the general API limit. It answers the same for everyone and reads no e-mail address, so it doesn't tell who has an account; the browser offers the passkeys it has.
- **The offer after login** (`web/src/lib/domain/SignIn.svelte`, `passkey-offer.ts`, `lib/api/passkey.ts`): «Logg inn raskere på denne enheten?» with «Lag passnøkkel» and «Ikke nå».
  - **When it shows:** only when the device has a built-in unlock (`isUserVerifyingPlatformAuthenticatorAvailable()`), no passkey is known in this browser, and no «Ikke nå» is waiting.
  - **«Ikke nå»** waits 30 days. It is stored in localStorage per user (`passkey.<uuid>.offer`, and the credential in `passkey.<uuid>.credential`); nothing is stored on the server.
  - **Speed:** the registration options are fetched when the step is shown, because Safari drops the dialog if a slow fetch comes between the tap and `navigator.credentials.create`.
  - **«Already registered»** is reported as «this device already has a passkey», not as an error.
  - **A browser that has used a passkey** gets the passkey button as the main login action.
- **Names.** Passkeys are named after browser and device («Chrome på Windows»).
  - A phone's passkey doesn't sign in on a PC by itself (except through the browser's QR code), so each device gets its own offer.
  - The password always stays.

## Forgotten password

Only when a system admin has turned `password_reset_enabled` on (`domain/auth/password-reset.ts`).

- **The request.** `POST /api/auth/forgot-password` answers the same whether the address has an account or not.
- **The link** goes to `/reset-password#<token>` and lasts an hour.
  - The token is 32 random bytes, stored as a SHA-256 hash, and sent after `#`, so it never reaches a server log.
  - It is posted back in the body of `POST /api/auth/reset-password`.
- **Using it** sets the password, clears the token and `must_change_password`, and ends every session of the account.
- **Audit:** `password.reset.request` (with whether the address has an account) and `password.reset.apply`.
- **Accepted:** for a known address the request writes the token before answering, a few milliseconds slower than for an unknown one.

## New e-mail address

The address is the way in and where reset links go, so changing it is guarded (`domain/auth/account.ts`, `members.ts`, `email-change.ts`).

- **Your own** (`PUT /api/auth/profile`) needs the current password (400 with the field), and is behind the login rate limit. A name, or the same address again, doesn't.
- **What was sent to the old address stops:** a waiting reset link and e-mail code are cleared.
- **The old address is told** by e-mail, with the new one masked, also when an admin changes a member's.

## Who can sign in

- **Only the household's members.** An invitation from an admin is the only way in. Shared public pages (`/w/`, `/signage/`) work without login.
- **The sign-in screen** (`SignIn.svelte`) shows on every page without a session, and at `/login`. It never offers registration. `backend/test/api/signin.test.ts` pins the login answers to the contracts (`SignedIn`, `LoginStep`).
- **Open registration is off by default.** `domain/auth/registration.ts` reads `registration_enabled`, and a missing value means off.
  - The very first user of a fresh install may always register.
  - API tests turn registration on for the test database (`createFamily`).

## Member invitation

Admins add members in Innstillinger → Husstand og medlemmer (`POST /api/auth/invite`, `domain/auth/members.ts`). A member without login (a child) is only a name and a person.

**By link** (what the app sends, `domain/auth/invitations.ts`):

- **Before acceptance** the member is an inactive `users` row without a usable password. `invitations` holds the SHA-256 hash of a 32-byte token, never the token itself.
- **Lifetime:** 7 days (default), 30 days, or until used (`expires_at` null).
- **The link** is `<app>/invite#<token>`. The token sits after `#`, and the page sends it in a POST body. The admin sees the link once, to share another way.
- **Looking up and accepting.** `POST /api/auth/invitation` tells what a link is for. `POST /api/auth/invitation/accept` sets the chosen password, activates the member, marks the invitation used and signs them in.
  - The row is locked, so a link can't be used twice.
  - Expired, withdrawn or used links answer 409; unknown ones answer 404. Both routes are behind the login rate limit.
- **New link or withdraw:** `POST` or `DELETE /api/auth/members/:uuid/invitation`. Logged as `member.invite_resend`, `member.invite_revoke` and `member.invite_accept`.

**With a password** (API only):

- The password is generated if not given, sent once in a welcome e-mail (escaped HTML), and `must_change_password` is set.
- It never expires; deactivating the member withdraws it.

**Checks on members** (`PUT /api/auth/members/:uuid`):

- Only the household's admins.
- Nobody deactivates themselves. E-mail is validated and unique, and names can't be emptied.
- A new password signs the member out everywhere and tells them by e-mail. Turning their login off ends all their sessions.
- Turning their 2FA off needs the admin's own password. So do the admin's own new e-mail and password here, as on their own page.
- A new e-mail follows the rules in [New e-mail address](#new-e-mail-address).
- The linked person must be visible to the admin and not linked to another member (404, 409).

**No taking over an account that opens more** (`mayTakeOver` in `domain/auth/members.ts`).

- A member's sign-in opens every household they are in. An admin may change it (password, e-mail, 2FA, login on or off) only when that gives the admin nothing they don't already have:
  - For a system admin, only if the admin is a system admin.
  - For an admin of another household, only if the admin is admin there too.
- Otherwise the answer is 403. Name, role here and linked person can still be changed.

## Several households

- **Membership.** A user can be a member of several households (`tenant_members`). Switching requires membership, with no exceptions, not even for system admins.
- **Checked on every request.** `authenticate` checks membership for a non-home household, so a revoked membership blocks access at once (403).
- **`homeTenantId`** in the JWT is the user's own household. `linked_contact_id` is per household in `tenant_members`.
- **The role is per household.** At home it is `users.role`; elsewhere `tenant_members.role`. The middleware puts the active household's role on `req.user.role`, and `roleIn` / `requireAdmin` in `domain/auth/household.ts` check the same.
  - An admin-only route that reads a body or query checks the role before it reads it, so anyone else gets 403, never a 400 that tells what the route takes. The service checks it again. `ADMIN_INPUT` in `route-sweep.test.ts` holds these routes.
  - An admin may change the role and linked person of a member whose home is elsewhere, but not their name, e-mail, password or sign-in (403).
- **The last admin** is counted per household, with the rows locked in the transaction.

## System administration

Only for users with `users.is_system_admin`, and never through an API token.

- **Where:** Innstillinger → Systemadministrasjon (`/settings/system`), `/api/system`, `GET /api/auth/tenants`, and `domain/auth/system.ts` and `system-settings.ts`.
- **Checked on every call.** The services read the flag from the database (`requireSystemAdmin`). Being system admin gives nothing inside a household.
- **Households:**
  - List, create (with a first admin), and a new password for one account (signed out everywhere and told by e-mail, without the password).
  - Delete with the system admin's own password. The admin's home household and the current one can't be deleted. Its rows in `audit_log` stay, with the account's e-mail and the household's name written into `details` first ([security.md](security.md#audit-log)).
  - Audited as `system.tenant.create`, `system.password.reset` and `system.tenant.delete`.
- **Settings:** open registration (API only), «Glemt passordet?» and the family portal (`system.settings.update`).
- **E-mail (SMTP).** The password is never sent back (a mask). Sending the mask, or nothing, keeps it, and `host: ''` clears SMTP (`system.smtp.update`). A new host needs the password again (400 with the field), so the saved one is never sent to an address someone just typed; the same goes for Pulse's key when its address changes.
- **Who may reach the app:** see [security-network.md](security-network.md#ip-and-country-whitelists).

## API tokens (AI agents)

Temporary access for an AI agent. How an agent uses it is in [ai-agent.md](ai-agent.md).

- **Creation:** admin only, from a normal session, under Innstillinger → AI-tilgang. The token is `way_` + 32 random bytes. Only its SHA-256 hash is stored, and the plaintext is shown once.
- **Lifetime:** 1 h, 4 h, 24 h or 7 days, revocable. A token is bound to its user and household, and stops if the user is deactivated or leaves.
- **Address lock (optional):** on creation the admin may list addresses (`api_tokens.allowed_ips`): IPv4 addresses, IPv4 ranges (CIDR) and single IPv6 addresses, comma-separated, checked with `checkTrustedRanges` and matched with `ipInRanges` (`utils/ip.js`), the same code as trusted networks. A call from any other `req.ip` gets 403 and is logged as `api_token.denied`. Empty: any address. The form shows the admin's own address (`client_ip` in `GET /api/api-tokens`) as a hint.
- **Deny by default** (`utils/api-token-policy.js`), checked in `authenticate` before any route:
  - **Areas:** only `/api/contacts`, `/companies`, `/addresses`, `/relationships`, `/life-events`, `/labels` and `/gifts`.
  - **Methods:** `read` allows GET; `write` allows GET, POST, PUT and PATCH. DELETE is never allowed.
  - **Blocked even with `write`:**
    - Contact tools (bin, merge, duplicates), group tools (same-name groups, merge), address merge.
    - Label batch-remove, group import from a label.
    - Logo, photo and product-image uploads.
    - Wishlist share links, merging gift products, and setting relationship suggestions aside.
  - **Path normalisation:** the path is decoded, lower-cased and collapsed, and `.` / `..` are refused, before the check.
- **A token acts with its user's role.** `req.showSensitive` and `isSystemAdmin` are always false.
- **Audit:** every request is logged (`api_token.read`, `api_token.write`, `api_token.denied`), and the user sees the log per token.
- **Residual risk:** a leaked `write` token can add or overwrite data in the allowed areas until it expires. Keep lifetimes short.

## Security alerts

When something happens that an attacker would do (checklist S-08) or that looks wrong (S-12), the admins are told in the app (a `security` notification under the bell, with push) and by e-mail, and Pulse gets a check that fires. Code: `domain/notifications/security-alerts.ts` (who, words, thresholds, throttle, Pulse) and `events/subscribers/security-alerts.ts` (what triggers them).

| Kind | When | Who is told |
| --- | --- | --- |
| `api_token` | A new AI key (`api_token.create`) | The household's admins |
| `new_admin` | A member becomes admin (`member.update` with `role: admin`) | The household's admins |
| `invite` | A member is invited (`member.invite`) | The household's admins |
| `permissions` | The role matrix changed (`household.permission`, `_reset`) | The household's admins |
| `access_lists` | The IP or country whitelist changed (`system.access.update`) | The system admins |
| `new_country` | A sign-in (`login.success`) from a country the account has not signed in from before. Not for the local network, an unknown country or an account's first sign-in; earlier sign-ins on the local network count as the home countries (the country whitelist, else Norway) | The household's admins and the account |
| `large_export` | An export file downloaded (`export.download`); every export holds the whole household | The household's admins |
| `many_reads` | An account, an AI key or a portal guest made over 1,000 successful reads (GET) in an hour, counted in the access log (`readersSince`, [security.md](security.md#access-log)) by the `security.reads` job every 10 minutes. A key's calls count for the key, not again for its owner | The household's admins, and the account (for a key, its owner) |
| `failed_logins` | 10 failed sign-ins against one account in an hour (`login.fail`, or `portal.login_fail` for a portal guest; the same 10 lock the password, `utils/login-guard.js`) | The household's admins and the account; with no account, the system admins |
| `failed_logins_ip` | 20 failed sign-ins from one IP address in an hour | The system admins |
| `login_limited` | The sign-in rate limit starts refusing an address (`http/rate-watch.ts` `onRefusalStart`) | The system admins |

- **The thresholds** are `LIMITS` in `security-alerts.ts`, in one place. The failed sign-ins are counted in memory, like the login lock, so a restart starts them over.
- **At most once an hour per kind and target** (the account, the address, the key): `security_alerts` holds when each was last sent, so a restart sends nothing twice.
- **The one who did it is not told,** unless they are the household's only admin: then a stolen admin account still reaches its owner's e-mail.
- **Never in an alert:** a password, a token, or a link with a secret. The words are names, a key's name, a country, an address and a count. The e-mail has no link; it says where in the app to look (Husstand → Sikkerhet, Systemadministrasjon → Logg, or the account's own Sikkerhet page, which the in-app notification opens). Each person gets it in their own language.
- **Pulse** gets one check per kind (`security.<kind>`, warning) that fires while an alert of that kind was sent in the last hour, with how many and no names or addresses. It is sent with the other checks every five minutes ([architecture.md](architecture.md#pulse-monitoring)).
- **No alert for a new system admin:** no route makes one; the only system admin is the first account registered.
