// Who may see and change tags on photos (docs/features.md «Photo tags»). A tag is seen with
// its photo: a post's photo by the post's visibility (visiblePosts), a profile picture by its
// person's (visibleContacts). A tag of a person the caller cannot see (private to another
// member, or sensitive outside sensitive mode) is left out, so a tag never names them.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import { NotFoundError } from '../../platform/errors.ts';
import { getLinkedContactId } from '../../utils/tenant.js';
import { can } from '../auth/permissions.ts';
import { visibleContacts, type MemberCtx } from '../contacts/access.ts';
import { mayEditPost, postRights, visiblePosts } from '../posts/access.ts';

/** A photo: a post's (post_media id) or a profile picture (contact_photos id). */
export type PhotoRef = { media?: number | undefined; profile?: number | undefined };

/** A photo the caller can see, with what decides who may change it. */
export type Photo =
  | {
      kind: 'media';
      id: number;
      file_path: string;
      post: { id: number; uuid: string; created_by: number | null };
    }
  | {
      kind: 'profile';
      id: number;
      file_path: string;
      contact: { id: number; uuid: string; created_by: number | null };
    };

/** The photo, if the caller can see it (and it is a picture, not a video); otherwise 404. */
export async function findPhoto(ctx: MemberCtx, ref: PhotoRef): Promise<Photo> {
  if (ref.media !== undefined) {
    const row = (await db('post_media')
      .join('posts', 'posts.id', 'post_media.post_id')
      .modify(visiblePosts(ctx))
      .where({ 'post_media.id': ref.media, 'post_media.tenant_id': ctx.tenantId })
      .where('post_media.file_type', 'like', 'image/%')
      .first(
        'post_media.id',
        'post_media.file_path',
        'posts.id as post_id',
        'posts.uuid as post_uuid',
        'posts.created_by'
      )) as
      | { id: number; file_path: string; post_id: number; post_uuid: string; created_by: number | null }
      | undefined;
    if (!row) throw new NotFoundError('Photo not found');
    return {
      kind: 'media',
      id: row.id,
      file_path: row.file_path,
      post: { id: row.post_id, uuid: row.post_uuid, created_by: row.created_by }
    };
  }
  const row = (await db('contact_photos')
    .join('contacts', 'contacts.id', 'contact_photos.contact_id')
    .modify(visibleContacts(ctx))
    .where({ 'contact_photos.id': ref.profile ?? 0, 'contact_photos.tenant_id': ctx.tenantId })
    .first(
      'contact_photos.id',
      'contact_photos.file_path',
      'contacts.id as contact_id',
      'contacts.uuid as contact_uuid',
      'contacts.created_by'
    )) as
    | { id: number; file_path: string; contact_id: number; contact_uuid: string; created_by: number | null }
    | undefined;
  if (!row) throw new NotFoundError('Photo not found');
  return {
    kind: 'profile',
    id: row.id,
    file_path: row.file_path,
    contact: { id: row.contact_id, uuid: row.contact_uuid, created_by: row.created_by }
  };
}

/**
 * Whether the caller may change the photo itself, and so remove anyone's tag on it: a post's
 * photo for whoever may change the post (mayEditPost), a profile picture for «Endre personer»
 * on its person.
 */
export async function mayChangePhoto(ctx: MemberCtx, photo: Photo): Promise<boolean> {
  if (photo.kind === 'media') return mayEditPost(ctx, await postRights(ctx), photo.post);
  return can(ctx, 'contacts.edit', photo.contact);
}

/** The person the caller is in the household (their own contact), or null. */
export async function ownContactId(ctx: MemberCtx): Promise<number | null> {
  return ((await getLinkedContactId(ctx.userId, ctx.tenantId)) as number | null) ?? null;
}

/**
 * Tags the caller may see: the household's, either free text or of a person the caller can
 * see. Whether the photo itself is seen is the caller's to check (findPhoto, or a join with
 * visiblePosts / visibleContacts).
 */
export function visibleTags(ctx: MemberCtx, table = 'photo_tags') {
  return (query: Knex.QueryBuilder) => {
    query.where(`${table}.tenant_id`, ctx.tenantId).where((w) => {
      w.whereNull(`${table}.contact_id`).orWhereIn(
        `${table}.contact_id`,
        db('contacts').modify(visibleContacts(ctx)).select('contacts.id')
      );
    });
  };
}
