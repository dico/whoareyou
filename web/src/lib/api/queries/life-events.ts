// Life events (v1's /api/life-events): what happened in someone's life. The person page
// gets them with the profile (['contacts']), so every change refreshes that.
import { queryOptions } from '@tanstack/svelte-query';
import { LifeEventTypes } from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

/** The kinds (married, moved …), the family's own included. They seldom change. */
export const lifeEventTypesQuery = () =>
  queryOptions({
    queryKey: ['life-events', 'types'] as const,
    queryFn: ({ signal }) => apiGet('/life-events/types', LifeEventTypes, { signal }),
    staleTime: Infinity
  });

export type LifeEventValues = {
  event_type_id: number;
  /** YYYY-MM-DD */
  event_date: string;
  description: string | null;
  remind_annually: boolean;
  /** The others it is about. */
  linked_contact_uuids: string[];
};

/** A new life event for the person (no uuid), or a change to one. */
export const saveLifeEvent = mutation({
  fn: (v: { contact: string; uuid?: string; values: LifeEventValues }) =>
    v.uuid
      ? apiSend('PUT', `/life-events/${v.uuid}`, v.values)
      : apiSend('POST', '/life-events', { contact_uuid: v.contact, ...v.values }),
  invalidates: () => [['contacts']],
  silent: true
});

export const deleteLifeEvent = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/life-events/${v.uuid}`),
  invalidates: () => [['contacts']]
});
