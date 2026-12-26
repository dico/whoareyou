# Security

The index. Read only the file for what you touch. For reporting a vulnerability, see [SECURITY.md](../SECURITY.md) in the root.

| File | Sections |
| --- | --- |
| [security-auth.md](security-auth.md) | Login, JWT, Session cookie (`way_refresh`, `way_media`), Sessions (incl. «Logg ut alle»), Login history, Two-factor, E-mail login code, Passkeys, Forgotten password, Who can sign in, Member invitation, Several households, System administration, API tokens, Security alerts |
| [security-access.md](security-access.md) | Tenant isolation, Visibility, Visibility circles, Sensitive content mode, Roles and permissions (incl. changing a post), The bin, Gifts are secret from their recipients |
| [security-network.md](security-network.md) | Client IP, IP and country whitelists, Country lookups (local DB-IP file), Trusted networks, Rate limits, HTTP headers and CSP, Uploads, Fetching remote pages (SSRF), Links from users (and CSV) |
| [security-public.md](security-public.md) | Wishlist share links, Signage, Family portal, Web Push |
| [security-model.md](security-model.md) | Users and trust boundaries, Public by design, Accepted risks (the owner's decisions) |

## Principles

1. **The server decides.** Visibility, permissions and gift secrecy are enforced in queries and services. Hidden data is missing from the answer, not just hidden in the UI.
2. **Deny by default** for API tokens, upload folders, public paths and the info screen's media.
3. **One helper per rule** ([conventions.md](conventions.md#one-place-per-thing)). A new read path uses the existing helper.
4. **Secrets are stored as hashes** (refresh tokens, invitation, reset, share and signage tokens, API tokens). Tokens in links sit after `#`, or in the path for frame-embedded pages, never in a query string.
5. **Households are watertight.** A role in one household, or system admin, gives nothing in another.

## Audit log

Security events go to `audit_log` through `utils/audit.js`.

- **Fire and forget.** The call is never awaited, so a failing audit write never breaks the user's action. Errors go to stderr.
- **Database errors in the log** have the code, MySQL's message without the values, and where in the code, never the query (`platform/db-errors.ts`, hooked in `db.js`).
- **Use the vocabulary.** Call `logAuditFromReq(req, { action, … })` where the event completes, and extend the names in `utils/audit.js` instead of inventing strings.
- **Rows** have `tenant_id`, `user_id`, `portal_guest_id`, `action`, `entity_type`, `entity_id`, `details` (JSON), `ip_address` and `user_agent`. Events before login have null `tenant_id` and `user_id`.
- **The history outlives what it is about.** Deleting a household or an account sets `tenant_id` and `user_id` to NULL (migration 132, no `ON DELETE CASCADE`); `deleteHousehold` first writes the account's e-mail and the household's name into `details` (`keepWhoInAudit`), so the row still says who. The app never deletes rows, and that note is the only change it makes to one.
- **Who reads it:** system admins under Systemadministrasjon → Logg (`GET /api/system/audit`); each user their own sign-ins ([security-auth.md](security-auth.md#login-history)); a user their AI token's calls.
- **Never in `details`:** passwords, tokens, share or portal link URLs.

| Action | When |
|--------|------|
| `login.success` | Signed in; `details.method` is `password`, `password+totp`, `password+backup_code`, `password+email_code` or `passkey` |
| `login.fail` | Wrong e-mail or password; the address locked after ten wrong passwords (`locked`); a wrong, reused or locked app code (`bad_totp`, `bad_totp_locked`, `totp_reused`, `totp_locked`); a wrong e-mail code; a failed passkey. With the account's `user_id` when the address has one |
| `logout` | A session signed out |
| `portal.login`, `portal.login_fail`, `portal.logout` | A family portal guest signed in (`details.method`: `password` or `link`), gave a wrong e-mail or password, or signed out |
| `session.revoke`, `session.revoke_all`, `session.refresh_reuse`, `session.left_trusted_network` | A session ended by a user or admin; «Logg ut alle» (`details.scope`: `household` or `system`, `count`, `guests`); a reused refresh token ended a session; a trusted session was downgraded |
| `access.blocked` | Refused by the IP or country whitelist |
| `password.change`, `password.reset.request`, `password.reset.apply` | Own password changed; «Glemt passordet?» asked for and used |
| `twofa.enable`, `twofa.disable` | Own 2FA on or off (an admin turning a member's off is `member.update`) |
| `passkey.register`, `passkey.remove` | Own passkey added or removed (`details.name`) |
| `tenant.switch` | Switched household |
| `member.invite`, `member.update`, `member.invite_resend`, `member.invite_revoke`, `member.invite_accept` | Members and invitations (never the new password) |
| `household.permission`, `household.permission_reset` | The role matrix changed |
| `household.security` | Trusted networks or the household's portal switch changed |
| `export.start`, `export.download`, `export.encryption` | A full export started; an export file downloaded (`details.type`: `data` or `full`, `encrypted`); the export password set or removed |
| `portal.guest.create`, `portal.guest.update`, `portal.guest.delete`, `portal.link.create`, `portal.link.revoke`, `portal.session.revoke` | An admin changed a portal guest (what changed, never the password), made or revoked a share link (never its url), or signed a guest out of a device |
| `signage.create`, `signage.update`, `signage.token`, `signage.delete`, `signage.places` | An info screen made, turned off or on, given a new link, deleted (never the token), or its address or country list changed |
| `signage.blocked` | An info screen's feed refused by its address or country list (`details.reason`; no user) |
| `system.access.update`, `system.settings.update`, `system.smtp.update`, `system.tenant.*`, `system.password.reset` | System administration |
| `api_token.create`, `api_token.revoke`, `api_token.read`, `api_token.write`, `api_token.denied` | AI tokens, and every API token request |
| `activity.write`, `request.denied` | Every write by a signed-in person (method, path shape, status), and every 403 |

**Not logged:** the content before and after a change (`activity.write` has the path, not the data), and who fetched an info screen's feed. See [todo.md](todo.md).

## Access log

What was read, and by whom (S-10): every call under `/api` with a login, an AI token or a portal guest gives one row in `access_log`. Written by `http/access-log.ts` (the middleware, mounted before the routers) and `platform/access-log.ts` (the table's owner).

- **A row** has the time, the household, who (`user_id`; with an AI token also `api_token_id`, and the token's user as `user_id`; `portal_guest_id` for the portal), the method, the route's pattern with the router's base (`/api/contacts/:uuid`, from Express's `req.route`; the address's shape when no route answered), the ids in the address (`params`), the status, the row count of a list (an array, a `total`, or an object's one array; otherwise empty), the IP, the country (looked up when the row is written, [security-network.md](security-network.md)) and the browser (shortened as in the sessions list).
- **Never** the body, and never the query string.
- **Never slows a request.** Rows wait in memory and are inserted in batches (200 rows, or 5 seconds after the first), fire and forget like the audit log. A failed insert loses that batch and says so on stderr; a restart loses at most the last few seconds.
- **Left out:** `/api/health*` and calls without a login (nothing to tie them to); `/api/events`, the realtime stream, which carries no data (the refetches it causes are logged); files under `/uploads` and the info screen's pictures, since a page loads dozens and the call that listed them (the post, the album) is logged already.
- **Kept 12 months.** The `access-log.cleanup` job (hourly, `jobs.ts`) deletes older rows, 5,000 at a time. No foreign keys: rows outlive the accounts, tokens and households they name, and keep their ids.
- **Volume:** one row per API call, a few thousand a day for a family (dev saw 300–2,700 calls a day), about 150 bytes a row with its indexes: some hundred MB a year at most. Not in the backup (`LEFT_OUT` in `domain/export/tables.ts`).
- **Who reads it:** a system admin for any account, AI token or guest (Systemadministrasjon → Logg → «Hva ble lest», `GET /api/system/access-log`), a household admin for their own household (Husstand → Sikkerhet → «Hva ble lest», `GET /api/auth/tenant/access-log`). Pick who and a period (days, both included); the app saves the rows as CSV. An account's rows include its AI tokens' calls, with the token named. At most 50,000 rows per download.
- **For the alerts:** `readsSince(reader, since)` and `readersSince(since, minObjects)` in `platform/access-log.ts` count successful reads (GET below 400) and the objects they returned (a list's rows, else one). The `many_reads` alert uses `readersSince` ([security-auth.md](security-auth.md#security-alerts)).

## Public by design and accepted risks

What is open on purpose, who decided it, and the risks the owner has accepted: [security-model.md](security-model.md). Read it before acting on a security finding.

Status against the shared homelab checklist (S-01, S-02 …), and what is missing: [security-checklist.md](security-checklist.md).

## Reviews

The reviews were rounds 1–12, and on 8 Dec 2026 two rounds with 24 findings, all fixed with tests. What they found is in git history: `git show 570a991:docs/security.md`. A new review describes the rules as they now are in the files above, not as a log.
