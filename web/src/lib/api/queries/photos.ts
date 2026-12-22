// Tags on photos (docs/features.md «Photo tags»): who or what is where in a photo.
import { queryOptions } from '@tanstack/svelte-query';
import {
  PhotoTagSaved,
  PhotoTags,
  ProfilePhotoFromTag,
  TaggedPhotos,
  type TagBox
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

/** A photo: a post's (its media id) or a profile picture (its contact_photos id). */
export type PhotoRef = { media: number } | { profile: number };

const param = (ref: PhotoRef) => ('media' in ref ? `media=${ref.media}` : `profile=${ref.profile}`);

/** The tags on one photo, left to right. */
export const photoTagsQuery = (ref: PhotoRef) =>
  queryOptions({
    queryKey: ['photo-tags', param(ref)] as const,
    queryFn: ({ signal }) => apiGet(`/photo-tags?${param(ref)}`, PhotoTags, { signal }),
    staleTime: 30_000
  });

/** The photos someone is tagged in, newest first. Under ['contacts', uuid], with their page. */
export const taggedPhotosQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['contacts', uuid, 'tagged-photos'] as const,
    queryFn: ({ signal }) => apiGet(`/contacts/${uuid}/tagged-photos`, TaggedPhotos, { signal }),
    staleTime: 60_000
  });

/** Someone (a contact) or something (text) tagged in a box on the photo. */
export const tagPhoto = mutation({
  fn: async (v: { photo: PhotoRef; box: TagBox; contact_uuid?: string; label?: string }) => {
    const { photo, ...rest } = v;
    return (await apiSend('POST', '/photo-tags', { ...photo, ...rest }, PhotoTagSaved)).tag;
  },
  invalidates: () => [['photo-tags'], ['contacts'], ['posts', 'gallery']]
});

export const removePhotoTag = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/photo-tags/${v.uuid}`),
  invalidates: () => [['photo-tags'], ['contacts'], ['posts', 'gallery']]
});

/** The tagged person's profile picture becomes the piece of the photo around their tag. */
export const profilePhotoFromTag = mutation({
  fn: async (v: { uuid: string }) =>
    (await apiSend('POST', `/photo-tags/${v.uuid}/profile-photo`, {}, ProfilePhotoFromTag)).photo,
  invalidates: () => [['contacts']]
});
