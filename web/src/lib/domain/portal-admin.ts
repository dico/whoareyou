// The family portal's admin page (Innstillinger → Gjesteportal): the expiry choices for a
// share link, and the one-line summaries of a guest, a link and a device.
import type { PortalAdminGuest, PortalAdminLink, PortalAdminSession } from '#contracts';
import { t, type MessageKey } from '#lib/i18n/i18n.svelte.ts';
import { formatAgoInline, formatList, formatShortDate } from '#lib/ui/format.ts';

/** Days, or never; the server takes `expires_days` (null for never). */
export const LINK_EXPIRY = ['30', '90', '365', 'never'] as const;
export type LinkExpiry = (typeof LINK_EXPIRY)[number];

export const EXPIRY_LABEL: Readonly<Record<LinkExpiry, MessageKey>> = {
  '30': 'portalAdmin.expiry.30',
  '90': 'portalAdmin.expiry.90',
  '365': 'portalAdmin.expiry.365',
  never: 'portalAdmin.expiry.never'
};

const names = (people: readonly { name: string }[]) => formatList(people.map((p) => p.name));

/** «Ser Ella og Nora» */
export function guestSees(guest: PortalAdminGuest): string {
  return guest.contacts.length
    ? t('portalAdmin.sees', { names: names(guest.contacts) })
    : t('portalAdmin.seesNobody');
}

/** «Kari Hansen · kari@example.com · brukt i går» */
export function guestLine(guest: PortalAdminGuest, now = new Date()): string {
  return [
    guest.linked_contact?.name,
    guest.from_link ? t('portalAdmin.viaLink') : guest.email,
    guest.last_login_at
      ? t('portalAdmin.lastUsed', { when: formatAgoInline(guest.last_login_at, now) })
      : t('portalAdmin.neverUsed')
  ]
    .filter(Boolean)
    .join(' · ');
}

export function linkExpired(link: PortalAdminLink, now = new Date()): boolean {
  return link.expires_at !== null && new Date(link.expires_at).getTime() <= now.getTime();
}

/** «Ella og Nora · brukt i går · utløper 7. jan. 2027» */
export function linkLine(link: PortalAdminLink, now = new Date()): string {
  return [
    link.contacts.length ? names(link.contacts) : '',
    link.last_used_at
      ? t('portalAdmin.lastUsed', { when: formatAgoInline(link.last_used_at, now) })
      : t('portalAdmin.neverUsed'),
    link.expires_at === null
      ? t('portalAdmin.neverExpires')
      : linkExpired(link, now)
        ? ''
        : t('portalAdmin.expires', { date: formatShortDate(link.expires_at) })
  ]
    .filter(Boolean)
    .join(' · ');
}

/** «iPad · 10.0.0.9 · NO · aktiv i dag» */
export function sessionLine(session: PortalAdminSession, now = new Date()): string {
  return [
    session.device_label ?? t('household.unknownDevice'),
    [session.ip_address, session.country_code].filter(Boolean).join(' · '),
    session.last_activity_at
      ? t('household.lastActive', { when: formatAgoInline(session.last_activity_at, now) })
      : ''
  ]
    .filter(Boolean)
    .join(' · ');
}
