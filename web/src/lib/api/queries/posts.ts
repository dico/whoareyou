import { infiniteQueryOptions, queryOptions } from '@tanstack/svelte-query';
import {
  Gallery,
  LinkPreviewFound,
  MediaAdded,
  MemoryDay,
  PhotoMap,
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
