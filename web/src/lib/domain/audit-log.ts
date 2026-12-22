// Systemadministrasjon → Logg: the small rules the page needs to read the log (the server,
// backend domain/auth/audit-log.ts, decides what is in it and what is worth a look).
import type { AuditEntry } from '#contracts';
import { hasMessage, t, type MessageKey } from '#lib/i18n/i18n.svelte.ts';

/** The part of the app a write was in: /api/<area>/…, by its name on the page. */
const AREAS: Record<string, MessageKey> = {
  contacts: 'system.log.areas.contacts',
  posts: 'system.log.areas.posts',
  gifts: 'system.log.areas.gifts',
  labels: 'system.log.areas.labels',
  companies: 'system.log.areas.groups',
  addresses: 'system.log.areas.addresses',
  relationships: 'system.log.areas.relationships',
  reminders: 'system.log.areas.reminders',
  'life-events': 'system.log.areas.lifeEvents',
  notifications: 'system.log.areas.notifications',
  signage: 'system.log.areas.signage',
  circles: 'system.log.areas.circles',
  uploads: 'system.log.areas.photos',
  media: 'system.log.areas.photos',
  'api-tokens': 'system.log.areas.apiTokens',
  account: 'system.log.areas.account',
  household: 'system.log.areas.household',
  'portal-admin': 'system.log.areas.portal',
  export: 'system.log.areas.export',
  import: 'system.log.areas.import'
};

/** «/api/contacts/:id/fields» → the area's text key, or null for one the page has no name for. */
export function areaKey(path: unknown): MessageKey | null {
  if (typeof path !== 'string') return null;
  const area = /^\/api\/([a-z][a-z0-9-]*)/.exec(path)?.[1];
  return (area && AREAS[area]) || null;
}

/** A write's verb: POST adds (or does), PUT/PATCH changes, DELETE removes. */
export function verbKey(method: unknown): MessageKey {
  if (method === 'DELETE') return 'system.log.verbs.delete';
  if (method === 'PUT' || method === 'PATCH') return 'system.log.verbs.change';
  return 'system.log.verbs.add';
}

/** How someone signed in («passord og kode»), or the method as it is when there is no text. */
export function methodText(method: string): string {
  const key = `system.log.methods.${method.replaceAll('+', '_')}`;
  return hasMessage(key) ? t(key) : method;
}

/** Why a sign-in failed («feil passord»), or the reason as it is when there is no text. */
export function reasonText(reason: string): string {
  const key = `system.log.reasons.${reason}`;
  return hasMessage(key) ? t(key) : reason;
}

/** The text key for an action; null for one the page has no text for (shown as it is). */
export function actionKey(action: string): MessageKey | null {
  const key = ACTIONS[action];
  return key ?? null;
}

const ACTIONS: Record<string, MessageKey> = {
  'login.success': 'system.log.actions.loginSuccess',
  'login.fail': 'system.log.actions.loginFail',
  'access.blocked': 'system.log.actions.accessBlocked',
  'request.denied': 'system.log.actions.requestDenied',
  'session.revoke': 'system.log.actions.sessionRevoke',
  'session.refresh_reuse': 'system.log.actions.refreshReuse',
  'session.left_trusted_network': 'system.log.actions.leftTrusted',
  'tenant.switch': 'system.log.actions.tenantSwitch',
  'password.change': 'system.log.actions.passwordChange',
  'password.reset.request': 'system.log.actions.resetRequest',
  'password.reset.apply': 'system.log.actions.resetApply',
  'twofa.enable': 'system.log.actions.twofaOn',
  'twofa.disable': 'system.log.actions.twofaOff',
  'passkey.register': 'system.log.actions.passkeyAdd',
  'passkey.remove': 'system.log.actions.passkeyRemove',
  'member.invite': 'system.log.actions.memberInvite',
  'member.invite_accept': 'system.log.actions.memberInviteAccept',
  'member.invite_resend': 'system.log.actions.memberInviteResend',
  'member.invite_revoke': 'system.log.actions.memberInviteRevoke',
  'member.update': 'system.log.actions.memberUpdate',
  'member.remove': 'system.log.actions.memberRemove',
  'household.permission': 'system.log.actions.permission',
  'household.permission_reset': 'system.log.actions.permissionReset',
  'circle.create': 'system.log.actions.circleCreate',
  'circle.update': 'system.log.actions.circleUpdate',
  'circle.delete': 'system.log.actions.circleDelete',
  'export.start': 'system.log.actions.exportStart',
  'export.download': 'system.log.actions.exportDownload',
  'export.encryption': 'system.log.actions.exportEncryption',
  'session.revoke_all': 'system.log.actions.sessionRevokeAll',
  'household.security': 'system.log.actions.householdSecurity',
  'portal.login': 'system.log.actions.portalLogin',
  'portal.login_fail': 'system.log.actions.portalLoginFail',
  'portal.logout': 'system.log.actions.portalLogout',
  'portal.guest.create': 'system.log.actions.portalGuestCreate',
  'portal.guest.update': 'system.log.actions.portalGuestUpdate',
  'portal.guest.delete': 'system.log.actions.portalGuestDelete',
  'portal.link.create': 'system.log.actions.portalLinkCreate',
  'portal.link.revoke': 'system.log.actions.portalLinkRevoke',
  'portal.session.revoke': 'system.log.actions.portalSessionRevoke',
  'signage.create': 'system.log.actions.signageCreate',
  'signage.update': 'system.log.actions.signageUpdate',
  'signage.token': 'system.log.actions.signageToken',
  'signage.delete': 'system.log.actions.signageDelete',
  'signage.places': 'system.log.actions.signagePlaces',
  'signage.blocked': 'system.log.actions.signageBlocked',
  'api_token.read': 'system.log.actions.tokenRead',
  'api_token.write': 'system.log.actions.tokenWrite',
  'api_token.denied': 'system.log.actions.tokenDenied',
  'api_token.create': 'system.log.actions.tokenCreate',
  'api_token.revoke': 'system.log.actions.tokenRevoke',
  'system.tenant.create': 'system.log.actions.sysTenantCreate',
  'system.tenant.delete': 'system.log.actions.sysTenantDelete',
  'system.password.reset': 'system.log.actions.sysPassword',
  'system.settings.update': 'system.log.actions.sysSettings',
  'system.smtp.update': 'system.log.actions.sysSmtp',
  'system.pulse.update': 'system.log.actions.sysPulse',
  'system.access.update': 'system.log.actions.sysAccess'
};

/** Rows that say the same thing, one after the other, shown once with how many. */
export type AuditGroup = { entry: AuditEntry; count: number; firstAt: string };

const sameAs = (a: AuditEntry, b: AuditEntry) =>
  a.action === b.action &&
  a.user?.uuid === b.user?.uuid &&
  a.ip === b.ip &&
  a.token === b.token &&
  a.tone === b.tone &&
  a.details.method === b.details.method &&
  (a.action === 'api_token.read' || a.details.path === b.details.path) &&
  a.details.reason === b.details.reason;

/**
 * Folds runs of the same thing by the same person from the same address within `windowMs`
 * («Endret · Personer ×12»). Newest first in and out; `firstAt` is the oldest of the run.
 */
export function groupEntries(entries: readonly AuditEntry[], windowMs = 15 * 60_000): AuditGroup[] {
  const out: AuditGroup[] = [];
  for (const entry of entries) {
    const last = out.at(-1);
    if (
      last &&
      sameAs(last.entry, entry) &&
      Date.parse(last.firstAt) - Date.parse(entry.at) <= windowMs
    ) {
      last.count++;
      last.firstAt = entry.at;
    } else {
      out.push({ entry, count: 1, firstAt: entry.at });
    }
  }
  return out;
}
