// The only code that writes posts, their media, people, comments and reactions
// (domain/ownership.ts). The app, the portal, import and API tokens all come
// through here, so every new post sends the same 'post.created' event; who
// hears about it is decided in events/subscribers/notifications.ts from the
// event's source, never here (docs/v2-plan.md §5.1).
//
// Files on disk are processed by the routes (services/image.js) before they
// get here; this stores what was made and removes files when posts go. Turning
// a photo (rotateMedia) is done here, since it changes the stored paths.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Knex } from 'knex';
import { config } from '../../config/index.js';
import { db } from '../../db.js';
import type { PostInput, PostPatch } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, ForbiddenError, NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { rotateImageAs } from '../../services/image.js';
import { getLinkedContactId } from '../../utils/tenant.js';
import { roleIn } from '../auth/household.ts';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember, type MemberCtx } from '../contacts/access.ts';
import { markMentioned } from '../contacts/service.ts';
import {
  findGuestPost,
  findVisiblePost,
  guestContactIds,
  postsInBin,
  loadGuest,
  mayChangeAudience,
  requireEditPost,
  requireGuest,
  resolveAudience,
  type GuestCtx,
  type PostRow
} from './access.ts';

/** A stored file to put on a post. */
export type MediaInput = {
  file_path: string;
  medium_path?: string | null;
  thumbnail_path: string | null;
  file_type: string;
  file_size: number;
  original_name?: string | null;
  /** Where it came from in an import (MomentGarden: mg:<moment id>). */
  external_id?: string | null;
  taken_at?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** A fixed position; otherwise after what the post has. */
  sort_order?: number;
};

export type CreateOptions = {
  /** Chosen ahead when files are stored in the post's folder before it exists (import). */
  uuid?: string;
  /** The writer, when it is not the caller's own contact (MomentGarden import). */
  authorContactId?: number | null;
  /** Files already stored, saved with the post. */
  media?: readonly MediaInput[];
};

export type Created = { id: number; uuid: string };

/** What a new post needs: PostInput as the routes parse it, or less from code (import, tests). */
export type NewPost = Partial<PostInput> & { body: string };

type Tx = Knex | Knex.Transaction;

/**
 * A date as v1 sends it. Plain date or date-time text (YYYY-MM-DD[ HH:MM[:SS]])
 * goes to MySQL as written, like the import always did; anything else
 * (ISO from a browser) through Date.
 */
function postDate(value: string | null | undefined): string | Date {
  if (!value) return new Date();
  if (/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new AppError('Invalid post_date', 400);
  return date;
}

/** A person in the tenant who is not deleted, or null (v1 ignored unknown people). */
async function contactIdOf(ctx: Ctx, uuid: string, q: Tx = db): Promise<number | null> {
  const row = (await q('contacts')
    .where({ uuid, tenant_id: ctx.tenantId })
    .whereNull('deleted_at')
    .first('id')) as { id: number } | undefined;
  return row?.id ?? null;
}

async function groupIdOf(ctx: Ctx, uuid: string, q: Tx = db): Promise<number | null> {
  const row = (await q('companies').where({ uuid, tenant_id: ctx.tenantId }).first('id')) as
    | { id: number }
    | undefined;
  return row?.id ?? null;
}

/** Replaces who is tagged. New posts also mark the tagged people as in touch. */
async function tagPeople(
  tx: Knex.Transaction,
  ctx: Ctx,
  postId: number,
  uuids: readonly string[],
  { mention }: { mention: boolean }
): Promise<void> {
  if (!uuids.length) return;
  const ids = (
    (await tx('contacts')
      .whereIn('uuid', uuids)
      .where({ tenant_id: ctx.tenantId })
      .whereNull('deleted_at')
      .select('id')) as { id: number }[]
  ).map((c) => c.id);
  if (!ids.length) return;
  await tx('post_contacts').insert(ids.map((contact_id) => ({ post_id: postId, contact_id })));
  if (mention) await markMentioned(tx, ids);
}

/**
 * Replaces the groups tagged on a post: the group, never its members (a kommune is not
 * hundreds of tags). Unknown groups are left out, as with people.
 */
async function tagGroups(
  tx: Knex.Transaction,
  ctx: Ctx,
  postId: number,
  uuids: readonly string[]
): Promise<void> {
  await tx('post_groups').where({ post_id: postId }).del();
  if (!uuids.length) return;
  const ids = (
    (await tx('companies').whereIn('uuid', uuids).where({ tenant_id: ctx.tenantId }).select('id')) as {
      id: number;
    }[]
  ).map((g) => g.id);
  if (!ids.length) return;
  await tx('post_groups').insert(
    ids.map((company_id) => ({ post_id: postId, company_id, tenant_id: ctx.tenantId }))
  );
}

async function saveLinkPreview(
  tx: Knex.Transaction,
  postId: number,
  preview: PostInput['link_preview']
): Promise<void> {
  if (!preview?.url) return;
  await tx('post_link_previews').insert({
    post_id: postId,
    url: preview.url.slice(0, 2048),
    title: (preview.title ?? '').slice(0, 500),
    description: (preview.description ?? '').slice(0, 2000),
    image_url: (preview.image_url ?? '').slice(0, 2048),
    site_name: (preview.site_name ?? '').slice(0, 200)
  });
}

async function insertMedia(
  tx: Knex.Transaction,
  tenantId: number,
  postId: number,
  items: readonly MediaInput[]
): Promise<number[]> {
  if (!items.length) return [];
  const [{ maxSort }] = (await tx('post_media')
    .where({ post_id: postId })
    .max('sort_order as maxSort')) as [{ maxSort: number | null }];
  const ids: number[] = [];
  for (const [i, m] of items.entries()) {
    const [id] = await tx('post_media').insert({
      post_id: postId,
      tenant_id: tenantId,
      file_path: m.file_path,
      medium_path: m.medium_path ?? null,
      thumbnail_path: m.thumbnail_path,
      file_type: m.file_type,
      file_size: m.file_size,
      original_name: m.original_name ?? null,
      external_id: m.external_id ?? null,
      taken_at: m.taken_at ?? null,
      latitude: m.latitude ?? null,
      longitude: m.longitude ?? null,
      sort_order: m.sort_order ?? (maxSort ?? 0) + i + 1
    });
    ids.push(id as number);
  }
  return ids;
}

/** Deletes files under the uploads folder, never outside it. Best effort. */
async function removeFiles(paths: readonly (string | null)[]): Promise<void> {
  const root = path.resolve(config.uploads?.dir || '/app/uploads');
  for (const p of paths) {
    if (!p) continue;
    const abs = path.resolve(root, p.replace(/^\/uploads\//, ''));
    if (abs.startsWith(root)) await fs.unlink(abs).catch(() => {});
  }
}

// ── Posts ───────────────────────────────────────────────────────────────────

/**
 * Writes a post: POST /api/posts, the portal, and v1's three import paths.
 * The caller decides the source (import uses asSource(ctx, 'import')).
 */
export async function createPost(anyCtx: Ctx, input: NewPost, options: CreateOptions = {}): Promise<Created> {
  if (anyCtx.actor === 'portalGuest') return createGuestPost(requireGuest(anyCtx), input);
  const ctx = requireMember(anyCtx);
  const audience = await resolveAudience(ctx, input.visibility, input.circle_uuid);
  const aboutId = input.about_contact_uuid ? await contactIdOf(ctx, input.about_contact_uuid) : null;
  const groupId = input.company_uuid ? await groupIdOf(ctx, input.company_uuid) : null;
  const authorContactId =
    options.authorContactId !== undefined
      ? options.authorContactId
      : ((await getLinkedContactId(ctx.userId, ctx.tenantId)) as number | null);
  const uuid = options.uuid ?? randomUUID();
  const date = postDate(input.post_date);

  return withTx(ctx, async (tx, emit) => {
    const [id] = await tx('posts').insert({
      uuid,
      tenant_id: ctx.tenantId,
      created_by: ctx.userId,
      author_contact_id: authorContactId,
      body: input.body.trim(),
      post_date: date,
      contact_id: aboutId,
      company_id: groupId,
      visibility: audience.visibility,
      circle_id: audience.circle_id,
      is_sensitive: input.is_sensitive ?? false,
      place: input.place ?? null
    });
    const postId = id as number;
    await tagPeople(tx, ctx, postId, input.contact_uuids ?? [], { mention: true });
    if (input.group_uuids?.length) await tagGroups(tx, ctx, postId, input.group_uuids);
    await saveLinkPreview(tx, postId, input.link_preview);
    await insertMedia(tx, ctx.tenantId, postId, options.media ?? []);
    emit('post.created', { uuid });
    return { id: postId, uuid };
  });
}

/** A portal guest writes about one of the people they were given; always shared. */
async function createGuestPost(ctx: GuestCtx, input: NewPost): Promise<Created> {
  const contactIds = await guestContactIds(ctx);
  const contact = input.about_contact_uuid
    ? ((await db('contacts')
        .where({ uuid: input.about_contact_uuid, tenant_id: ctx.tenantId })
        .first('id')) as { id: number } | undefined)
    : undefined;
  if (!contact || !contactIds.includes(contact.id)) throw new NotFoundError('Contact not found');
  const guest = await loadGuest(ctx);
  const uuid = randomUUID();
  return withTx(ctx, async (tx, emit) => {
    const [id] = await tx('posts').insert({
      uuid,
      tenant_id: ctx.tenantId,
      created_by: null,
      author_contact_id: guest.linked_contact_id,
      body: input.body.trim(),
      post_date: new Date(),
      contact_id: contact.id,
      visibility: 'shared',
      portal_guest_id: ctx.guestId
    });
    emit('post.created', { uuid });
    return { id: id as number, uuid };
  });
}

/**
 * PUT /api/posts/:uuid, and a guest changing their own post (text and date only). A member
 * needs mayEditPost, and mayChangeAudience to change who sees it (domain/posts/access.ts).
 */
export async function updatePost(anyCtx: Ctx, uuid: string, patch: PostPatch): Promise<PostRow> {
  if (anyCtx.actor === 'portalGuest') {
    const ctx = requireGuest(anyCtx);
    const post = await findGuestPost(ctx, uuid, 'own');
    const updates: Record<string, unknown> = {};
    if (patch.body !== undefined) updates.body = patch.body.trim();
    if (patch.post_date !== undefined) updates.post_date = postDate(patch.post_date);
    await withTx(ctx, async (tx, emit) => {
      if (Object.keys(updates).length) await tx('posts').where({ id: post.id }).update(updates);
      emit('post.updated', { uuid, audienceChanged: false });
    });
    return post;
  }

  const ctx = requireMember(anyCtx);
  const post = await findVisiblePost(ctx, uuid);
  const rights = await requireEditPost(ctx, post);
  let audience =
    patch.visibility !== undefined ? await resolveAudience(ctx, patch.visibility, patch.circle_uuid) : null;
  // The same audience sent again (v1 sends the whole form) is no change
  if (
    audience &&
    audience.visibility === post.visibility &&
    (audience.visibility !== 'circle' || audience.circle_id === post.circle_id)
  ) {
    audience = null;
  }
  if (audience && !mayChangeAudience(ctx, rights, post)) throw new ForbiddenError('No access: posts.audience');

  await withTx(ctx, async (tx, emit) => {
    const updates: Record<string, unknown> = {};
    if (patch.body !== undefined) updates.body = patch.body.trim();
    if (patch.post_date !== undefined) updates.post_date = postDate(patch.post_date);
    if (audience) Object.assign(updates, audience);
    if (patch.is_sensitive !== undefined) updates.is_sensitive = patch.is_sensitive;
    if (patch.place !== undefined) updates.place = patch.place;

    // About a person or about a group: one or the other
    if (patch.about_contact_uuid !== undefined) {
      if (patch.about_contact_uuid === null) {
        updates.contact_id = null;
      } else {
        const id = await contactIdOf(ctx, patch.about_contact_uuid, tx);
        if (id !== null) Object.assign(updates, { contact_id: id, company_id: null });
      }
    }
    if (patch.company_uuid !== undefined) {
      if (patch.company_uuid === null) {
        updates.company_id = null;
      } else {
        const id = await groupIdOf(ctx, patch.company_uuid, tx);
        if (id !== null) Object.assign(updates, { company_id: id, contact_id: null });
      }
    }
    if (Object.keys(updates).length) await tx('posts').where({ id: post.id }).update(updates);

    if (patch.contact_uuids !== undefined) {
      await tx('post_contacts').where({ post_id: post.id }).del();
      await tagPeople(tx, ctx, post.id, patch.contact_uuids, { mention: false });
    }
    if (patch.group_uuids !== undefined) await tagGroups(tx, ctx, post.id, patch.group_uuids);
    if (patch.link_preview !== undefined) {
      await tx('post_link_previews').where({ post_id: post.id }).del();
      await saveLinkPreview(tx, post.id, patch.link_preview);
    }
    emit('post.updated', { uuid, audienceChanged: audience !== null });
  });
  return post;
}

/**
 * To the bin (v1's soft delete). A guest may remove their own posts; a member as their
 * role allows: any post they see, only their own, or none (domain/auth/permissions.ts).
 */
export async function deletePost(anyCtx: Ctx, uuid: string): Promise<void> {
  let post: PostRow;
  if (anyCtx.actor === 'portalGuest') {
    post = await findGuestPost(requireGuest(anyCtx), uuid, 'own');
  } else {
    const ctx = requireMember(anyCtx);
    post = await findVisiblePost(ctx, uuid);
    await requirePermission(ctx, 'posts.delete', post);
  }
  await withTx(anyCtx, async (tx, emit) => {
    await tx('posts').where({ id: post.id }).update({ deleted_at: tx.fn.now() });
    emit('post.deleted', { uuid });
  });
}

/** POST /api/posts/restore/:uuid: back from the bin. */
export async function restorePost(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const post = await findVisiblePost(ctx, uuid, { inBin: true });
  await withTx(ctx, async (tx, emit) => {
    await tx('posts').where({ id: post.id }).update({ deleted_at: null });
    emit('post.updated', { uuid, audienceChanged: false });
  });
}

/** DELETE /api/posts/permanent/:uuid: a post in the bin, its files and everything on it. */
export async function purgePost(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const post = await findVisiblePost(ctx, uuid, { inBin: true });
  const media = (await db('post_media')
    .where({ post_id: post.id })
    .select('file_path', 'thumbnail_path')) as { file_path: string; thumbnail_path: string | null }[];
  await removeFiles(media.flatMap((m) => [m.file_path, m.thumbnail_path]));
  await withTx(ctx, async (tx, emit) => {
    for (const table of [
      'post_media',
      'post_contacts',
      'post_groups',
      'post_comments',
      'post_reactions',
      'post_link_previews'
    ]) {
      await tx(table).where({ post_id: post.id }).del();
    }
    await tx('memory_hidden').where({ post_id: post.id }).del();
    await tx('posts').where({ id: post.id }).del();
    emit('post.deleted', { uuid });
  });
}

/** DELETE /api/posts/trash: every post in the bin the caller may see, for good. Returns how many. */
export async function emptyPostBin(anyCtx: Ctx): Promise<number> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const binned = (await db('posts').modify(postsInBin(ctx)).select('uuid')) as { uuid: string }[];
  for (const { uuid } of binned) await purgePost(ctx, uuid);
  return binned.length;
}

/**
 * PUT /api/posts/:uuid/author (admin): who wrote a post, by contact, user or
 * guest. The user and guest columns follow when the contact is one of them.
 */
export async function setAuthor(
  anyCtx: Ctx,
  uuid: string,
  who: { contact_uuid?: string; user_id?: number; guest_id?: number }
): Promise<void> {
  const ctx = requireMember(anyCtx);
  const post = (await db('posts')
    .where({ uuid, tenant_id: ctx.tenantId })
    .whereNull('deleted_at')
    .first('id')) as { id: number } | undefined;
  if (!post) throw new NotFoundError('Post not found');

  const updates: Record<string, unknown> = {};
  if (who.contact_uuid) {
    const contact = (await db('contacts')
      .where({ uuid: who.contact_uuid, tenant_id: ctx.tenantId })
      .first('id')) as { id: number } | undefined;
    if (!contact) throw new AppError('Contact not found', 400);
    updates.author_contact_id = contact.id;
    const member = (await db('tenant_members')
      .where({ linked_contact_id: contact.id, tenant_id: ctx.tenantId })
      .first('user_id')) as { user_id: number } | undefined;
    if (member) Object.assign(updates, { created_by: member.user_id, portal_guest_id: null });
    else {
      const guest = (await db('portal_guests')
        .where({ linked_contact_id: contact.id, tenant_id: ctx.tenantId })
        .first('id')) as { id: number } | undefined;
      if (guest) Object.assign(updates, { portal_guest_id: guest.id, created_by: null });
    }
  } else if (who.user_id) {
    const member = (await db('tenant_members')
      .where({ user_id: who.user_id, tenant_id: ctx.tenantId })
      .first('linked_contact_id')) as { linked_contact_id: number | null } | undefined;
    if (!member) throw new AppError('User is not a tenant member', 400);
    Object.assign(updates, {
      created_by: who.user_id,
      portal_guest_id: null,
      author_contact_id: member.linked_contact_id
    });
  } else if (who.guest_id) {
    const guest = (await db('portal_guests')
      .where({ id: who.guest_id, tenant_id: ctx.tenantId })
      .first('linked_contact_id')) as { linked_contact_id: number | null } | undefined;
    if (!guest) throw new AppError('Guest not found', 400);
    Object.assign(updates, {
      portal_guest_id: who.guest_id,
      created_by: null,
      author_contact_id: guest.linked_contact_id
    });
  } else {
    throw new AppError('user_id, guest_id, or contact_uuid required', 400);
  }
  await withTx(ctx, async (tx, emit) => {
    await tx('posts').where({ id: post.id }).update(updates);
    emit('post.updated', { uuid, audienceChanged: false });
  });
}

/** Posts that have MomentGarden media, optionally only those about one person. */
function importedPosts(q: Tx, ctx: Ctx, aboutContactId: number | null) {
  return q('posts')
    .where('posts.tenant_id', ctx.tenantId)
    .whereNull('posts.deleted_at')
    .whereExists(
      db('post_media').whereRaw('post_media.post_id = posts.id').whereRaw("post_media.external_id LIKE 'mg:%'")
    )
    .modify((w) => {
      if (aboutContactId !== null) w.where('posts.contact_id', aboutContactId);
    });
}

/** PUT /api/posts/mg-bulk-author (admin): one writer for MomentGarden posts. Returns how many changed. */
export async function setImportedAuthor(
  anyCtx: Ctx,
  { contact_uuid, about_contact_uuid }: { contact_uuid: string; about_contact_uuid?: string }
): Promise<number> {
  const ctx = requireMember(anyCtx);
  const author = (await db('contacts')
    .where({ uuid: contact_uuid, tenant_id: ctx.tenantId })
    .first('id')) as { id: number } | undefined;
  if (!author) throw new AppError('Contact not found', 400);
  let aboutId: number | null = null;
  if (about_contact_uuid) {
    const about = (await db('contacts')
      .where({ uuid: about_contact_uuid, tenant_id: ctx.tenantId })
      .first('id')) as { id: number } | undefined;
    aboutId = about?.id ?? null;
  }
  return withTx(ctx, async (tx, emit) => {
    const uuids = ((await importedPosts(tx, ctx, aboutId).select('posts.uuid')) as { uuid: string }[]).map(
      (p) => p.uuid
    );
    const updated = (await importedPosts(tx, ctx, aboutId).update({ author_contact_id: author.id })) as number;
    for (const uuid of uuids) emit('post.updated', { uuid, audienceChanged: false });
    return updated;
  });
}

// ── Media ───────────────────────────────────────────────────────────────────

/**
 * Stored files onto a post: v1's upload route and the portal's (a guest's own
 * post, as v1 also when it is in the bin). Returns the new media ids in order.
 */
export async function addMedia(anyCtx: Ctx, uuid: string, items: readonly MediaInput[]): Promise<number[]> {
  const post =
    anyCtx.actor === 'portalGuest'
      ? await findGuestPost(requireGuest(anyCtx), uuid, 'own', { withDeleted: true })
      : await findEditablePost(requireMember(anyCtx), uuid);
  return addMediaTo(anyCtx, post, items);
}

async function addMediaTo(ctx: Ctx, post: Pick<PostRow, 'id' | 'uuid'>, items: readonly MediaInput[]) {
  return withTx(ctx, async (tx, emit) => {
    const ids = await insertMedia(tx, ctx.tenantId, post.id, items);
    emit('post.updated', { uuid: post.uuid, audienceChanged: false });
    return ids;
  });
}

/** A post the caller sees and may change (mayEditPost), or 404/403. */
async function findEditablePost(ctx: MemberCtx, uuid: string): Promise<PostRow> {
  const post = await findVisiblePost(ctx, uuid);
  await requireEditPost(ctx, post);
  return post;
}

/** DELETE /api/posts/:uuid/media/:mediaId */
export async function removeMedia(anyCtx: Ctx, uuid: string, mediaId: number): Promise<void> {
  const ctx = requireMember(anyCtx);
  const post = await findEditablePost(ctx, uuid);
  const media = (await db('post_media').where({ id: mediaId, post_id: post.id }).first()) as
    | { id: number; file_path: string; thumbnail_path: string | null }
    | undefined;
  if (!media) throw new NotFoundError('Media not found');
  await removeFiles([media.file_path, media.thumbnail_path]);
  await withTx(ctx, async (tx, emit) => {
    await tx('post_media').where({ id: media.id }).del();
    emit('post.updated', { uuid, audienceChanged: false });
  });
}

/**
 * POST /api/posts/:uuid/media/:mediaId/rotate: a photo turned 90° clockwise, by whoever may
 * change the post (mayEditPost). The turned picture is written under new names and the old
 * files go, so no browser shows the old one from its cache; 'post.updated' brings the new
 * paths to every open screen.
 */
export async function rotateMedia(
  anyCtx: Ctx,
  uuid: string,
  mediaId: number
): Promise<{ id: number; file_path: string; medium_path: string | null; thumbnail_path: string | null }> {
  const ctx = requireMember(anyCtx);
  const post = await findEditablePost(ctx, uuid);
  const media = (await db('post_media').where({ id: mediaId, post_id: post.id }).first()) as
    | { id: number; file_path: string; medium_path: string | null; thumbnail_path: string | null; file_type: string }
    | undefined;
  if (!media) throw new NotFoundError('Media not found');
  if (!media.file_type?.startsWith('image/')) throw new AppError('Not an image', 400);
  const turned = await rotateImageAs(media.file_path);
  const paths = {
    file_path: turned.filePath as string,
    medium_path: turned.mediumPath as string | null,
    thumbnail_path: turned.thumbnailPath as string
  };
  await withTx(ctx, async (tx, emit) => {
    await tx('post_media').where({ id: media.id }).update(paths);
    emit('post.updated', { uuid, audienceChanged: false });
  });
  await removeFiles([media.file_path, media.medium_path, media.thumbnail_path]);
  return { id: media.id, ...paths };
}

// ── Comments and reactions ──────────────────────────────────────────────────

/** A member or a portal guest comments on a post they may see. */
export async function addComment(
  anyCtx: Ctx,
  uuid: string,
  body: string
): Promise<{ id: number; post: PostRow; contactId: number | null }> {
  let post: PostRow;
  let row: Record<string, unknown>;
  if (anyCtx.actor === 'portalGuest') {
    const ctx = requireGuest(anyCtx);
    post = await findGuestPost(ctx, uuid, 'comment');
    const guest = await loadGuest(ctx);
    row = { user_id: null, portal_guest_id: ctx.guestId, contact_id: guest.linked_contact_id };
  } else {
    const ctx = requireMember(anyCtx);
    post = await findVisiblePost(ctx, uuid);
    row = { user_id: ctx.userId, contact_id: await getLinkedContactId(ctx.userId, ctx.tenantId) };
  }
  return withTx(anyCtx, async (tx, emit) => {
    const [id] = await tx('post_comments').insert({
      ...row,
      post_id: post.id,
      tenant_id: anyCtx.tenantId,
      body: body.trim()
    });
    emit('comment.created', { postUuid: post.uuid, commentId: id as number });
    return { id: id as number, post, contactId: row.contact_id as number | null };
  });
}

/** Removes one's own comment: a member's on a post they see, a guest's anywhere. */
export async function removeComment(anyCtx: Ctx, uuid: string, commentId: number): Promise<void> {
  let postUuid = uuid;
  let where: Record<string, unknown>;
  if (anyCtx.actor === 'portalGuest') {
    const ctx = requireGuest(anyCtx);
    const comment = (await db('post_comments')
      .join('posts', 'post_comments.post_id', 'posts.id')
      .where({
        'post_comments.id': commentId,
        'post_comments.portal_guest_id': ctx.guestId,
        'post_comments.tenant_id': ctx.tenantId
      })
      .first('post_comments.id', 'posts.uuid')) as { id: number; uuid: string } | undefined;
    if (!comment) throw new NotFoundError('Comment not found');
    postUuid = comment.uuid;
    where = { id: comment.id };
  } else {
    // One's own; the household's admin may remove anyone's (v2-plan §10, 2026-12-08)
    const ctx = requireMember(anyCtx);
    const post = await findVisiblePost(ctx, uuid);
    const admin = (await roleIn(ctx.userId, ctx.tenantId)) === 'admin';
    where = admin ? { id: commentId, post_id: post.id } : { id: commentId, post_id: post.id, user_id: ctx.userId };
  }
  await withTx(anyCtx, async (tx, emit) => {
    const deleted = (await tx('post_comments').where(where).del()) as number;
    if (!deleted) throw new NotFoundError('Comment not found');
    emit('post.reactions.changed', { postUuid });
  });
}

/**
 * Likes a post, or takes the like back. A member matches on their user or
 * their contact (MomentGarden imports react as contacts); a guest has one
 * heart per post. Returns whether it was added.
 */
export async function toggleReaction(
  anyCtx: Ctx,
  uuid: string,
  emoji = '❤️'
): Promise<{ added: boolean; post: PostRow; emoji: string }> {
  let post: PostRow;
  let existing: { id: number } | undefined;
  let row: Record<string, unknown>;
  if (anyCtx.actor === 'portalGuest') {
    const ctx = requireGuest(anyCtx);
    post = await findGuestPost(ctx, uuid, 'react');
    emoji = '❤️';
    existing = await db('post_reactions').where({ post_id: post.id, portal_guest_id: ctx.guestId }).first('id');
    const guest = existing ? null : await loadGuest(ctx);
    row = { user_id: null, portal_guest_id: ctx.guestId, contact_id: guest?.linked_contact_id ?? null };
  } else {
    const ctx: MemberCtx = requireMember(anyCtx);
    post = await findVisiblePost(ctx, uuid);
    const contactId = (await getLinkedContactId(ctx.userId, ctx.tenantId)) as number | null;
    existing = await db('post_reactions')
      .where({ post_id: post.id, emoji })
      .where((w) => {
        w.where({ user_id: ctx.userId });
        if (contactId) w.orWhere({ contact_id: contactId });
      })
      .first('id');
    row = { user_id: ctx.userId, contact_id: contactId };
  }
  await withTx(anyCtx, async (tx, emit) => {
    if (existing) await tx('post_reactions').where({ id: existing.id }).del();
    else await tx('post_reactions').insert({ ...row, post_id: post.id, tenant_id: anyCtx.tenantId, emoji });
    emit('post.reactions.changed', { postUuid: post.uuid });
  });
  return { added: !existing, post, emoji };
}

// ── Import (MomentGarden) ───────────────────────────────────────────────────
// v1's import routes call these with asSource(ctx, 'import'): import never
// notifies anyone (events/subscribers/notifications.ts).

/** A post of the tenant by id, as the import refers to them. */
async function importPost(ctx: Ctx, postId: number): Promise<Pick<PostRow, 'id' | 'uuid'>> {
  const post = (await db('posts').where({ id: postId, tenant_id: ctx.tenantId }).first('id', 'uuid')) as
    | Pick<PostRow, 'id' | 'uuid'>
    | undefined;
  if (!post) throw new NotFoundError('Post not found');
  return post;
}

/** Files onto a post that lost them in an earlier, failed import. */
export async function repairImportedPost(anyCtx: Ctx, postId: number, items: readonly MediaInput[]): Promise<void> {
  const ctx = requireMember(anyCtx);
  await addMediaTo(ctx, await importPost(ctx, postId), items);
}

/** One heart from MomentGarden, by a known contact or (unknown) as the importing user. Once per person. */
export async function importReaction(anyCtx: Ctx, postId: number, contactId: number | null): Promise<void> {
  const ctx = requireMember(anyCtx);
  const post = await importPost(ctx, postId);
  const mine = contactId ? { contact_id: contactId } : { user_id: ctx.userId, contact_id: null };
  const existing = await db('post_reactions').where({ post_id: post.id, emoji: '❤️', ...mine }).first('id');
  if (existing) return;
  await withTx(ctx, async (tx, emit) => {
    await tx('post_reactions').insert({
      post_id: post.id,
      user_id: contactId ? null : ctx.userId,
      contact_id: contactId,
      tenant_id: ctx.tenantId,
      emoji: '❤️'
    });
    emit('post.reactions.changed', { postUuid: post.uuid });
  });
}

/** One comment from MomentGarden, kept with its own date. Returns false when it was there already. */
export async function importComment(
  anyCtx: Ctx,
  postId: number,
  comment: { body: string; contactId: number | null; nickname: string; createdAt: string | null }
): Promise<boolean> {
  const ctx = requireMember(anyCtx);
  const post = await importPost(ctx, postId);
  // Known people get the plain text; others keep "[nickname] " in front
  const body = comment.contactId ? comment.body : `[${comment.nickname}] ${comment.body}`;
  const existing = await db('post_comments')
    .where({ post_id: post.id, tenant_id: ctx.tenantId })
    .where('body', 'like', `%${comment.body}%`)
    .first('id');
  if (existing) return false;
  await withTx(ctx, async (tx, emit) => {
    const at = comment.createdAt || new Date();
    const [id] = await tx('post_comments').insert({
      post_id: post.id,
      user_id: comment.contactId ? null : ctx.userId,
      contact_id: comment.contactId,
      tenant_id: ctx.tenantId,
      body,
      created_at: at,
      updated_at: at
    });
    emit('comment.created', { postUuid: post.uuid, commentId: id as number });
  });
  return true;
}

/** Marks a MomentGarden moment's likes and comments as fetched. */
export async function markImportSynced(anyCtx: Ctx, momentId: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  await db('post_media')
    .where('tenant_id', ctx.tenantId)
    .where((w) => {
      w.where('external_id', `mg:${momentId}`).orWhere('external_id', `mg:${momentId}:synced`);
    })
    .update({ external_id: `mg:${momentId}:synced` });
}

/** Removes imported likes and comments that never got a person, before a new sync. */
export async function clearUnmatchedImports(anyCtx: Ctx): Promise<{ reactions: number; comments: number }> {
  const ctx = requireMember(anyCtx);
  return withTx(ctx, async (tx) => {
    const reactions = (await tx('post_reactions')
      .where({ tenant_id: ctx.tenantId })
      .whereNull('contact_id')
      .del()) as number;
    const comments = (await tx('post_comments')
      .where({ tenant_id: ctx.tenantId })
      .whereNull('contact_id')
      .where('body', 'like', '[%] %')
      .del()) as number;
    return { reactions, comments };
  });
}

// ── Memories ────────────────────────────────────────────────────────────────

/** «Ikke vis igjen»: the memory is not shown to this user again (POST /api/posts/:uuid/hide-memory). */
export async function hideMemory(anyCtx: Ctx, uuid: string, hidden: boolean): Promise<void> {
  const ctx = requireMember(anyCtx);
  const post = await findVisiblePost(ctx, uuid);
  await withTx(ctx, async (tx, emit) => {
    if (hidden) {
      await tx('memory_hidden')
        .insert({ tenant_id: ctx.tenantId, user_id: ctx.userId, post_id: post.id })
        .onConflict(['user_id', 'post_id'])
        .ignore();
    } else {
      await tx('memory_hidden').where({ user_id: ctx.userId, post_id: post.id }).del();
    }
    emit('post.updated', { uuid, audienceChanged: false });
  });
}

/**
 * Takes a person off every post they are tagged in, in the caller's transaction. For a
 * person deleted for good (domain/contacts/bin.ts); the posts themselves stay.
 */
export async function untagEverywhere(tx: Knex.Transaction, contactId: number): Promise<void> {
  await tx('post_contacts').where({ contact_id: contactId }).del();
}
