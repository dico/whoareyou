// Reading tags on photos (docs/features.md «Photo tags»). Writing goes through service.ts.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type { PhotoTag, PhotoTags, PhotoTagsQuery, TaggedPhoto, TaggedPhotos } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { can } from '../auth/permissions.ts';
import { requireMember, visibleContacts, type MemberCtx } from '../contacts/access.ts';
import { findContact } from '../contacts/detail.ts';
import { avatarColumn } from '../contacts/queries.ts';
import { visiblePosts } from '../posts/access.ts';
import { findPhoto, mayChangePhoto, ownContactId, visibleTags, type Photo } from './access.ts';

/** A tag row with its person (when it is one the caller sees). */
export type TagRow = {
  id: number;
  uuid: string;
  post_media_id: number | null;
  contact_photo_id: number | null;
  contact_id: number | null;
  label: string | null;
  x: string | number;
  y: string | number;
  w: string | number;
  h: string | number;
  created_by: number | null;
  contact_uuid: string | null;
  first_name: string | null;
  last_name: string | null;
  contact_created_by: number | null;
  avatar: string | null;
};

/** The tags the caller may see (visibleTags), with their person. */
export function tagRows(ctx: MemberCtx): Knex.QueryBuilder {
  return db('photo_tags')
    .leftJoin('contacts', 'contacts.id', 'photo_tags.contact_id')
    .modify(visibleTags(ctx))
    .select(
      'photo_tags.id',
      'photo_tags.uuid',
      'photo_tags.post_media_id',
      'photo_tags.contact_photo_id',
      'photo_tags.contact_id',
      'photo_tags.label',
      'photo_tags.x',
      'photo_tags.y',
      'photo_tags.w',
      'photo_tags.h',
      'photo_tags.created_by',
      'contacts.uuid as contact_uuid',
      'contacts.first_name',
      'contacts.last_name',
      'contacts.created_by as contact_created_by',
      avatarColumn()
    );
}

/** The column of photo_tags that points at the photo. */
export function photoColumn(photo: Photo): 'post_media_id' | 'contact_photo_id' {
  return photo.kind === 'media' ? 'post_media_id' : 'contact_photo_id';
}

const boxOf = (r: Pick<TagRow, 'x' | 'y' | 'w' | 'h'>) => ({
  x: Number(r.x),
  y: Number(r.y),
  w: Number(r.w),
  h: Number(r.h)
});

/** What the caller may do with tags on one photo. */
type Rights = { changer: boolean; own: number | null };

async function tagView(ctx: MemberCtx, r: TagRow, rights: Rights): Promise<PhotoTag> {
  const person = r.contact_uuid
    ? { uuid: r.contact_uuid, first_name: r.first_name ?? '', last_name: r.last_name, avatar: r.avatar }
    : null;
  return {
    uuid: r.uuid,
    box: boxOf(r),
    person,
    label: person ? null : r.label,
    can_remove:
      rights.changer ||
      (r.created_by !== null && r.created_by === ctx.userId) ||
      (rights.own !== null && r.contact_id === rights.own),
    can_use_as_profile: person ? await can(ctx, 'contacts.edit', { created_by: r.contact_created_by }) : false
  };
}

/** Who may remove which tags on the photo. */
export async function rightsOn(ctx: MemberCtx, photo: Photo): Promise<Rights> {
  const [changer, own] = await Promise.all([mayChangePhoto(ctx, photo), ownContactId(ctx)]);
  return { changer, own };
}

/** GET /api/photo-tags?media=|profile=: the tags on a photo the caller sees, left to right. */
export async function photoTags(anyCtx: Ctx, query: PhotoTagsQuery): Promise<PhotoTags> {
  const ctx = requireMember(anyCtx);
  const photo = await findPhoto(ctx, query);
  const rows = (await tagRows(ctx)
    .where(`photo_tags.${photoColumn(photo)}`, photo.id)
    .orderBy('photo_tags.x')
    .orderBy('photo_tags.id')) as TagRow[];
  const rights = await rightsOn(ctx, photo);
  return { tags: await Promise.all(rows.map((r) => tagView(ctx, r, rights))) };
}

/** One tag as the app shows it, after it was made. */
export async function photoTag(ctx: MemberCtx, photo: Photo, uuid: string): Promise<PhotoTag> {
  const row = (await tagRows(ctx).where('photo_tags.uuid', uuid).first()) as TagRow | undefined;
  if (!row) throw new NotFoundError('Tag not found');
  return tagView(ctx, row, await rightsOn(ctx, photo));
}

/** A tag the caller sees, by its uuid; otherwise 404. */
export async function findTag(ctx: MemberCtx, uuid: string): Promise<TagRow> {
  const row = (await tagRows(ctx).where('photo_tags.uuid', uuid).first()) as TagRow | undefined;
  if (!row) throw new NotFoundError('Tag not found');
  return row;
}

/** The posts with a photo the person is tagged in, as a subquery of post ids (the gallery). */
export function photoTaggedPostIds(tenantId: number, contactId: number): Knex.QueryBuilder {
  return db('photo_tags')
    .join('post_media', 'post_media.id', 'photo_tags.post_media_id')
    .where({ 'photo_tags.tenant_id': tenantId, 'photo_tags.contact_id': contactId })
    .select('post_media.post_id');
}

const iso = (d: Date | string | null) => (d instanceof Date ? d.toISOString() : d);

/**
 * GET /api/contacts/:uuid/tagged-photos: the photos the person is tagged in, newest first:
 * on posts the caller sees, and other people's profile pictures the caller sees. Their own
 * profile pictures are not here; the viewer shows those first.
 */
export async function taggedPhotos(anyCtx: Ctx, uuid: string): Promise<TaggedPhotos> {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, uuid);
  const tagColumns = ['photo_tags.uuid as tag_uuid', 'photo_tags.x', 'photo_tags.y', 'photo_tags.w', 'photo_tags.h'];
  type Row = { tag_uuid: string; x: string; y: string; w: string; h: string; file_path: string; thumbnail_path: string | null; date: Date | string | null };
  const [onPosts, onProfiles, mayUse] = await Promise.all([
    db('photo_tags')
      .join('post_media', 'post_media.id', 'photo_tags.post_media_id')
      .join('posts', 'posts.id', 'post_media.post_id')
      .modify(visiblePosts(ctx))
      .where({ 'photo_tags.tenant_id': ctx.tenantId, 'photo_tags.contact_id': contact.id })
      .select(
        ...tagColumns,
        'post_media.id as media_id',
        'post_media.file_path',
        'post_media.thumbnail_path',
        'posts.uuid as post_uuid',
        'posts.post_date as date'
      ) as Promise<(Row & { media_id: number; post_uuid: string })[]>,
    db('photo_tags')
      .join('contact_photos', 'contact_photos.id', 'photo_tags.contact_photo_id')
      .join('contacts as owner', 'owner.id', 'contact_photos.contact_id')
      .modify(visibleContacts(ctx, 'owner'))
      .where({ 'photo_tags.tenant_id': ctx.tenantId, 'photo_tags.contact_id': contact.id })
      .whereNot('contact_photos.contact_id', contact.id)
      .select(
        ...tagColumns,
        'contact_photos.id as profile_id',
        'contact_photos.file_path',
        'contact_photos.thumbnail_path',
        'contact_photos.created_at as date',
        'owner.uuid as owner_uuid',
        'owner.first_name as owner_first_name',
        'owner.last_name as owner_last_name'
      ) as Promise<(Row & { profile_id: number; owner_uuid: string; owner_first_name: string; owner_last_name: string | null })[]>,
    can(ctx, 'contacts.edit', contact)
  ]);
  const photos: TaggedPhoto[] = [
    ...onPosts.map((r) => ({
      tag_uuid: r.tag_uuid,
      box: boxOf(r),
      file_path: r.file_path,
      thumbnail_path: r.thumbnail_path,
      post_uuid: r.post_uuid,
      media_id: r.media_id,
      profile_id: null,
      owner: null,
      date: iso(r.date),
      can_use_as_profile: mayUse
    })),
    ...onProfiles.map((r) => ({
      tag_uuid: r.tag_uuid,
      box: boxOf(r),
      file_path: r.file_path,
      thumbnail_path: r.thumbnail_path,
      post_uuid: null,
      media_id: null,
      profile_id: r.profile_id,
      owner: { uuid: r.owner_uuid, first_name: r.owner_first_name, last_name: r.owner_last_name },
      date: iso(r.date),
      can_use_as_profile: mayUse
    }))
  ];
  photos.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  return { photos };
}
