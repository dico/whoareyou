// What a portal guest may do (docs/portal.md «Rights per guest»): the rights the household's
// admin set on portal_guests, read fresh from the database on every request (as the guest's
// people are), so turning one off works at once. The areas a right opens (posts, gifts,
// relationships) ask here and nowhere else; the portal's pages only hide what is off.
import { db } from '../../db.js';
import type { PortalRight, PortalRights } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { ForbiddenError } from '../../platform/errors.ts';
import { requireGuest, type GuestCtx } from '../posts/access.ts';

export const PORTAL_RIGHTS: readonly PortalRight[] = ['can_post', 'see_wishlists', 'edit_own_wishes', 'see_tree'];

type RightsRow = Record<PortalRight, number | boolean | null>;

/** The rights on a portal_guests row. */
export function rightsOf(row: RightsRow): PortalRights {
  return {
    can_post: Boolean(row.can_post),
    see_wishlists: Boolean(row.see_wishlists),
    edit_own_wishes: Boolean(row.edit_own_wishes),
    see_tree: Boolean(row.see_tree)
  };
}

export type GuestAccess = {
  ctx: GuestCtx;
  /** What the guest may do now. edit_own_wishes needs `self`. */
  rights: PortalRights;
  /** The person the guest is in the family (linked by the admin), when not sensitive. */
  self: number | null;
};

/**
 * The guest behind `ctx` and what they may do. 403 for anyone but a guest. The linked
 * person counts only while they are in the household and not sensitive (sensitive people
 * are never in the portal), and without one there is no own list to keep.
 */
export async function guestAccess(anyCtx: Ctx): Promise<GuestAccess> {
  const ctx = requireGuest(anyCtx);
  const row = (await db('portal_guests as g')
    .leftJoin('contacts as c', function () {
      this.on('c.id', 'g.linked_contact_id')
        .andOn('c.tenant_id', 'g.tenant_id')
        .andOnNull('c.deleted_at')
        .andOn('c.is_sensitive', db.raw('false'));
    })
    .where({ 'g.id': ctx.guestId, 'g.tenant_id': ctx.tenantId })
    .first('g.can_post', 'g.see_wishlists', 'g.edit_own_wishes', 'g.see_tree', 'c.id as self')) as
    | (RightsRow & { self: number | null })
    | undefined;
  if (!row) throw new ForbiddenError();
  const rights = rightsOf(row);
  const self = row.self ?? null;
  return { ctx, rights: { ...rights, edit_own_wishes: rights.edit_own_wishes && self !== null }, self };
}

/** The guest's access, or 403 when `right` is off for them. */
export async function requireGuestRight(ctx: Ctx, right: PortalRight): Promise<GuestAccess> {
  const access = await guestAccess(ctx);
  if (!access.rights[right]) throw new ForbiddenError('Not allowed for this guest');
  return access;
}

/**
 * The people a guest was given (portal_guest_contacts) that the portal shows: in the
 * household, not deleted and never sensitive. By first name.
 */
export async function guestPeople(ctx: GuestCtx): Promise<number[]> {
  return (await db('portal_guest_contacts as pgc')
    .join('contacts', 'pgc.contact_id', 'contacts.id')
    .where('pgc.portal_guest_id', ctx.guestId)
    .where('contacts.tenant_id', ctx.tenantId)
    .whereNull('contacts.deleted_at')
    .where('contacts.is_sensitive', false)
    .orderBy(['contacts.first_name', 'contacts.id'])
    .pluck('contacts.id')) as number[];
}
