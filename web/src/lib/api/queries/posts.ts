import { infiniteQueryOptions, queryOptions } from '@tanstack/svelte-query';
import {
  Gallery,
  MemoryDay,
  PhotoMap,
  PostCreated,
  PostView,
  TimelinePage,
  type TimelineScope
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

/**
 * The timeline, newest first, a page at a time. «Nære» is decided by the backend.
 * Under ['posts'], so a post from another device refreshes every loaded page.
 */
export const timelineQuery = (scope: TimelineScope, contact: string | null = null) =>
  infiniteQueryOptions({
    queryKey: ['posts', 'timeline', scope, contact] as const,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ scope, limit: '20' });
      if (contact) params.set('contact', contact);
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
      apiGet(`/posts/gallery?contact=${encodeURIComponent(contact)}`, Gallery, { signal }),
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

/** What the composer sends (POST /api/posts, see PostInput). */
export type NewPost = {
  body: string;
  about_contact_uuid?: string;
  contact_uuids?: string[];
  place?: string | null;
  visibility?: 'shared' | 'private';
};

/**
 * Shares a post, then its photos (v1's two steps). When only the photos fail, the post
 * is there and `photosError` says why, so the composer can tell without losing the text.
 */
export const sharePost = mutation({
  fn: async (v: { post: NewPost; files: File[] }) => {
    const { post } = await apiSend('POST', '/posts', v.post, PostCreated);
    let photosError: string | null = null;
    if (v.files.length) {
      const form = new FormData();
      for (const file of v.files) form.append('media', file);
      try {
        await apiSend('POST', `/posts/${post.uuid}/media`, form);
      } catch (error) {
        photosError = error instanceof Error ? error.message : String(error);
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
