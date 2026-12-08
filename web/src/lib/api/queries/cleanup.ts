// Opprydding (admins): people who may be the same, the same address twice, family links that
// seem to be missing and relationships that do not add up. Everything is under
// ['contacts', 'cleanup'], so any change to people, relationships or addresses (here, on a
// person page or on another device) refreshes the lists.
import { queryOptions } from '@tanstack/svelte-query';
import {
  AddressDuplicates,
  AddressMerged,
  CleanupDone,
  ConsistencyIssues,
  DismissedDuplicates,
  DismissedSuggestions,
  FamilySuggestions,
  MergeReport,
  PeopleDuplicates,
  PostDuplicates,
  PostsMerged,
  SuggestionDone,
  type DuplicateDismissal,
  type SuggestionDismissal
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

const enc = encodeURIComponent;

export const peopleDuplicatesQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'people'] as const,
    queryFn: ({ signal }) => apiGet('/contacts/tools/duplicates', PeopleDuplicates, { signal })
  });

export const dismissedDuplicatesQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'people', 'dismissed'] as const,
    queryFn: ({ signal }) =>
      apiGet('/contacts/tools/dismissed-duplicates', DismissedDuplicates, { signal })
  });

/** What merging would do, asked fresh each time the sheet opens. */
export const mergePreviewQuery = (keep: string, merge: string) =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'merge', keep, merge] as const,
    queryFn: ({ signal }) =>
      apiGet(
        `/contacts/tools/merge-preview?keep_uuid=${enc(keep)}&merge_uuid=${enc(merge)}`,
        MergeReport,
        {
          signal
        }
      ),
    staleTime: 0,
    gcTime: 0
  });

export const addressDuplicatesQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'addresses'] as const,
    queryFn: ({ signal }) => apiGet('/addresses/duplicates', AddressDuplicates, { signal })
  });

export const familySuggestionsQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'family'] as const,
    queryFn: ({ signal }) => apiGet('/relationships/suggestions', FamilySuggestions, { signal })
  });

export const dismissedSuggestionsQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'family', 'dismissed'] as const,
    queryFn: ({ signal }) =>
      apiGet('/relationships/suggestions/dismissed', DismissedSuggestions, { signal })
  });

/** The same moment stored more than once. Under ['contacts'] too, so post events refresh it. */
export const postDuplicatesQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'posts'] as const,
    queryFn: ({ signal }) => apiGet('/posts/duplicates', PostDuplicates, { signal })
  });

export const consistencyQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'relations'] as const,
    queryFn: ({ signal }) => apiGet('/relationships/consistency', ConsistencyIssues, { signal })
  });

/** Everything about the one who goes is the other's now: most screens show some of it. */
export const mergePeople = mutation({
  fn: (v: { keep: string; merge: string }) =>
    apiSend(
      'POST',
      '/contacts/tools/merge',
      { keep_uuid: v.keep, merge_uuid: v.merge },
      MergeReport
    ),
  invalidates: () => [
    ['contacts'],
    ['relationships'],
    ['companies'],
    ['posts'],
    ['addresses'],
    ['gifts'],
    ['labels']
  ],
  silent: true
});

/** «Not the same person», or back in the list. */
export const setDuplicateAside = mutation({
  fn: (v: DuplicateDismissal & { restore?: boolean }) =>
    apiSend(
      'POST',
      v.restore ? '/contacts/tools/restore-duplicate' : '/contacts/tools/dismiss-duplicate',
      { contact1_uuid: v.contact1_uuid, contact2_uuid: v.contact2_uuid },
      CleanupDone
    ),
  invalidates: () => [['contacts', 'cleanup', 'people']]
});

export const mergeAddresses = mutation({
  fn: (v: { keep: number; merge: number[] }) =>
    apiSend('POST', '/addresses/merge', { keep_id: v.keep, merge_ids: v.merge }, AddressMerged),
  invalidates: () => [['contacts'], ['addresses']]
});

/** Each group named (by any of its posts) becomes its oldest post; the copies go to the bin. */
export const mergePosts = mutation({
  fn: (v: { uuids: string[] }) =>
    apiSend('POST', '/posts/duplicates/merge', { uuids: v.uuids }, PostsMerged),
  invalidates: () => [['posts'], ['contacts']]
});

/** A suggestion not wanted, or back in the list. */
export const setSuggestionAside = mutation({
  fn: (v: SuggestionDismissal & { restore?: boolean }) =>
    apiSend(
      'POST',
      v.restore ? '/relationships/suggestions/restore' : '/relationships/suggestions/dismiss',
      {
        contact1_uuid: v.contact1_uuid,
        contact2_uuid: v.contact2_uuid,
        suggested_type: v.suggested_type
      },
      SuggestionDone
    ),
  invalidates: () => [['contacts', 'cleanup', 'family']]
});

/** A suggestion accepted: «contact1 is contact2's type» (row: contact2 → contact1). */
export const acceptSuggestion = mutation({
  fn: (v: { contact1: string; contact2: string; type: string }) =>
    apiSend('POST', '/relationships', {
      contact_uuid: v.contact2,
      related_contact_uuid: v.contact1,
      type: v.type
    }),
  invalidates: () => [['contacts'], ['relationships']]
});

/** Turns a relationship around: «B is A's T» becomes «A is B's T». */
export const swapRelation = mutation({
  fn: (v: { id: number }) => apiSend('PUT', `/relationships/${v.id}`, { swap: true }),
  invalidates: () => [['contacts'], ['relationships']]
});
