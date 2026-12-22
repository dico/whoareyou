import { z } from 'zod';
import { PersonRef, ProfilePhoto } from './contacts.ts';
import { Timestamp } from './common.ts';

/**
 * Where a tag sits on its photo: the box's left, top, width and height as fractions of the
 * photo (0–1), so it fits every size of the same picture (full, medium, thumbnail).
 */
export const TagBox = z
  .object({
    x: z.coerce.number().min(0).max(1),
    y: z.coerce.number().min(0).max(1),
    w: z.coerce.number().min(0.01).max(1),
    h: z.coerce.number().min(0.01).max(1)
  })
  // A little slack: the browser's rounding may land a box at the edge on 1.000001
  .refine((b) => b.x + b.w <= 1.001 && b.y + b.h <= 1.001, 'The box is outside the photo');
export type TagBox = z.infer<typeof TagBox>;

/** Which photo: a post's (post_media id) or a profile picture (contact_photos id). */
const PhotoId = z.coerce.number().int().positive();

/** GET /api/photo-tags?media=<id> or ?profile=<id>: the tags on one photo. */
export const PhotoTagsQuery = z
  .object({ media: PhotoId.optional(), profile: PhotoId.optional() })
  .refine((q) => (q.media === undefined) !== (q.profile === undefined), 'media or profile');
export type PhotoTagsQuery = z.infer<typeof PhotoTagsQuery>;

/** A tagged person, with their avatar. */
export const TaggedPerson = PersonRef.extend({ avatar: z.string().nullable() });
export type TaggedPerson = z.infer<typeof TaggedPerson>;

/** One tag: a person, or free text for anything else («Hytta», «Naboen»). */
export const PhotoTag = z.object({
  uuid: z.string(),
  box: TagBox,
  person: TaggedPerson.nullable(),
  label: z.string().nullable(),
  /** Its maker, whoever may change the photo, or the tagged person may remove it. */
  can_remove: z.boolean(),
  /** A person's tag the caller may make their profile picture from. */
  can_use_as_profile: z.boolean()
});
export type PhotoTag = z.infer<typeof PhotoTag>;

/** Everyone who sees a photo may tag people in it. */
export const PhotoTags = z.object({ tags: z.array(PhotoTag) });
export type PhotoTags = z.infer<typeof PhotoTags>;

/** POST /api/photo-tags: a box on one photo, named by a person or by text. */
export const PhotoTagInput = z
  .object({
    media: PhotoId.optional(),
    profile: PhotoId.optional(),
    contact_uuid: z.string().min(1).optional(),
    label: z.string().trim().min(1).max(100).optional(),
    box: TagBox
  })
  .refine((v) => (v.media === undefined) !== (v.profile === undefined), {
    message: 'media or profile',
    path: ['media']
  })
  .refine((v) => (v.contact_uuid === undefined) !== (v.label === undefined), {
    message: 'contact_uuid or label',
    path: ['contact_uuid']
  });
export type PhotoTagInput = z.infer<typeof PhotoTagInput>;

export const PhotoTagSaved = z.object({ tag: PhotoTag });
export type PhotoTagSaved = z.infer<typeof PhotoTagSaved>;

/** POST /api/photo-tags/:uuid/profile-photo: the new profile picture, cut from the photo. */
export const ProfilePhotoFromTag = z.object({ photo: ProfilePhoto });
export type ProfilePhotoFromTag = z.infer<typeof ProfilePhotoFromTag>;

/**
 * GET /api/contacts/:uuid/tagged-photos: the photos someone is tagged in, newest first: on
 * posts the caller can see, and other people's profile pictures.
 */
export const TaggedPhoto = z.object({
  tag_uuid: z.string(),
  box: TagBox,
  file_path: z.string(),
  thumbnail_path: z.string().nullable(),
  /** The post the photo is on, or null for a profile picture. */
  post_uuid: z.string().nullable(),
  /** post_media id or contact_photos id, for the photo's own tags. */
  media_id: z.number().int().nullable(),
  profile_id: z.number().int().nullable(),
  /** Whose profile picture it is. */
  owner: PersonRef.nullable(),
  date: Timestamp.nullable(),
  can_use_as_profile: z.boolean()
});
export type TaggedPhoto = z.infer<typeof TaggedPhoto>;

export const TaggedPhotos = z.object({ photos: z.array(TaggedPhoto) });
export type TaggedPhotos = z.infer<typeof TaggedPhotos>;
