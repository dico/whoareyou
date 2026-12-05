import { queryOptions } from '@tanstack/svelte-query';
import { ContactCreated, RelationshipGraph, RelationshipTypes } from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

/**
 * Everyone you can see and every relationship between them, for the tree.
 * Under ['contacts'], so any change to people or relationships refreshes it.
 */
export const graphQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'graph'] as const,
    queryFn: ({ signal }) => apiGet('/relationships/graph', RelationshipGraph, { signal }),
    staleTime: 60_000
  });

/** The kinds of relationship (parent, partner, colleague …). They seldom change. */
export const relationshipTypesQuery = () =>
  queryOptions({
    queryKey: ['relationships', 'types'] as const,
    queryFn: ({ signal }) => apiGet('/relationships/types', RelationshipTypes, { signal }),
    staleTime: Infinity
  });

/** A stored relationship: `related` is `contact`'s `type`. */
export type RelationshipRow = { contact: string; related: string; type: string };

export type NewPerson = { first_name: string; last_name: string | null };

/**
 * Adds a relative: an existing person (`person`) or a new one made first
 * (`newPerson`). `rows` builds the relationships from the relative's uuid,
 * so a child can get both parents in one go.
 */
export const addRelative = mutation({
  fn: async (v: {
    person?: string;
    newPerson?: NewPerson;
    rows: (relative: string) => RelationshipRow[];
  }) => {
    const relative =
      v.person ?? (await apiSend('POST', '/contacts', v.newPerson, ContactCreated)).contact.uuid;
    for (const row of v.rows(relative)) {
      await apiSend('POST', '/relationships', {
        contact_uuid: row.contact,
        related_contact_uuid: row.related,
        type: row.type
      });
    }
    return relative;
  },
  invalidates: () => [['contacts']],
  silent: true
});

/** Changes the kind of a relationship; `swap` turns its direction around. */
export const updateRelation = mutation({
  fn: (v: { id: number; type: string; swap: boolean }) =>
    apiSend('PUT', `/relationships/${v.id}`, { type: v.type, swap: v.swap }),
  invalidates: () => [['contacts']],
  silent: true
});

export const removeRelation = mutation({
  fn: (v: { id: number }) => apiSend('DELETE', `/relationships/${v.id}`),
  invalidates: () => [['contacts']]
});
