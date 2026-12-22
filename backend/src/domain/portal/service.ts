// The family portal's guests, share links and sessions as the household's admins change them
// (/api/portal-admin): the only code that writes them for admins (domain/ownership.ts). The
// guests' own sign-in writes are in routes/portal.js. Ending a guest's access always ends
// their sessions too: deactivating or deleting a guest, and revoking a link that made its own
// guest (docs/security-public.md «Family portal»). Writes reach the admins' other screens
// through the v1 bridge (['portal-admin']).
import crypto from 'node:crypto';
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type {
  PortalAdminGuestChanges,
  PortalAdminGuestContacts,
  PortalAdminGuestNew,
  PortalAdminLinkCreated,
  PortalAdminLinkNew,
  PortalRights
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, NotFoundError, ValidationError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { hashPassword } from '../../utils/passwords.js';
import { requireAdmin } from '../auth/household.ts';
import type { UserCtx } from '../auth/account.ts';
import { visibleContacts } from '../contacts/access.ts';
import { PORTAL_RIGHTS } from './access.ts';
import { linkContactIds } from './queries.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The guests' share-link page: the token is after `#`, so it never reaches a server log. */
const LINK_PAGE = '/portal/s';

/**
 * The app's address: the page the admin is on (`origin`, when the route found it allowed:
 * http/refresh-cookie.ts originAllowed), else the first of CORS_ORIGIN's origins (set in
 * production). Dev has no CORS_ORIGIN, so there the admin's own address is what works.
 */
function appUrl(origin?: string): string {
  const first = origin || (process.env.CORS_ORIGIN || 'http://whoareyou.local').split(',')[0] || '';
  return first.trim().replace(/\/$/, '');
}

export function portalLinkUrl(token: string, origin?: string): string {
  return `${appUrl(origin)}${LINK_PAGE}#${token}`;
}

type GuestRow = { id: number; uuid: string; email: string | null };

async function findGuest(ctx: UserCtx, uuid: string, tx: Knex = db): Promise<GuestRow> {
  const row = (await tx('portal_guests')
    .where({ uuid, tenant_id: ctx.tenantId })
    .first('id', 'uuid', 'email')) as GuestRow | undefined;
  if (!row) throw new NotFoundError('Guest not found');
  return row;
}

/** The ids of these people, all of whom the admin may see, or a 400 naming the field. */
async function visibleIds(ctx: UserCtx, uuids: readonly string[], field: string): Promise<number[]> {
  const wanted = [...new Set(uuids)];
  if (!wanted.length) return [];
  const rows = (await db('contacts')
    .modify(visibleContacts(ctx))
    .whereIn('contacts.uuid', wanted)
    .select('contacts.id')) as { id: number }[];
  if (rows.length !== wanted.length) {
    const message = 'One or more people were not found';
    throw new ValidationError(message, { [field]: message });
  }
  return rows.map((r) => r.id);
}

/** A login e-mail belongs to one guest: the portal's sign-in looks guests up by it alone. */
async function checkEmailFree(email: string | null | undefined, exceptId?: number): Promise<void> {
  if (!email) return;
  const taken = (await db('portal_guests')
    .where({ email })
    .modify((q: Knex.QueryBuilder) => {
      if (exceptId) q.whereNot({ id: exceptId });
    })
    .first('id')) as { id: number } | undefined;
  if (taken) {
    const message = 'This e-mail is already used by a portal guest';
    throw new AppError(message, 409, { fields: { email: message } });
  }
}

/**
 * Sets whom a guest sees. People the admin cannot see now (sensitive, outside sensitive mode)
 * are kept as they are: a form that does not show them cannot take them away.
 */
async function setGuestContacts(ctx: UserCtx, tx: Knex, guestId: number, uuids: readonly string[]): Promise<void> {
  const ids = await visibleIds(ctx, uuids, 'contact_uuids');
  const visibleNow = (await tx('portal_guest_contacts as pgc')
    .join('contacts', 'contacts.id', 'pgc.contact_id')
    .where('pgc.portal_guest_id', guestId)
    .modify(visibleContacts(ctx))
    .pluck('pgc.contact_id')) as number[];
  if (visibleNow.length) {
    await tx('portal_guest_contacts').where({ portal_guest_id: guestId }).whereIn('contact_id', visibleNow).del();
  }
  const kept = new Set(
    (await tx('portal_guest_contacts').where({ portal_guest_id: guestId }).pluck('contact_id')) as number[]
  );
  const rows = ids.filter((id) => !kept.has(id)).map((id) => ({ portal_guest_id: guestId, contact_id: id }));
  if (rows.length) await tx('portal_guest_contacts').insert(rows);
}

/** The rights that were sent, as columns of portal_guests («Hva kan gjesten gjøre»). */
function rightChanges(rights: Partial<PortalRights> | undefined): Partial<PortalRights> {
  const out: Partial<PortalRights> = {};
  for (const right of PORTAL_RIGHTS) {
    if (rights?.[right] !== undefined) out[right] = rights[right];
  }
  return out;
}

async function endSessions(tx: Knex, guestId: number): Promise<void> {
  await tx('portal_sessions').where({ portal_guest_id: guestId, is_active: true }).update({ is_active: false });
}

/** POST /api/portal-admin/guests. Returns the new guest's uuid. */
export async function createGuest(anyCtx: Ctx, input: PortalAdminGuestNew): Promise<string> {
  const ctx = await requireAdmin(anyCtx);
  const email = input.email ?? null;
  await checkEmailFree(email);
  const [linked] = input.linked_contact_uuid
    ? await visibleIds(ctx, [input.linked_contact_uuid], 'linked_contact_uuid')
    : [];
  const passwordHash = input.password ? await hashPassword(input.password) : null;
  const uuid = crypto.randomUUID();
  await withTx(ctx, async (tx) => {
    const [guestId] = (await tx('portal_guests').insert({
      uuid,
      tenant_id: ctx.tenantId,
      display_name: input.display_name.trim(),
      email,
      password_hash: passwordHash,
      linked_contact_id: linked ?? null,
      is_active: true,
      created_by: ctx.userId,
      ...rightChanges(input.rights)
    })) as number[];
    await setGuestContacts(ctx, tx, guestId as number, input.contact_uuids ?? []);
  });
  return uuid;
}

/** PUT /api/portal-admin/guests/:uuid: what was sent. Deactivating ends the guest's sessions. */
export async function updateGuest(anyCtx: Ctx, uuid: string, input: PortalAdminGuestChanges): Promise<void> {
  const ctx = await requireAdmin(anyCtx);
  const guest = await findGuest(ctx, uuid);
  const changes: Record<string, unknown> = {};
  if (input.display_name !== undefined) changes.display_name = input.display_name;
  if (input.email !== undefined) {
    await checkEmailFree(input.email, guest.id);
    changes.email = input.email;
  }
  if (input.password !== undefined) {
    if (!(input.email ?? guest.email)) {
      const message = 'An e-mail is needed to sign in with a password';
      throw new ValidationError(message, { email: message });
    }
    changes.password_hash = await hashPassword(input.password);
  }
  if (input.linked_contact_uuid !== undefined) {
    const [linked] = input.linked_contact_uuid
      ? await visibleIds(ctx, [input.linked_contact_uuid], 'linked_contact_uuid')
      : [];
    changes.linked_contact_id = linked ?? null;
  }
  if (input.is_active !== undefined) changes.is_active = input.is_active;
  if (input.notifications_enabled !== undefined) changes.notifications_enabled = input.notifications_enabled;
  Object.assign(changes, rightChanges(input.rights));

  await withTx(ctx, async (tx) => {
    if (Object.keys(changes).length) await tx('portal_guests').where({ id: guest.id }).update(changes);
    if (input.contact_uuids !== undefined) await setGuestContacts(ctx, tx, guest.id, input.contact_uuids);
    // Turned off, or a new password (as for members): every device signs in again.
    if (input.is_active === false || input.password !== undefined) await endSessions(tx, guest.id);
  });
}

/** PUT /api/portal-admin/guests/:uuid/contacts */
export async function setGuestPeople(anyCtx: Ctx, uuid: string, input: PortalAdminGuestContacts): Promise<void> {
  const ctx = await requireAdmin(anyCtx);
  const guest = await findGuest(ctx, uuid);
  await withTx(ctx, (tx) => setGuestContacts(ctx, tx, guest.id, input.contact_uuids));
}

/**
 * DELETE /api/portal-admin/guests/:uuid. The guest's comments and hearts go with them (the
 * foreign keys); posts they wrote stay, without a writer.
 */
export async function deleteGuest(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = await requireAdmin(anyCtx);
  const guest = await findGuest(ctx, uuid);
  await withTx(ctx, async (tx) => {
    await endSessions(tx, guest.id);
    await tx('portal_share_links').where({ portal_guest_id: guest.id }).update({ is_active: false });
    await tx('portal_guests').where({ id: guest.id }).del();
  });
}

/**
 * POST /api/portal-admin/links: for a guest (signs in as them), or for people (the first use
 * makes a guest named after the link). The token is in the answer's url, after `#`, and only
 * there: the table keeps its SHA-256.
 */
export async function createLink(
  anyCtx: Ctx,
  input: PortalAdminLinkNew,
  origin?: string
): Promise<PortalAdminLinkCreated> {
  const ctx = await requireAdmin(anyCtx);
  const guest = input.portal_guest_uuid ? await findGuest(ctx, input.portal_guest_uuid) : null;
  const contactIds = guest ? null : await visibleIds(ctx, input.contact_uuids ?? [], 'contact_uuids');
  const token = crypto.randomBytes(48).toString('base64url');
  const uuid = crypto.randomUUID();
  await withTx(ctx, async (tx) => {
    await tx('portal_share_links').insert({
      uuid,
      tenant_id: ctx.tenantId,
      token_hash: crypto.createHash('sha256').update(token).digest('hex'),
      label: input.label ?? null,
      portal_guest_id: guest?.id ?? null,
      contact_ids: contactIds ? JSON.stringify(contactIds) : null,
      created_by: ctx.userId,
      expires_at: input.expires_days ? new Date(Date.now() + input.expires_days * DAY_MS) : null,
      is_active: true
    });
  });
  return { uuid, url: portalLinkUrl(token, origin) };
}

/**
 * DELETE /api/portal-admin/links/:uuid: the link stops working. A link for people made its
 * own guest on first use; that guest is deactivated and its devices signed out, since the
 * link was its only way in. A guest's own link leaves the guest and their devices as they are.
 */
export async function revokeLink(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = await requireAdmin(anyCtx);
  const link = (await db('portal_share_links')
    .where({ uuid, tenant_id: ctx.tenantId })
    .first('id', 'portal_guest_id', 'contact_ids')) as
    | { id: number; portal_guest_id: number | null; contact_ids: unknown }
    | undefined;
  if (!link) throw new NotFoundError('Link not found');
  const ownGuest = link.portal_guest_id !== null && linkContactIds(link.contact_ids).length > 0;
  await withTx(ctx, async (tx) => {
    await tx('portal_share_links').where({ id: link.id }).update({ is_active: false });
    if (ownGuest && link.portal_guest_id !== null) {
      await tx('portal_guests').where({ id: link.portal_guest_id }).update({ is_active: false });
      await endSessions(tx, link.portal_guest_id);
    }
  });
}

/**
 * «Logg ut alle» (domain/auth/sessions.ts): every guest of this household (null: of every
 * household) is signed out on every device, inside the caller's transaction. Returns how many.
 */
export async function endGuestSessions(tx: Knex, tenantId: number | null): Promise<number> {
  const q = tx('portal_sessions').where({ is_active: true }).where('expires_at', '>', tx.fn.now());
  if (tenantId !== null) {
    void q.whereIn('portal_guest_id', tx('portal_guests').where({ tenant_id: tenantId }).select('id'));
  }
  return (await q.update({ is_active: false })) as number;
}

/** DELETE /api/portal-admin/sessions/:uuid: signs a guest out of one device. */
export async function endSession(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = await requireAdmin(anyCtx);
  const session = (await db('portal_sessions as s')
    .join('portal_guests as g', 's.portal_guest_id', 'g.id')
    .where({ 's.uuid': uuid, 'g.tenant_id': ctx.tenantId })
    .first('s.id')) as { id: number } | undefined;
  if (!session) throw new NotFoundError('Session not found');
  await withTx(ctx, async (tx) => {
    await tx('portal_sessions').where({ id: session.id }).update({ is_active: false });
  });
}
