// Life events (v1's /api/life-events): what happened in someone's life. The person page
// gets them with the profile (['contacts']), so every change refreshes that.
import { queryOptions } from '@tanstack/svelte-query';
import { LifeEventTypes } from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';
import { personFor } from './contacts.ts';
import type { NewPerson } from './relationships.ts';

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

/**
 * A new life event for the person (no uuid), or a change to one. The person may be new, made
 * first from a name (the + sheet). Answers with the person's uuid.
 */
export const saveLifeEvent = mutation({
  fn: async (v: {
    contact?: string;
    newPerson?: NewPerson;
    uuid?: string;
    values: LifeEventValues;
  }): Promise<string> => {
    if (v.uuid) {
      await apiSend('PUT', `/life-events/${v.uuid}`, v.values);
      return v.contact ?? '';
    }
    const contact = await personFor({ person: v.contact, newPerson: v.newPerson });
    await apiSend('POST', '/life-events', { contact_uuid: contact, ...v.values });
    return contact;
  },
  invalidates: () => [['contacts']],
  silent: true
});

export const deleteLifeEvent = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/life-events/${v.uuid}`),
  invalidates: () => [['contacts']]
});
