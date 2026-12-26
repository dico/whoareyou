// Which posts the caller may see and touch: the one place for post visibility
// (docs/conventions.md, One place per thing). Members follow v1's rules (utils/visibility.js and
// utils/sensitive.js, wrapped here so code that takes a ctx can use them);
// portal guests see shared posts about the people they were given.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type { PostVisibility } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, ForbiddenError, NotFoundError } from '../../platform/errors.ts';
import { filterSensitivePosts } from '../../utils/sensitive.js';
import { filterVisiblePosts, userCircleIds } from '../../utils/visibility.js';
import { roleIn } from '../auth/household.ts';
import { permissionsOf } from '../auth/permissions.ts';
import type { MemberCtx } from '../contacts/access.ts';

/** The columns of a post row the services use. */
export type PostRow = {
  id: number;
  uuid: string;
  tenant_id: number;
  body: string;
  post_date: Date;
  contact_id: number | null;
  company_id: number | null;
  visibility: PostVisibility;
  circle_id: number | null;
  is_sensitive: number | boolean;
  created_by: number | null;
  portal_guest_id: number | null;
  author_contact_id: number | null;
  deleted_at: Date | null;
};

/** v1's request shape, for the helpers in utils/ that still take one. */
function viewer(ctx: MemberCtx) {
  return {
    user: { id: ctx.userId, tenantId: ctx.tenantId },
    tenantId: ctx.tenantId,
    showSensitive: ctx.showSensitive
  };
}

/** Posts the caller may see: the tenant's, not deleted, by visibility and sensitive mode. */
export function visiblePosts(ctx: MemberCtx, table = 'posts') {
  const req = viewer(ctx);
  return (query: Knex.QueryBuilder) => {
    query.where(`${table}.tenant_id`, ctx.tenantId).whereNull(`${table}.deleted_at`);
    query.modify(filterVisiblePosts(req, table)).modify(filterSensitivePosts(req, table));
  };
}

// ── Changing a post ─────────────────────────────────────────────────────────

/** What the caller's role lets them do with other people's posts. */
export type PostRights = { readonly editAll: boolean; readonly admin: boolean };

/**
 * Changing someone else's post (text, people, place, where it is, photos) needs
 * «Slette innlegg» for all posts, which admins always have; changing who sees it needs
 * an admin. The one who wrote a post may do both (docs/security-access.md «Changing a post»).
 */
export async function postRights(ctx: MemberCtx): Promise<PostRights> {
  const [permissions, role] = await Promise.all([permissionsOf(ctx), roleIn(ctx.userId, ctx.tenantId)]);
  return { editAll: permissions['posts.delete'] === 'all', admin: role === 'admin' };
}

const wrote = (ctx: MemberCtx, post: Pick<PostRow, 'created_by'>) =>
  post.created_by !== null && post.created_by === ctx.userId;

/** Whether the caller may change the post. */
export function mayEditPost(ctx: MemberCtx, rights: PostRights, post: Pick<PostRow, 'created_by'>): boolean {
  return wrote(ctx, post) || rights.editAll;
}

/** Whether the caller may change who sees the post (visibility and circle). */
export function mayChangeAudience(
  ctx: MemberCtx,
  rights: PostRights,
  post: Pick<PostRow, 'created_by'>
): boolean {
  return wrote(ctx, post) || rights.admin;
}

/** mayEditPost, or 403. */
export async function requireEditPost(ctx: MemberCtx, post: Pick<PostRow, 'created_by'>): Promise<PostRights> {
  const rights = await postRights(ctx);
  if (!mayEditPost(ctx, rights, post)) throw new ForbiddenError('No access: posts.edit');
  return rights;
}

/**
 * Posts in the bin the caller may see: the same rules, and sensitive ones only in
 * sensitive mode, since the bin shows the start of the text (Papirkurv).
 */
export function postsInBin(ctx: MemberCtx, table = 'posts') {
  const req = viewer(ctx);
  return (query: Knex.QueryBuilder) => {
    query.where(`${table}.tenant_id`, ctx.tenantId).whereNotNull(`${table}.deleted_at`);
    query.modify(filterVisiblePosts(req, table)).modify(filterSensitivePosts(req, table));
  };
}

/**
 * One post the member may see, or 404. Like v1's loadVisiblePost: the
 * sensitive filter only where asked (reading), so a post can still be edited
 * after sensitive mode ends. `inBin` finds a post in the bin instead.
 */
export async function findVisiblePost(
  ctx: MemberCtx,
  uuid: string,
  options: { sensitive?: boolean; inBin?: boolean } = {}
): Promise<PostRow> {
  return findVisible(ctx, { uuid }, options);
}

/** findVisiblePost by id, for v1's MomentGarden sync, which refers to posts by id. */
export async function findVisiblePostById(
  ctx: MemberCtx,
  id: number,
  options: { sensitive?: boolean; inBin?: boolean } = {}
): Promise<PostRow> {
  return findVisible(ctx, { id }, options);
}

async function findVisible(
  ctx: MemberCtx,
  key: { uuid: string } | { id: number },
  { sensitive = false, inBin = false }: { sensitive?: boolean; inBin?: boolean }
): Promise<PostRow> {
  const req = viewer(ctx);
  const post = (await db('posts')
    .where({ ...key, tenant_id: ctx.tenantId })
    .modify((q) => (inBin ? q.whereNotNull('deleted_at') : q.whereNull('deleted_at')))
    .modify(filterVisiblePosts(req))
    .modify((q) => {
      if (sensitive) q.modify(filterSensitivePosts(req));
    })
    .first()) as PostRow | undefined;
  if (!post) throw new NotFoundError('Post not found');
  return post;
}

/**
 * The visibility and circle to store for a new or changed post. A circle must
 * be the tenant's and the writer must be in it (no posting into a circle you
 * cannot see). Unknown values were made 'shared' by the contract.
 */
export async function resolveAudience(
  ctx: MemberCtx,
  visibility: PostVisibility | undefined,
  circleUuid: string | null | undefined
): Promise<{ visibility: PostVisibility; circle_id: number | null }> {
  if (visibility !== 'circle') return { visibility: visibility ?? 'shared', circle_id: null };
  if (!circleUuid) throw new AppError('circle_uuid is required for circle visibility', 400);
  const circle = (await db('visibility_circles')
    .where({ uuid: circleUuid, tenant_id: ctx.tenantId })
    .whereIn('id', userCircleIds(ctx.userId, ctx.tenantId))
    .first('id')) as { id: number } | undefined;
  if (!circle) throw new AppError('Circle not found', 400);
  return { visibility: 'circle', circle_id: circle.id };
}

// ── Nothing sensitive (the info screen, the portal) ─────────────────────────

/**
 * Posts that are not sensitive and have no sensitive person in them: neither the one they are
 * about nor anyone tagged. For what is shown outside sensitive mode's reach.
 */
export function nothingSensitive(query: Knex.QueryBuilder): void {
  query
    .where('posts.is_sensitive', false)
    .whereNotExists(
      db('contacts as subj').whereRaw('subj.id = posts.contact_id').where('subj.is_sensitive', true)
    )
    .whereNotExists(
      db('post_contacts')
        .join('contacts as sc', 'post_contacts.contact_id', 'sc.id')
        .whereRaw('post_contacts.post_id = posts.id')
        .where('sc.is_sensitive', true)
    );
}

/** Comments and hearts not made by a sensitive person; `table` is the joined contacts. */
export function notBySensitive(table: string) {
  return (query: Knex.QueryBuilder) => {
    query.where((w) => w.whereNull(`${table}.id`).orWhere(`${table}.is_sensitive`, false));
  };
}

/**
 * What a guest may ever see of a post: shared, and nothing sensitive. Sensitive content is for
 * the family, and only in sensitive mode; never in the portal (the owner, 2026-12-22).
 */
export function guestSafePosts(query: Knex.QueryBuilder): void {
  query.where('posts.visibility', 'shared').modify(nothingSensitive);
}

// ── Portal guests ───────────────────────────────────────────────────────────

/** A ctx acting for a portal guest. */
export type GuestCtx = Ctx & { readonly guestId: number };

export function requireGuest(ctx: Ctx): GuestCtx {
  if (ctx.actor !== 'portalGuest' || ctx.guestId === null) throw new ForbiddenError();
  return ctx as GuestCtx;
}

export type Guest = { id: number; display_name: string; linked_contact_id: number | null };

export async function loadGuest(ctx: GuestCtx): Promise<Guest> {
  const guest = (await db('portal_guests')
    .where({ id: ctx.guestId, tenant_id: ctx.tenantId })
    .first('id', 'display_name', 'linked_contact_id')) as Guest | undefined;
  if (!guest) throw new NotFoundError('Guest not found');
  return guest;
}

/** The people a guest was given (portal_guest_contacts), as the portal middleware loads them. */
export async function guestContactIds(ctx: GuestCtx): Promise<number[]> {
  const rows = (await db('portal_guest_contacts')
    .join('contacts', 'portal_guest_contacts.contact_id', 'contacts.id')
    .where('portal_guest_contacts.portal_guest_id', ctx.guestId)
    .whereNull('contacts.deleted_at')
    .select('contacts.id')) as { id: number }[];
  return rows.map((r) => r.id);
}

/**
 * A post as the portal may touch it, or 404 (v1's checks in routes/portal.js):
 * - 'own': the guest's own post, for changing or adding photos (`withDeleted`
 *   also finds it in the bin, as v1's media upload did).
 * - 'react' and 'comment': shared, about or tagging someone the guest was given, and neither
 *   the post nor anyone on it sensitive.
 */
export async function findGuestPost(
  ctx: GuestCtx,
  uuid: string,
  mode: 'own' | 'react' | 'comment',
  { withDeleted = false } = {}
): Promise<PostRow> {
  const base = db('posts').where({ uuid, tenant_id: ctx.tenantId });
  if (!withDeleted) base.whereNull('deleted_at');
  if (mode === 'own') {
    const own = (await base.where('portal_guest_id', ctx.guestId).first()) as PostRow | undefined;
    if (!own) throw new NotFoundError(withDeleted ? 'Post not found' : 'Post not found or not yours');
    return own;
  }
  base.modify(guestSafePosts);
  const post = (await base.first()) as PostRow | undefined;
  if (!post) throw new NotFoundError('Post not found');

  const contactIds = await guestContactIds(ctx);
  const isAbout = post.contact_id !== null && contactIds.includes(post.contact_id);
  const isTagged = await db('post_contacts')
    .where('post_id', post.id)
    .whereIn('contact_id', contactIds)
    .first('contact_id');
  if (!isAbout && !isTagged) throw new NotFoundError('Post not found');
  return post;
}
