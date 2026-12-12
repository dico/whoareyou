# Security

The index. Read only the file for what you touch. For reporting a vulnerability, see [SECURITY.md](../SECURITY.md) in the root.

| File | Sections |
| --- | --- |
| [security-auth.md](security-auth.md) | Login, JWT, Session cookie (`way_refresh`, `way_media`), Sessions, Two-factor, E-mail login code, Passkeys, Forgotten password, Who can sign in, Member invitation, Several households, System administration, API tokens |
| [security-access.md](security-access.md) | Tenant isolation, Visibility, Visibility circles, Sensitive content mode, Roles and permissions (incl. changing a post), The bin, Gifts are secret from their recipients |
| [security-network.md](security-network.md) | Client IP, IP and country whitelists, Trusted networks, Rate limits, HTTP headers and CSP, Uploads, Fetching remote pages (SSRF), Links from users (and CSV) |
| [security-public.md](security-public.md) | Wishlist share links, Signage, Family portal, Web Push |

## Principles

1. **The server decides.** Visibility, permissions and gift secrecy are enforced in queries and services. Hidden data is missing from the answer, not just hidden in the UI.
2. **Deny by default** for API tokens, upload folders, public paths and the info screen's media.
3. **One helper per rule** ([conventions.md](conventions.md#one-place-per-thing)). A new read path uses the existing helper.
4. **Secrets are stored as hashes** (refresh tokens, invitation, reset, share and signage tokens, API tokens). Tokens in links sit after `#`, or in the path for frame-embedded pages, never in a query string.
5. **Households are watertight.** A role in one household, or system admin, gives nothing in another.

## Audit log

Security events go to `audit_log` through `utils/audit.js`.

- **Fire and forget.** The call is never awaited, so a failing audit write never breaks the user's action. Errors go to stderr.
- **Use the vocabulary.** Call `logAuditFromReq(req, { action, … })` where the event completes, and extend the names in `utils/audit.js` instead of inventing strings.
- **Rows** have `tenant_id`, `user_id`, `portal_guest_id`, `action`, `entity_type`, `entity_id`, `details` (JSON), `ip_address` and `user_agent`. Events before login have null `tenant_id` and `user_id`.

| Action | When |
|--------|------|
| `login.success` | Signed in; `details.method` is `password`, `password+totp`, `password+backup_code`, `password+email_code` or `passkey` |
| `login.fail` | Wrong e-mail or password; a wrong, reused or locked app code (`bad_totp`, `bad_totp_locked`, `totp_reused`, `totp_locked`); a wrong e-mail code; a failed passkey |
| `logout` | A session signed out |
| `session.revoke`, `session.refresh_reuse`, `session.left_trusted_network` | A session ended by a user or admin; a reused refresh token ended it; a trusted session was downgraded |
| `access.blocked` | Refused by the IP or country whitelist |
| `password.change`, `password.reset.request`, `password.reset.apply` | Own password changed; «Glemt passordet?» asked for and used |
| `twofa.enable`, `twofa.disable` | Own 2FA on or off |
| `tenant.switch` | Switched household |
| `member.invite`, `member.update`, `member.invite_resend`, `member.invite_revoke`, `member.invite_accept` | Members and invitations (never the new password) |
| `household.permission`, `household.permission_reset` | The role matrix changed |
| `system.access.update`, `system.settings.update`, `system.smtp.update`, `system.tenant.*`, `system.password.reset` | System administration |
| `api_token.read`, `api_token.write`, `api_token.denied` | Every API token request |

**Not logged yet:** passkey register and remove, trusted-network changes, export, portal guest actions, signage access. See [todo.md](todo.md#technical).

## Accepted by design

- **Address ids are numbers** that can be read within the household. Addresses belong to the household, and every member may see them.
- **One system admin can act on another** (a new password, for example). A household admin can't ([security-auth.md](security-auth.md#member-invitation)).
- **The wish «oracle».** A recipient can tell something from their own list (a wish that is taken). Hiding it would make the list lie to its owner.
- **Sensitive mode** guards against people near the screen, not against a compromised browser.
- **The e-mail login code** is weaker than TOTP or a passkey.

## Reviews

The reviews were rounds 1–12, and on 8 Dec 2026 two rounds with 24 findings, all fixed with tests. What they found is in git history: `git show 570a991:docs/security.md`. A new review describes the rules as they now are in the files above, not as a log.
