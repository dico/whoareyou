import { infiniteQueryOptions, queryOptions } from '@tanstack/svelte-query';
import {
  CommentCreated,
  Gallery,
  LinkPreviewFound,
  MediaAdded,
  MediaRotated,
  MemoryDay,
  PhotoMap,
  PostComments,
  PostCreated,
  PostGroupMembers,
  PostView,
  TimelinePage,
  type LinkPreview,
  type PostVisibility,
  type TimelineScope
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

/** Which posts a timeline shows: all, a person's (their page) or a group's (its page). */
export type TimelineFilter = { contact?: string | null; group?: string | null };

/**
 * The timeline, newest first, a page at a time. «Nære» is decided by the backend.
 * Under ['posts'], so a post from another device refreshes every loaded page.
 */
export const timelineQuery = (scope: TimelineScope, filter: TimelineFilter = {}) =>
  infiniteQueryOptions({
    queryKey: ['posts', 'timeline', scope, filter.contact ?? null, filter.group ?? null] as const,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ scope, limit: '20' });
      if (filter.contact) params.set('contact', filter.contact);
      if (filter.group) params.set('group', filter.group);
      if (pageParam) params.set('cursor', pageParam);
      return apiGet(`/posts/timeline?${params}`, TimelinePage, { signal });
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    staleTime: 30_000
  });

/** Posts from `date` (YYYY-MM-DD) in earlier years, or the week around it, with the highlight. */
export const memoriesQuery = (date: string, days: 1 | 7 = 1) =>
  queryOptions({
    queryKey: ['posts', 'memories', date, days] as const,
    queryFn: ({ signal }) =>
      apiGet(`/posts/memories/day?date=${date}&days=${days}`, MemoryDay, { signal }),
    staleTime: 60_000
  });

/** Every photo on posts about or tagging a person (their Bilder tab). */
export const galleryQuery = (contact: string) =>
  queryOptions({
    queryKey: ['posts', 'gallery', contact] as const,
    queryFn: ({ signal }) =>
      apiGet(`/posts/gallery?videos=1&contact=${encodeURIComponent(contact)}`, Gallery, { signal }),
    staleTime: 60_000
  });

/** Photos with a position from the file, on posts you can see (the map's photo layer). */
export const photoMapQuery = () =>
  queryOptions({
    queryKey: ['posts', 'map'] as const,
    queryFn: ({ signal }) => apiGet('/posts/map', PhotoMap, { signal }),
    staleTime: 60_000
  });

/** One post as the timeline shows it (a photo on the map opens its post). */
export const postViewQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['posts', 'view', uuid] as const,
    queryFn: ({ signal }) =>
      apiGet(`/posts/${encodeURIComponent(uuid)}/view`, PostView, { signal }),
    staleTime: 30_000
  });

/** «Medlemmer på den tiden»: who was in a group tagged on a post, on the post's day. */
export const postGroupMembersQuery = (post: string, group: string) =>
  queryOptions({
    queryKey: ['posts', 'group-members', post, group] as const,
    queryFn: ({ signal }) =>
      apiGet(
        `/posts/${encodeURIComponent(post)}/groups/${encodeURIComponent(group)}/members`,
        PostGroupMembers,
        { signal }
      ),
    staleTime: 60_000
  });

/**
 * The card for a link in the composer's text (v1's scraper). Not under ['posts']: a page
 * does not change because a post did, so it is fetched once per address.
 */
export const linkPreviewQuery = (url: string) =>
  queryOptions({
    queryKey: ['link-preview', url] as const,
    queryFn: ({ signal }) =>
      apiGet(`/posts/link-preview?url=${encodeURIComponent(url)}`, LinkPreviewFound, { signal }),
    staleTime: Infinity,
    retry: false
  });

/** What the composer sends (POST /api/posts, see PostInput). */
export type NewPost = {
  body: string;
  about_contact_uuid?: string;
  /** The group the post is in (written from its page). */
  company_uuid?: string;
  contact_uuids?: string[];
  /** Groups tagged as groups, not their members. */
  group_uuids?: string[];
  place?: string | null;
  visibility?: PostVisibility;
  circle_uuid?: string;
  /** The day it happened (YYYY-MM-DD); left out for now. */
  post_date?: string;
  /** Hidden unless sensitive content is on. */
  is_sensitive?: boolean;
  /** The card for the first link in the text, as the composer showed it. */
  link_preview?: LinkPreview;
};

/**
 * Shares a post, then its photos (v1's two steps). Without a day picked, the post gets the
 * day the photos were taken (v1). When only the photos fail, the post is there and
 * `photosError` says why, so the composer can tell without losing the text; a post with no
 * text would be empty, so it is taken back and the error thrown (v1).
 */
export const sharePost = mutation({
  fn: async (v: { post: NewPost; files: File[] }) => {
    const { post } = await apiSend('POST', '/posts', v.post, PostCreated);
    let photosError: string | null = null;
    if (v.files.length) {
      const form = new FormData();
      for (const file of v.files) form.append('media', file);
      let added: MediaAdded | null = null;
      try {
        added = await apiSend('POST', `/posts/${post.uuid}/media`, form, MediaAdded);
      } catch (error) {
        photosError = error instanceof Error ? error.message : String(error);
        if (!v.post.body.trim()) {
          await apiSend('DELETE', `/posts/${post.uuid}`).catch(() => undefined);
          throw new Error(photosError, { cause: error });
        }
      }
      if (added?.suggestedDate && !v.post.post_date) {
        // The day stays today if this fails: nothing is lost
        await apiSend('PUT', `/posts/${post.uuid}`, { post_date: added.suggestedDate }).catch(
          () => undefined
        );
      }
    }
    return { uuid: post.uuid, photosError };
  },
  invalidates: () => [['posts'], ['contacts']],
  silent: true
});

/**
 * What can change on a post (PUT /api/posts/:uuid, see PostPatch): only what is sent. Null
 * clears who or which group it is about (back to the timeline) and the link card.
 */
export type PostChange = {
  body?: string;
  post_date?: string;
  about_contact_uuid?: string | null;
  company_uuid?: string | null;
  contact_uuids?: string[];
  group_uuids?: string[];
  place?: string | null;
  visibility?: PostVisibility;
  circle_uuid?: string | null;
  is_sensitive?: boolean;
  link_preview?: LinkPreview | null;
};

/** One change at once (who sees it, where it is): moved, or back with «Angre». */
export const changePost = mutation({
  fn: (v: { uuid: string; change: PostChange }) =>
    apiSend('PUT', `/posts/${encodeURIComponent(v.uuid)}`, v.change),
  invalidates: () => [['posts'], ['contacts'], ['groups']]
});

/**
 * «Lagre» in the composer's edit mode: the text and settings, then the photos and files taken
 * away, then the new ones (v1's steps). When only the new files fail, the post is saved and
 * `photosError` says why.
 */
export const savePost = mutation({
  fn: async (v: { uuid: string; change: PostChange; removed: number[]; files: File[] }) => {
    const uuid = encodeURIComponent(v.uuid);
    await apiSend('PUT', `/posts/${uuid}`, v.change);
    for (const id of v.removed) await apiSend('DELETE', `/posts/${uuid}/media/${id}`);
    let photosError: string | null = null;
    if (v.files.length) {
      const form = new FormData();
      for (const file of v.files) form.append('media', file);
      try {
        await apiSend('POST', `/posts/${uuid}/media`, form, MediaAdded);
      } catch (error) {
        photosError = error instanceof Error ? error.message : String(error);
      }
    }
    return { photosError };
  },
  invalidates: () => [['posts'], ['contacts'], ['groups']],
  silent: true
});

/** A photo turned 90° clockwise; it gets new file names, so the new picture shows at once. */
export const rotatePhoto = mutation({
  fn: (v: { uuid: string; media: number }) =>
    apiSend(
      'POST',
      `/posts/${encodeURIComponent(v.uuid)}/media/${v.media}/rotate`,
      {},
      MediaRotated
    ),
  invalidates: () => [['posts']]
});

/** A post's comments, oldest first. Under ['posts'], so a comment from elsewhere shows up. */
export const commentsQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['posts', 'comments', uuid] as const,
    queryFn: ({ signal }) =>
      apiGet(`/posts/${encodeURIComponent(uuid)}/comments`, PostComments, { signal }),
    staleTime: 30_000
  });

/** A comment; the count on the card and the list both follow. */
export const addComment = mutation({
  fn: (v: { uuid: string; body: string }) =>
    apiSend(
      'POST',
      `/posts/${encodeURIComponent(v.uuid)}/comments`,
      { body: v.body },
      CommentCreated
    ),
  invalidates: () => [['posts']],
  silent: true
});

/** One's own comment (or anyone's, for an admin). */
export const deleteComment = mutation({
  fn: (v: { uuid: string; id: number }) =>
    apiSend('DELETE', `/posts/${encodeURIComponent(v.uuid)}/comments/${v.id}`),
  invalidates: () => [['posts']]
});

/** «Lik» / stop liking. */
export const toggleReaction = mutation({
  fn: (v: { uuid: string }) => apiSend('POST', `/posts/${v.uuid}/reactions`, {}),
  invalidates: () => [['posts']]
});

/** To the bin (v1 can restore it). */
export const deletePost = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/posts/${v.uuid}`),
  invalidates: () => [['posts'], ['contacts']]
});

/** «Ikke vis igjen» on a memory, for you only; `hidden: false` takes it back. */
export const hideMemory = mutation({
  fn: (v: { uuid: string; hidden: boolean }) =>
    apiSend(v.hidden ? 'POST' : 'DELETE', `/posts/${v.uuid}/hide-memory`),
  invalidates: () => [['posts', 'memories']]
});
