// An address's own page (/addresses/<id>): who lives and lived there, and their moving dates.
// Under ['contacts'], so a change to a person (a name, a picture) refreshes it, as does
// address.changed (realtime sends ['contacts'] and ['addresses']).
import { queryOptions } from '@tanstack/svelte-query';
import { AddressDetail, AddressSearch } from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';
import { personFor } from './contacts.ts';

export const addressQuery = (id: number) =>
  queryOptions({
    queryKey: ['contacts', 'address', id] as const,
    queryFn: ({ signal }) => apiGet(`/addresses/${id}`, AddressDetail, { signal }),
    staleTime: 30_000
  });

/** Where people you can see live, by street, town or a name («Samme adresse som …»). */
export const addressSearchQuery = (q: string) =>
  queryOptions({
    queryKey: ['contacts', 'address-search', q] as const,
    queryFn: ({ signal }) =>
      apiGet(`/addresses/search?q=${encodeURIComponent(q)}`, AddressSearch, { signal }),
    enabled: q.trim().length >= 2,
    staleTime: 30_000
  });

export type StayDates = {
  /** YYYY-MM-DD, or null when it is not known. */
  moved_in_at: string | null;
  /** YYYY-MM-DD, or null while they live there. */
  moved_out_at: string | null;
};

/**
 * Someone lives (or lived) at the address: a person who is there, or a new one made first.
 * Answers with the person's uuid.
 */
export const addResident = mutation({
  fn: async (v: {
    addressId: number;
    person?: string;
    newPerson?: { first_name: string; last_name: string | null };
    dates: StayDates;
  }): Promise<string> => {
    const uuid = await personFor(v);
    await apiSend('POST', '/addresses/link', {
      contact_uuid: uuid,
      address_id: v.addressId,
      ...v.dates
    });
    return uuid;
  },
  invalidates: () => [['contacts'], ['addresses']],
  silent: true
});

/**
 * One person's stay at the address (`linkId`): when they moved in and out, its kind
 * (`label`: «Hytte»), and `is_primary` to make it their main home.
 */
export const saveStay = mutation({
  fn: (v: {
    linkId: number;
    dates: Partial<StayDates> & { label?: string | null; is_primary?: true };
  }) => apiSend('PATCH', `/addresses/residents/${v.linkId}`, v.dates),
  invalidates: () => [['contacts'], ['addresses']],
  silent: true
});
