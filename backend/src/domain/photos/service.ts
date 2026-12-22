// The only code that writes to photo_tags (domain/ownership.ts): tagging people, or anything
// else, in a photo, and a profile picture cut from a tag (docs/features.md «Photo tags»).
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type { PhotoTag, PhotoTagInput, ProfilePhoto, TagBox } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, ConflictError, ForbiddenError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { cropSquareAs } from '../../services/image.js';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember } from '../contacts/access.ts';
import { findContact } from '../contacts/detail.ts';
import { addProfilePhoto } from '../contacts/service.ts';
import { findPhoto } from './access.ts';
import { findTag, photoColumn, photoTag, rightsOn } from './queries.ts';

/** Kept inside the photo, to five decimals (the column's size). */
function fitted(box: TagBox): TagBox {
  const round = (v: number) => Math.round(Math.min(Math.max(v, 0), 1) * 1e5) / 1e5;
  const x = round(box.x);
  const y = round(box.y);
  return { x, y, w: round(Math.min(box.w, 1 - x)), h: round(Math.min(box.h, 1 - y)) };
}

/**
 * POST /api/photo-tags: a box on a photo the caller sees, named by a person they see or by
 * text. Everyone who sees the photo may tag (as comments are open to everyone who sees a
 * post). A person is tagged once per photo (409).
 */
export async function tagPhoto(anyCtx: Ctx, input: PhotoTagInput): Promise<PhotoTag> {
  const ctx = requireMember(anyCtx);
  const photo = await findPhoto(ctx, input);
  const column = photoColumn(photo);
  let contactId: number | null = null;
  if (input.contact_uuid !== undefined) {
    contactId = (await findContact(ctx, input.contact_uuid)).id;
    const already = await db('photo_tags')
      .where({ tenant_id: ctx.tenantId, [column]: photo.id, contact_id: contactId })
      .first('id');
    if (already) throw new ConflictError('Already tagged in this photo');
  }
  const uuid = randomUUID();
  await withTx(ctx, async (tx, emit) => {
    await tx('photo_tags').insert({
      uuid,
      tenant_id: ctx.tenantId,
      [column]: photo.id,
      contact_id: contactId,
      label: contactId === null ? (input.label ?? null) : null,
      ...fitted(input.box),
      created_by: ctx.userId
    });
    emit('photo.tags.changed', { uuid });
  });
  return photoTag(ctx, photo, uuid);
}

/**
 * DELETE /api/photo-tags/:uuid: by its maker, by whoever may change the photo
 * (mayChangePhoto), or by the tagged person themselves.
 */
export async function removeTag(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  const tag = await findTag(ctx, uuid);
  const photo = await findPhoto(ctx, { media: tag.post_media_id ?? undefined, profile: tag.contact_photo_id ?? undefined });
  const rights = await rightsOn(ctx, photo);
  const mine = tag.created_by !== null && tag.created_by === ctx.userId;
  const me = rights.own !== null && tag.contact_id === rights.own;
  if (!rights.changer && !mine && !me) throw new ForbiddenError('No access: photo tag');
  await withTx(ctx, async (tx, emit) => {
    await tx('photo_tags').where({ id: tag.id }).del();
    emit('photo.tags.changed', { uuid });
  });
}

/**
 * POST /api/photo-tags/:uuid/profile-photo: the tagged person's profile picture becomes the
 * piece of the photo around their tag («Bruk som profilbilde for Kari»), for whoever may
 * change them («Endre personer»). A family photo is the profile picture of several people
 * this way, from one upload: each picture is made from the stored photo, and points back at
 * its tag (contact_photos.photo_tag_id).
 */
export async function useAsProfilePhoto(anyCtx: Ctx, uuid: string): Promise<ProfilePhoto> {
  const ctx = requireMember(anyCtx);
  const tag = await findTag(ctx, uuid);
  if (!tag.contact_uuid) throw new AppError('The tag is not a person', 400);
  const photo = await findPhoto(ctx, { media: tag.post_media_id ?? undefined, profile: tag.contact_photo_id ?? undefined });
  const contact = await findContact(ctx, tag.contact_uuid);
  await requirePermission(ctx, 'contacts.edit', contact);
  const box = { x: Number(tag.x), y: Number(tag.y), w: Number(tag.w), h: Number(tag.h) };
  let files;
  try {
    files = await cropSquareAs(photo.file_path, box, `contacts/${contact.uuid}`, `photo_${Date.now()}`);
  } catch (err) {
    throw new AppError(`Could not cut the picture: ${(err as Error).message}`, 400);
  }
  const made = await addProfilePhoto(ctx, contact, files, tag.id);
  return { id: made.id, file_path: made.file_path, thumbnail_path: made.thumbnail_path, is_primary: true };
}

/**
 * A post's photo was turned 90° clockwise (domain/posts rotateMedia): its tags turn with it,
 * in the caller's transaction.
 */
export async function turnTags(tx: Knex.Transaction, mediaId: number): Promise<void> {
  const tags = (await tx('photo_tags').where({ post_media_id: mediaId }).select('id', 'x', 'y', 'w', 'h')) as {
    id: number;
    x: string;
    y: string;
    w: string;
    h: string;
  }[];
  for (const t of tags) {
    const [x, y, w, h] = [Number(t.x), Number(t.y), Number(t.w), Number(t.h)];
    // A point (x, y) turned clockwise lands at (1 − y, x)
    await tx('photo_tags')
      .where({ id: t.id })
      .update(fitted({ x: 1 - (y + h), y: x, w: h, h: w }));
  }
}
