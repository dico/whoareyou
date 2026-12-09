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
  DismissedGroupDuplicates,
  DismissedSuggestions,
  FamilySuggestions,
  GroupDuplicates,
  GroupMergeReport,
  MergeReport,
  PeopleDuplicates,
  PostDuplicateDetail,
  PostDuplicates,
  PostsMerged,
  RelationshipCreated,
  SuggestionDone,
  type DuplicateDismissal,
  type FamilySuggestion,
  type GroupDuplicateDismissal,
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

/** One group, its copies side by side and what merging will do, asked fresh each time the sheet opens. */
export const postDuplicateQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'posts', 'group', uuid] as const,
    queryFn: ({ signal }) =>
      apiGet(`/posts/duplicates/${enc(uuid)}`, PostDuplicateDetail, { signal }),
    staleTime: 0,
    gcTime: 0
  });

/** Groups with the same name. Under ['contacts'] too, so group events refresh it. */
export const groupDuplicatesQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'groups'] as const,
    queryFn: ({ signal }) => apiGet('/companies/tools/duplicates', GroupDuplicates, { signal })
  });

export const dismissedGroupDuplicatesQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'groups', 'dismissed'] as const,
    queryFn: ({ signal }) =>
      apiGet('/companies/tools/dismissed-duplicates', DismissedGroupDuplicates, { signal })
  });

/** What merging two groups would do, asked fresh each time the sheet opens or the choice changes. */
export const groupMergePreviewQuery = (keep: string, merge: string) =>
  queryOptions({
    queryKey: ['contacts', 'cleanup', 'groupMerge', keep, merge] as const,
    queryFn: ({ signal }) =>
      apiGet(
        `/companies/tools/merge-preview?keep_uuid=${enc(keep)}&merge_uuid=${enc(merge)}`,
        GroupMergeReport,
        { signal }
      ),
    staleTime: 0,
    gcTime: 0
  });

/** The one that goes is gone from lists, pages, posts and gift plans. */
export const mergeGroups = mutation({
  fn: (v: { keep: string; merge: string }) =>
    apiSend(
      'POST',
      '/companies/tools/merge',
      { keep_uuid: v.keep, merge_uuid: v.merge },
      GroupMergeReport
    ),
  invalidates: () => [['contacts'], ['companies'], ['posts'], ['gifts']],
  silent: true
});

/** «Not the same group», or back in the list. */
export const setGroupDuplicateAside = mutation({
  fn: (v: GroupDuplicateDismissal & { restore?: boolean }) =>
    apiSend(
      'POST',
      v.restore ? '/companies/tools/restore-duplicate' : '/companies/tools/dismiss-duplicate',
      { group1_uuid: v.group1_uuid, group2_uuid: v.group2_uuid },
      CleanupDone
    ),
  invalidates: () => [['contacts', 'cleanup', 'groups']]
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

type Pair = { contact1: string; contact2: string };

/** The suggestions without those about this pair (either way round), or without this one. */
function without(data: FamilySuggestions | undefined, pair: Pair, type?: string) {
  const same = (s: FamilySuggestion) =>
    ((s.contact1.uuid === pair.contact1 && s.contact2.uuid === pair.contact2) ||
      (s.contact1.uuid === pair.contact2 && s.contact2.uuid === pair.contact1)) &&
    (type === undefined || s.suggested_type === type);
  return data && { ...data, suggestions: data.suggestions.filter((s) => !same(s)) };
}

/** A suggestion not wanted («Nei»), or back in the list. Gone from the list at once. */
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
  invalidates: () => [['contacts', 'cleanup', 'family']],
  optimistic: {
    key: familySuggestionsQuery().queryKey,
    update: (data: FamilySuggestions | undefined, v) =>
      v.restore
        ? data
        : without(data, { contact1: v.contact1_uuid, contact2: v.contact2_uuid }, v.suggested_type)
  }
});

/**
 * A suggestion accepted («Ja»): «contact1 is contact2's type» (row: contact2 → contact1), or
 * with `inverse` «contact1 is contact2's inverse of type» (row: contact1 → contact2). Every
 * suggestion about the pair leaves the list at once; the answer has the id, for «Angre».
 */
export const acceptSuggestion = mutation({
  fn: (v: Pair & { type: string; inverse?: boolean }) =>
    apiSend(
      'POST',
      '/relationships',
      {
        contact_uuid: v.inverse ? v.contact1 : v.contact2,
        related_contact_uuid: v.inverse ? v.contact2 : v.contact1,
        type: v.type
      },
      RelationshipCreated
    ),
  invalidates: () => [['contacts'], ['relationships']],
  optimistic: {
    key: familySuggestionsQuery().queryKey,
    update: (data: FamilySuggestions | undefined, v) => without(data, v)
  }
});

/** Turns a relationship around: «B is A's T» becomes «A is B's T». */
export const swapRelation = mutation({
  fn: (v: { id: number }) => apiSend('PUT', `/relationships/${v.id}`, { swap: true }),
  invalidates: () => [['contacts'], ['relationships']]
});
