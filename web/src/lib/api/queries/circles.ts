// Circles (who may see a post): the ones you are in, for the composer, and all of them with
// their members, for the settings page (admins). Both under ['circles'], so a change on the
// settings page shows in the composer at once.
import { queryOptions } from '@tanstack/svelte-query';
import { CircleCandidates, CircleCreated, Circles, MyCircles, type CircleInput } from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

/** The circles you are in: who may see a post, besides everyone, the family and only you. */
export const myCirclesQuery = () =>
  queryOptions({
    queryKey: ['circles', 'mine'] as const,
    queryFn: ({ signal }) => apiGet('/circles/mine', MyCircles, { signal }),
    staleTime: 5 * 60_000
  });

/** Every circle with its members and posts (admins). */
export const circlesQuery = () =>
  queryOptions({
    queryKey: ['circles', 'all'] as const,
    queryFn: ({ signal }) => apiGet('/circles', Circles, { signal })
  });

/** The household members who can be put in a circle (admins). */
export const circleCandidatesQuery = () =>
  queryOptions({
    queryKey: ['circles', 'candidates'] as const,
    queryFn: ({ signal }) => apiGet('/auth/members', CircleCandidates, { signal }),
    staleTime: 60_000
  });

/** A new circle (no uuid) or a changed one. Who sees the circle's posts changes with it. */
export const saveCircle = mutation({
  fn: async (v: { uuid?: string; values: CircleInput }) => {
    if (v.uuid) {
      await apiSend('PUT', `/circles/${encodeURIComponent(v.uuid)}`, v.values);
      return;
    }
    await apiSend('POST', '/circles', v.values, CircleCreated);
  },
  invalidates: () => [['circles'], ['posts']],
  silent: true
});

/** Deleting a circle makes its posts «Bare meg» for the one who wrote them (v1). */
export const deleteCircle = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/circles/${encodeURIComponent(v.uuid)}`),
  invalidates: () => [['circles'], ['posts']]
});
