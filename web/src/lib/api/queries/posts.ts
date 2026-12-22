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
import { ApiError, apiGet, apiSend, isNetworkError, retrying } from '../client.ts';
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
  /** Photos or files follow: sent when there is no text, which the server refuses otherwise. */
  has_media?: boolean;
};

/**
 * The day the photos were taken, worked out as the server does for one upload (v1): the day
 * more than half of them share, otherwise the middle one; none when that is today.
 */
export function photosDay(days: readonly string[], today: string): string | null {
  if (!days.length) return null;
  const counts = new Map<string, number>();
  for (const day of days) counts.set(day, (counts.get(day) ?? 0) + 1);
  const [top, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  const day = count > days.length / 2 ? top : ([...days].sort()[Math.floor(days.length / 2)] ?? '');
  return day && day !== today ? day : null;
}

/** Keys that make a share safe to send again (Idempotency-Key): the post's, and each file's. */
export type ShareKeys = { post: string; file: (file: File) => string };

/** How far the files have come: the one being sent now, of how many. */
export type Progress = (at: number, count: number) => void;

/**
 * Sends the files one at a time, each tried again when it gets no answer, under its own key
 * (so one that did arrive is not added twice). Stops at the first that still gets no answer:
 * `unsent` counts it and those after it. A file the server refuses is passed over, and the
 * first such error is `refused`.
 */
async function sendFiles(
  uuid: string,
  files: readonly File[],
  keyOf: ((file: File) => string) | undefined,
  progress: Progress | undefined
) {
  const days: string[] = [];
  let sent = 0;
  let refused: unknown = null;
  for (const [i, file] of files.entries()) {
    progress?.(i + 1, files.length);
    const form = new FormData();
    form.append('media', file);
    try {
      const added = await retrying(() =>
        apiSend(
          'POST',
          `/posts/${encodeURIComponent(uuid)}/media`,
          form,
          MediaAdded,
          keyOf ? { idempotencyKey: keyOf(file) } : {}
        )
      );
      sent++;
      for (const m of added.media) if (m.taken_at) days.push(m.taken_at);
    } catch (error) {
      if (isNetworkError(error)) return { days, sent, refused, unsent: files.length - i, error };
      refused ??= error;
    }
  }
  return { days, sent, refused, unsent: 0, error: null };
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Sharing stopped part way, after the post was made: `missing` of the `count` files did not
 * get through (no answer, even after trying again). `takenBack` when the post had no text and
 * none of its files came, so it was taken away again (then nothing is shared).
 */
export class ShareStopped extends Error {
  readonly missing: number;
  readonly count: number;
  readonly takenBack: boolean;

  constructor(missing: number, count: number, takenBack: boolean, cause: unknown) {
    super(messageOf(cause), { cause });
    this.name = 'ShareStopped';
    this.missing = missing;
    this.count = count;
    this.takenBack = takenBack;
  }
}

/**
 * Shares a post, then its photos and files one at a time (v1 sent them all in one request,
 * which a weak connection on a phone often lost). Each step is tried again when it gets no
 * answer, with a key (`keys`) so the server does not make it twice; the same keys on «Prøv
 * igjen» go on from where it stopped. Without a day picked, the post gets the day the photos
 * were taken (v1).
 * When files do not get through, ShareStopped says how many; a post with no text and no file
 * would be empty, so it is taken back (v1). A file the server refuses does not stop the rest:
 * the post is there and `photosError` is why (the error, for errorText).
 */
export const sharePost = mutation({
  fn: async (v: { post: NewPost; files: File[]; keys: ShareKeys; progress?: Progress }) => {
    const { post } = await retrying(() =>
      apiSend('POST', '/posts', v.post, PostCreated, { idempotencyKey: v.keys.post })
    );
    if (!v.files.length) return { uuid: post.uuid, photosError: null as unknown };
    const { days, sent, refused, unsent, error } = await sendFiles(
      post.uuid,
      v.files,
      v.keys.file,
      v.progress
    );
    const empty = !v.post.body.trim() && sent === 0;
    if (empty) {
      await apiSend('DELETE', `/posts/${encodeURIComponent(post.uuid)}`).catch(() => undefined);
      throw new ShareStopped(unsent, v.files.length, true, error ?? refused);
    }
    const day = v.post.post_date ? null : photosDay(days, new Date().toISOString().slice(0, 10));
    if (day) {
      // The day stays today if this fails: nothing is lost
      await apiSend('PUT', `/posts/${encodeURIComponent(post.uuid)}`, { post_date: day }).catch(
        () => undefined
      );
    }
    if (unsent) throw new ShareStopped(unsent, v.files.length, false, error);
    return { uuid: post.uuid, photosError: refused };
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
 * away, then the new ones one at a time, each tried again when it gets no answer under its
 * own key (`keyOf`). When only the new files fail, the post is saved and `photosError` is why.
 */
export const savePost = mutation({
  fn: async (v: {
    uuid: string;
    change: PostChange;
    removed: number[];
    files: File[];
    keyOf?: (file: File) => string;
    progress?: Progress;
  }) => {
    const uuid = encodeURIComponent(v.uuid);
    // The same change twice is the same post, so it may be sent again
    await retrying(() => apiSend('PUT', `/posts/${uuid}`, v.change));
    for (const id of v.removed) {
      // Already gone (a «Prøv igjen» after it was taken away): as good as done
      await apiSend('DELETE', `/posts/${uuid}/media/${id}`).catch((error: unknown) => {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      });
    }
    if (!v.files.length) return { photosError: null as unknown };
    const { refused, error } = await sendFiles(v.uuid, v.files, v.keyOf, v.progress);
    const failed = error ?? refused;
    return { photosError: failed };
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
