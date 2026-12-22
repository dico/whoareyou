import { infiniteQueryOptions, queryOptions, type InfiniteData } from '@tanstack/svelte-query';
import {
  PortalComments,
  PortalContacts,
  PortalGallery,
  PortalMe,
  PortalMessage,
  PortalNotificationPrefs,
  PortalPostCreated,
  PortalReaction,
  PortalTimeline,
  PortalTree,
  PortalWishCreated,
  PortalWishlists,
  type PortalNotificationPrefsInput,
  type PortalWishInput
} from '#contracts';
import { mutation } from '../mutations.ts';
import { portalGet, portalSend } from '../portal.ts';
import { queryClient } from '../query-client.ts';

// The family portal's reads and writes (routes/portal), all under ['portal'] and through the
// portal's own client (../portal.ts). Nothing here reaches the main app's API.

const PAGE = 20;
/** Every timeline (everyone's and each person's): a post can be in several, so writes refresh all. */
const TIMELINES = ['portal', 'timeline'] as const;
const person = (uuid: string) => `/contacts/${encodeURIComponent(uuid)}`;
const post = (uuid: string) => `/posts/${encodeURIComponent(uuid)}`;

/**
 * The signed-in guest and what they may do. Read again now and then (and on focus), so a
 * right the admin turns on or off reaches the menu without a reload.
 */
export const portalMeQuery = () =>
  queryOptions({
    queryKey: ['portal', 'me'] as const,
    queryFn: ({ signal }) => portalGet('/me', PortalMe, { signal }),
    staleTime: 60_000
  });

/** The wishlists the guest may see, their own first (see_wishlists, edit_own_wishes). */
export const portalWishlistsQuery = () =>
  queryOptions({
    queryKey: ['portal', 'wishlists'] as const,
    queryFn: ({ signal }) => portalGet('/wishlists', PortalWishlists, { signal })
  });

/** The family tree around the guest's people (see_tree). */
export const portalTreeQuery = () =>
  queryOptions({
    queryKey: ['portal', 'tree'] as const,
    queryFn: ({ signal }) => portalGet('/tree', PortalTree, { signal })
  });

const WISHLISTS = ['portal', 'wishlists'] as const;

/** A wish on the guest's own list, new (no id) or changed. */
export const savePortalWish = mutation({
  fn: async (v: { id?: number; values: PortalWishInput }) => {
    if (v.id === undefined) await portalSend('POST', '/wishes', v.values, PortalWishCreated);
    else await portalSend('PUT', `/wishes/${v.id}`, v.values, PortalMessage);
  },
  invalidates: () => [WISHLISTS],
  silent: true
});

export const deletePortalWish = mutation({
  fn: (v: { id: number }) => portalSend('DELETE', `/wishes/${v.id}`, undefined, PortalMessage),
  invalidates: () => [WISHLISTS]
});

/** The people the guest may see, by first name. */
export const portalContactsQuery = () =>
  queryOptions({
    queryKey: ['portal', 'contacts'] as const,
    queryFn: ({ signal }) => portalGet('/contacts', PortalContacts, { signal })
  });

/** The guest's e-mail choices. */
export const portalPrefsQuery = () =>
  queryOptions({
    queryKey: ['portal', 'prefs'] as const,
    queryFn: ({ signal }) => portalGet('/notification-prefs', PortalNotificationPrefs, { signal })
  });

/**
 * The posts about one person, or about everyone the guest may see (null), twenty at a time
 * (the API pages by offset).
 */
export const portalTimelineQuery = (contact: string | null) =>
  infiniteQueryOptions({
    queryKey: ['portal', 'timeline', contact ?? 'all'] as const,
    queryFn: ({ pageParam, signal }) =>
      portalGet(
        `${contact ? person(contact) : ''}/timeline?limit=${PAGE}&offset=${pageParam}`,
        PortalTimeline,
        { signal }
      ),
    initialPageParam: 0,
    getNextPageParam: (last, pages) =>
      last.hasMore ? pages.reduce((n, page) => n + page.posts.length, 0) : undefined
  });

/** The photos on a person's posts. */
export const portalGalleryQuery = (contact: string) =>
  queryOptions({
    queryKey: ['portal', 'gallery', contact] as const,
    queryFn: ({ signal }) => portalGet(`${person(contact)}/gallery`, PortalGallery, { signal })
  });

/** A post's comments, oldest first. */
export const portalCommentsQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['portal', 'comments', uuid] as const,
    queryFn: ({ signal }) => portalGet(`${post(uuid)}/comments`, PortalComments, { signal })
  });

export const savePortalPrefs = mutation({
  fn: (v: PortalNotificationPrefsInput) =>
    portalSend('PUT', '/notification-prefs', v, PortalMessage),
  invalidates: () => [['portal', 'prefs']],
  optimistic: {
    key: ['portal', 'prefs'],
    update: (data: PortalNotificationPrefs | undefined, v) =>
      data && { ...data, prefs: { ...data.prefs, ...v } }
  }
});

/**
 * A heart on a post, or off again; the answer (who has one now) is put on the post in every
 * timeline that holds it (everyone's and the person's).
 */
export const togglePortalReaction = mutation({
  fn: async (v: { uuid: string }) => {
    const answer = await portalSend('POST', `${post(v.uuid)}/reactions`, {}, PortalReaction);
    queryClient.setQueriesData<InfiniteData<PortalTimeline>>(
      { queryKey: TIMELINES },
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            posts: page.posts.map((p) =>
              p.uuid === v.uuid
                ? {
                    ...p,
                    reacted: answer.reacted,
                    reaction_count: answer.reaction_count,
                    reaction_names: answer.reaction_names
                  }
                : p
            )
          }))
        }
    );
  },
  invalidates: () => [TIMELINES]
});

export const addPortalComment = mutation({
  fn: (v: { uuid: string; body: string }) =>
    portalSend('POST', `${post(v.uuid)}/comments`, { body: v.body }),
  invalidates: (v) => [['portal', 'comments', v.uuid], TIMELINES],
  silent: true
});

export const deletePortalComment = mutation({
  fn: (v: { uuid: string; id: number }) => portalSend('DELETE', `${post(v.uuid)}/comments/${v.id}`),
  invalidates: (v) => [['portal', 'comments', v.uuid], TIMELINES]
});

/**
 * A guest's post about one of their people, then its photos (up to ten, in one request).
 * The text may be empty when there are photos.
 */
export const createPortalPost = mutation({
  fn: async (v: { contact: string; body: string; files: readonly File[] }) => {
    const { post: created } = await portalSend(
      'POST',
      '/posts',
      { body: v.body, contact_uuid: v.contact, has_media: v.files.length > 0 },
      PortalPostCreated
    );
    if (v.files.length) {
      const form = new FormData();
      for (const file of v.files) form.append('media', file);
      await portalSend('POST', `${post(created.uuid)}/media`, form, PortalMessage);
    }
  },
  invalidates: (v) => [TIMELINES, ['portal', 'gallery', v.contact]],
  silent: true
});

/** The text of the guest's own post. */
export const editPortalPost = mutation({
  fn: (v: { uuid: string; body: string }) =>
    portalSend('PUT', post(v.uuid), { body: v.body }, PortalMessage),
  invalidates: () => [TIMELINES],
  silent: true
});

export const deletePortalPost = mutation({
  fn: (v: { uuid: string }) => portalSend('DELETE', post(v.uuid), undefined, PortalMessage),
  invalidates: () => [TIMELINES, ['portal', 'gallery']]
});
