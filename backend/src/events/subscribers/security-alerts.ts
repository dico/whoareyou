// What sets off a security alert (checklist S-08, S-12; docs/security-auth.md «Security
// alerts»). The audit log is where every such event is already written, so the alerts listen
// to it (utils/audit.js onAudit), and to the sign-in limiter starting to refuse an address
// (http/rate-watch.ts). Who is told, the thresholds and the hourly throttle are in
// domain/notifications/security-alerts.ts; many reads come from the `security.reads` job.
import {
  alertNewCountry,
  noteFailedLogin,
  raiseSecurityAlert,
  securityChecks,
  userName
} from '../../domain/notifications/security-alerts.ts';
import { onRefusalStart } from '../../http/rate-watch.ts';
import { addChecks } from '../../platform/health-checks.ts';
import { onAudit } from '../../utils/audit.js';

type AuditEntry = {
  id: number;
  action: string;
  tenantId?: number | null;
  userId?: number | null;
  entityId?: number | null;
  portalGuestId?: number | null;
  details?: Record<string, unknown> | null;
  ip?: string | null;
};

const str = (v: unknown) => (typeof v === 'string' ? v : null);

/** One audit row → the alert it means, if any. */
export async function alertFromAudit(e: AuditEntry): Promise<void> {
  const tenantId = e.tenantId ?? null;
  const userId = e.userId ?? null;
  const details = e.details ?? {};
  switch (e.action) {
    case 'api_token.create':
      if (!tenantId) return;
      await raiseSecurityAlert({
        kind: 'api_token',
        target: `user:${userId}`,
        tenantId,
        params: { who: await userName(userId), name: str(details.name) ?? '?' },
        actorUserId: userId
      });
      return;
    case 'member.invite':
      if (!tenantId) return;
      await raiseSecurityAlert({
        kind: 'invite',
        target: `user:${e.entityId}`,
        tenantId,
        params: {
          who: await userName(userId),
          target: e.entityId ? await userName(e.entityId) : (str(details.email) ?? '?')
        },
        actorUserId: userId
      });
      return;
    case 'member.update':
      if (!tenantId || details.role !== 'admin') return;
      await raiseSecurityAlert({
        kind: 'new_admin',
        target: `user:${e.entityId}`,
        tenantId,
        params: { who: await userName(userId), target: await userName(e.entityId) },
        actorUserId: userId
      });
      return;
    case 'household.permission':
    case 'household.permission_reset':
      if (!tenantId) return;
      await raiseSecurityAlert({
        kind: 'permissions',
        target: 'roles',
        tenantId,
        params: { who: await userName(userId) },
        actorUserId: userId
      });
      return;
    case 'system.access.update':
      await raiseSecurityAlert({
        kind: 'access_lists',
        target: 'lists',
        tenantId: null,
        params: { who: await userName(userId) },
        actorUserId: userId
      });
      return;
    case 'export.download':
      if (!tenantId) return;
      await raiseSecurityAlert({
        kind: 'large_export',
        target: `user:${userId}`,
        tenantId,
        params: { who: await userName(userId), full: details.type === 'full' ? 1 : 0 },
        actorUserId: userId
      });
      return;
    case 'login.success':
      await alertNewCountry({ id: e.id, userId, tenantId, ip: e.ip ?? null });
      return;
    case 'login.fail':
      await noteFailedLogin({ email: str(details.email), userId, tenantId, ip: e.ip ?? null });
      return;
    case 'portal.login_fail':
      await noteFailedLogin({
        email: str(details.email),
        userId: null,
        guestId: e.portalGuestId ?? null,
        tenantId,
        ip: e.ip ?? null
      });
      return;
    default:
      return;
  }
}

let started = false;

export function subscribeSecurityAlerts(): void {
  if (started) return;
  started = true;
  onAudit((entry: AuditEntry) => alertFromAudit(entry));
  onRefusalStart((limiter, ip) => {
    if (limiter !== 'login') return;
    void raiseSecurityAlert({ kind: 'login_limited', target: `ip:${ip}`, tenantId: null, params: { ip } }).catch(
      (err: unknown) => console.error('[security-alerts] login_limited:', err)
    );
  });
  addChecks(() => securityChecks());
}
