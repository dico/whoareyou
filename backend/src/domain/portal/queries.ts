// The family portal as the household's admins see it (/api/portal-admin): guests, share links
// and the devices guests are signed in on. People show only when the admin may see them
// (visibleContacts), so a sensitive person stays hidden outside sensitive mode. The guests'
// own reads are in routes/portal.js, except /me (portalMe) and what the areas a right opens
// read (gifts, relationships).
import { db } from '../../db.js';
import { config } from '../../config/index.js';
import type {
  PortalAdminGuest as PortalGuest,
  PortalAdminGuests as PortalGuests,
  PortalAdminLink as PortalLink,
  PortalAdminLinks as PortalLinks,
  PortalAdminPerson as PortalPerson,
  PortalAdminSession as PortalSession,
  PortalAdminSessions as PortalSessions,
  PortalAdminSettings as PortalSettings,
  PortalMe
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { getCountryForIp } from '../../services/geolocation.js';
import { getSetting } from '../../utils/settings.js';
import { requireAdmin } from '../auth/household.ts';
import { visibleContacts } from '../contacts/access.ts';
import { guestAccess, PORTAL_RIGHTS, rightsOf } from './access.ts';

const iso = (d: Date | string) => new Date(d).toISOString();
const isoOrNull = (d: Date | string | null) => (d === null ? null : iso(d));

type PersonRow = { id: number; uuid: string; first_name: string; last_name: string | null; avatar: string | null };

const personOf = (p: PersonRow): PortalPerson => ({
  uuid: p.uuid,
  name: p.last_name ? `${p.first_name} ${p.last_name}` : p.first_name,
  avatar: p.avatar
});

/** The people with these ids that the admin may see, by id. */
async function peopleById(ctx: Ctx, ids: readonly number[]): Promise<Map<number, PortalPerson>> {
  if (!ids.length) return new Map();
  const rows = (await db('contacts')
    .modify(visibleContacts(ctx))
    .whereIn('contacts.id', [...new Set(ids)])
    .select(
      'contacts.id',
      'contacts.uuid',
      'contacts.first_name',
      'contacts.last_name',
      db.raw(
        '(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar'
      )
    )
    .orderBy(['contacts.first_name', 'contacts.last_name'])) as PersonRow[];
  return new Map(rows.map((r) => [r.id, personOf(r)]));
}

/** The ids in a link's contact_ids column (JSON, or already parsed by the driver). */
export function linkContactIds(raw: unknown): number[] {
  try {
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number') : [];
  } catch {
    return [];
  }
}

/** GET /api/portal/me: the signed-in guest, and what they may do now (domain/portal/access.ts). */
export async function portalMe(anyCtx: Ctx): Promise<PortalMe> {
  const { ctx, rights } = await guestAccess(anyCtx);
  const guest = (await db('portal_guests').where({ id: ctx.guestId }).first('uuid', 'display_name')) as {
    uuid: string;
    display_name: string;
  };
  return { guest: { uuid: guest.uuid, display_name: guest.display_name }, rights };
}

/** GET /api/portal-admin/settings */
export async function portalSettings(anyCtx: Ctx): Promise<PortalSettings> {
  const ctx = await requireAdmin(anyCtx);
  const tenant = (await db('tenants').where({ id: ctx.tenantId }).first('portal_enabled')) as
    | { portal_enabled: number | boolean | null }
    | undefined;
  const system = (await getSetting('portal_enabled', 'true')) === 'true';
  return { enabled: Boolean(tenant?.portal_enabled), available: config.portal.enabled && system };
}

type GuestRow = {
  id: number;
  uuid: string;
  display_name: string;
  email: string | null;
  password_hash: string | null;
  is_active: number | boolean;
  notifications_enabled: number | boolean;
  last_login_at: Date | string | null;
  created_at: Date | string;
  linked_contact_id: number | null;
} & Parameters<typeof rightsOf>[0];

/** GET /api/portal-admin/guests: by name. */
export async function portalGuests(anyCtx: Ctx): Promise<PortalGuests> {
  const ctx = await requireAdmin(anyCtx);
  const guests = (await db('portal_guests')
    .where({ tenant_id: ctx.tenantId })
    .select(
      'id',
      'uuid',
      'display_name',
      'email',
      'password_hash',
      'is_active',
      'notifications_enabled',
      'last_login_at',
      'created_at',
      'linked_contact_id',
      ...PORTAL_RIGHTS
    )
    .orderBy('display_name')) as GuestRow[];
  if (!guests.length) return { guests: [] };
  const guestIds = guests.map((g) => g.id);

  const access = (await db('portal_guest_contacts')
    .whereIn('portal_guest_id', guestIds)
    .select('portal_guest_id', 'contact_id')) as { portal_guest_id: number; contact_id: number }[];
  const sessions = (await db('portal_sessions')
    .whereIn('portal_guest_id', guestIds)
    .where({ is_active: true })
    .where('expires_at', '>', db.fn.now())
    .groupBy('portal_guest_id')
    .select('portal_guest_id', db.raw('COUNT(*) as n'))) as { portal_guest_id: number; n: number | string }[];
  // A guest a share link made for itself (the link was for people, not for a guest)
  const fromLinks = new Set(
    (await db('portal_share_links')
      .whereIn('portal_guest_id', guestIds)
      .whereNotNull('contact_ids')
      .pluck('portal_guest_id')) as number[]
  );

  const people = await peopleById(ctx, [
    ...access.map((a) => a.contact_id),
    ...guests.flatMap((g) => (g.linked_contact_id ? [g.linked_contact_id] : []))
  ]);
  const sessionCount = new Map(sessions.map((s) => [s.portal_guest_id, Number(s.n)]));

  return {
    guests: guests.map(
      (g): PortalGuest => ({
        uuid: g.uuid,
        display_name: g.display_name,
        email: g.email,
        has_password: g.password_hash !== null,
        from_link: fromLinks.has(g.id),
        is_active: Boolean(g.is_active),
        notifications_enabled: Boolean(g.notifications_enabled),
        last_login_at: isoOrNull(g.last_login_at),
        created_at: iso(g.created_at),
        linked_contact: (g.linked_contact_id && people.get(g.linked_contact_id)) || null,
        contacts: access
          .filter((a) => a.portal_guest_id === g.id)
          .flatMap((a) => people.get(a.contact_id) ?? [])
          .sort((a, b) => a.name.localeCompare(b.name, 'nb')),
        active_sessions: sessionCount.get(g.id) ?? 0,
        rights: rightsOf(g)
      })
    )
  };
}

type LinkRow = {
  uuid: string;
  label: string | null;
  expires_at: Date | string | null;
  last_used_at: Date | string | null;
  created_at: Date | string;
  contact_ids: unknown;
  guest_id: number | null;
  guest_uuid: string | null;
  guest_name: string | null;
};

/** GET /api/portal-admin/links: links not revoked, newest first. */
export async function portalLinks(anyCtx: Ctx): Promise<PortalLinks> {
  const ctx = await requireAdmin(anyCtx);
  const rows = (await db('portal_share_links as l')
    .leftJoin('portal_guests as g', 'l.portal_guest_id', 'g.id')
    .where({ 'l.tenant_id': ctx.tenantId, 'l.is_active': true })
    .select(
      'l.uuid',
      'l.label',
      'l.expires_at',
      'l.last_used_at',
      'l.created_at',
      'l.contact_ids',
      'g.id as guest_id',
      'g.uuid as guest_uuid',
      'g.display_name as guest_name'
    )
    .orderBy('l.created_at', 'desc')
    .orderBy('l.id', 'desc')) as LinkRow[];

  // A link made for people shows them; a link for a guest shows the guest's people
  const guestIds = rows.flatMap((r) => (r.guest_id ? [r.guest_id] : []));
  const access = guestIds.length
    ? ((await db('portal_guest_contacts')
        .whereIn('portal_guest_id', guestIds)
        .select('portal_guest_id', 'contact_id')) as { portal_guest_id: number; contact_id: number }[])
    : [];
  const idsOf = (r: LinkRow) => {
    const own = linkContactIds(r.contact_ids);
    if (own.length || !r.guest_id) return own;
    return access.filter((a) => a.portal_guest_id === r.guest_id).map((a) => a.contact_id);
  };
  const people = await peopleById(ctx, rows.flatMap(idsOf));

  return {
    links: rows.map(
      (r): PortalLink => ({
        uuid: r.uuid,
        label: r.label,
        expires_at: isoOrNull(r.expires_at),
        last_used_at: isoOrNull(r.last_used_at),
        created_at: iso(r.created_at),
        guest: r.guest_uuid && r.guest_name ? { uuid: r.guest_uuid, name: r.guest_name } : null,
        contacts: idsOf(r).flatMap((id) => people.get(id) ?? [])
      })
    )
  };
}

type SessionRow = {
  uuid: string;
  device_label: string | null;
  ip_address: string | null;
  last_activity_at: Date | string | null;
  created_at: Date | string;
  expires_at: Date | string;
  guest_uuid: string;
  guest_name: string;
};

/** GET /api/portal-admin/sessions: live sessions of the household's guests, latest first. */
export async function portalSessions(anyCtx: Ctx): Promise<PortalSessions> {
  const ctx = await requireAdmin(anyCtx);
  const rows = (await db('portal_sessions as s')
    .join('portal_guests as g', 's.portal_guest_id', 'g.id')
    .where({ 'g.tenant_id': ctx.tenantId, 's.is_active': true })
    .where('s.expires_at', '>', db.fn.now())
    .select(
      's.uuid',
      's.device_label',
      's.ip_address',
      's.last_activity_at',
      's.created_at',
      's.expires_at',
      'g.uuid as guest_uuid',
      'g.display_name as guest_name'
    )
    .orderBy('s.last_activity_at', 'desc')) as SessionRow[];

  const sessions = await Promise.all(
    rows.map(async (s): Promise<PortalSession> => {
      let country_code: string | null = null;
      if (s.ip_address) {
        try {
          const cc = (await getCountryForIp(s.ip_address)) as string | null;
          if (cc && cc.length === 2) country_code = cc;
        } catch {
          // No country without geolocation.
        }
      }
      return {
        uuid: s.uuid,
        guest: { uuid: s.guest_uuid, name: s.guest_name },
        device_label: s.device_label,
        ip_address: s.ip_address,
        country_code,
        last_activity_at: isoOrNull(s.last_activity_at),
        created_at: iso(s.created_at),
        expires_at: iso(s.expires_at)
      };
    })
  );
  return { sessions };
}
