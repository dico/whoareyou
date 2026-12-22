import { db } from '../db.js';
import { getClientIp } from './ip.js';

/**
 * Write one row to audit_log. Fire-and-forget — audit failure must never
 * break the primary action the user is performing, but it should still be
 * visible in stderr so we can diagnose silent loss of audit data.
 *
 * Typical actions (keep this list in sync — use it as the authoritative
 * vocabulary so queries can filter reliably):
 *
 *   login.success          — user completed authentication (any method)
 *   login.fail             — credentials rejected (email/password, 2FA, passkey), or the
 *                            address locked after too many (reason: locked); with the
 *                            account's user_id when there is one (the owner's login history)
 *   access.blocked         — the IP or country whitelist refused a request (before login too)
 *   logout                 — a session was signed out with its refresh token
 *   session.revoke         — admin or user killed a session (or all their others)
 *   session.revoke_all     — «Logg ut alle»: details.scope household or system, count, guests
 *   session.left_trusted_network — a session made on the trusted network was
 *                            used from outside and downgraded to a normal one
 *   session.refresh_reuse  — a refresh token that was already swapped out came back (a
 *                            copy): the whole session was ended (domain/auth/sessions.ts)
 *   portal.login           — a family portal guest signed in (details.method: password, link)
 *   portal.login_fail      — a portal guest's e-mail or password was wrong
 *   portal.logout          — a portal guest signed out
 *   tenant.switch          — user switched active tenant
 *   member.invite          — admin invited a new tenant member
 *   member.update          — admin changed another member's role / flags
 *   member.remove          — admin removed a member from the tenant
 *   password.reset.request — forgot-password email requested
 *   password.reset.apply   — password reset token redeemed
 *   password.change        — user changed their own password
 *   export.start           — a full export (with media) started (details.type)
 *   export.download        — an export file left the server (details.type data or full, encrypted)
 *   export.encryption      — the export's encryption password set or removed (details.enabled)
 *   twofa.enable / twofa.disable — 2FA state change
 *   passkey.register / passkey.remove — passkey state change (details.name)
 *   household.security     — trusted networks or the household's portal switch changed
 *   portal.guest.create / portal.guest.update / portal.guest.delete — an admin changed a
 *                            portal guest (details.guest_uuid, what changed; never the password)
 *   portal.link.create / portal.link.revoke — a portal share link (never the url or token)
 *   portal.session.revoke  — an admin signed a guest out of one device
 *   signage.create / signage.update / signage.token / signage.delete — an info screen made,
 *                            turned off or on, given a new token, deleted (never the token)
 *   signage.places         — where an info screen may be shown from changed (its lists)
 *   signage.blocked        — an info screen's feed refused by its address or country list
 *                            (the household's row, no user; details.reason)
 *   circle.create / circle.update / circle.delete — visibility circle changes
 *   system.tenant.create / system.tenant.delete — a system admin made or deleted a household
 *   system.password.reset  — a system admin gave an account a new password
 *   system.settings.update / system.smtp.update / system.pulse.update / system.access.update — system settings,
 *                            SMTP, and the IP and country whitelists
 *
 *   activity.write         — a signed-in person wrote something (http/activity-log.ts:
 *                            method, path shape, status)
 *   request.denied         — a signed-in person was refused (403), also on a read
 *
 * Systemadministrasjon → Logg shows them (domain/auth/audit-log.ts).
 *
 * Pre-auth events (blocked IPs, failed logins) may have null tenant_id and
 * null user_id — migration 081 made both nullable for this reason. Deleting a
 * household or account sets them to NULL and keeps the row (migration 132,
 * keepWhoInAudit below).
 *
 * After the row is written, each listener (onAudit) gets the entry with its id: the security
 * alerts (events/subscribers/security-alerts.ts) are fed from here.
 */
export function logAudit(entry) {
  return track(writeAudit(entry));
}

async function writeAudit(entry) {
  let id;
  try {
    [id] = await db('audit_log').insert({
      tenant_id: entry.tenantId ?? null,
      user_id: entry.userId ?? null,
      portal_guest_id: entry.portalGuestId ?? null,
      action: entry.action,
      entity_type: entry.entityType ?? null,
      entity_id: entry.entityId ?? null,
      details: entry.details ? JSON.stringify(entry.details) : null,
      ip_address: entry.ip ?? null,
      user_agent: entry.userAgent ? String(entry.userAgent).slice(0, 255) : null,
    });
  } catch (err) {
    // Never throw from audit logging — the caller's action must proceed.
    // But do write to stderr so silent audit-log breakage is detectable.
    console.error('[audit]', entry.action, 'failed to log:', err.message);
    return;
  }
  for (const listener of listeners) {
    track(
      Promise.resolve()
        .then(() => listener({ ...entry, id }))
        .catch((err) => console.error('[audit] listener failed for', entry.action, err))
    );
  }
}

const listeners = new Set();

/** Rows being written and their listeners at work (none of these promises rejects). */
const inFlight = new Set();
function track(promise) {
  inFlight.add(promise);
  promise.then(() => inFlight.delete(promise));
  return promise;
}

/**
 * Resolves when every audit row being written, and what its listeners started (a security
 * alert), is done. For tests: a family made through the routes is quiet before the test reads
 * its notifications or events.
 */
export async function auditSettled() {
  while (inFlight.size) await Promise.all([...inFlight]);
}

/** Hears every audit row after it is written ({ ...entry, id }). Returns the unsubscribe. */
export function onAudit(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Before a household and its accounts are deleted (domain/auth/system.ts deleteHousehold):
 * the rows keep who and where in `details` (`email`, unless the row has one, and
 * `household`), since the delete sets their user_id and tenant_id to NULL (migration 132)
 * and the log must still say who. Inside the caller's transaction.
 */
export async function keepWhoInAudit(tx, tenantId) {
  await tx.raw(
    `UPDATE audit_log a JOIN users u ON u.id = a.user_id
        SET a.details = JSON_INSERT(COALESCE(a.details, JSON_OBJECT()), '$.email',
                                    COALESCE(u.email, TRIM(CONCAT(u.first_name, ' ', COALESCE(u.last_name, '')))))
      WHERE u.tenant_id = ?`,
    [tenantId]
  );
  await tx.raw(
    `UPDATE audit_log a JOIN tenants t ON t.id = a.tenant_id
        SET a.details = JSON_INSERT(COALESCE(a.details, JSON_OBJECT()), '$.household', t.name)
      WHERE t.id = ?`,
    [tenantId]
  );
}

/**
 * Convenience for route handlers — pulls ip + user-agent from the request.
 */
export function logAuditFromReq(req, entry) {
  return logAudit({
    ...entry,
    ip: entry.ip ?? getClientIp(req),
    userAgent: entry.userAgent ?? req.headers?.['user-agent'],
  });
}
