import { keepPreviousData, queryOptions } from '@tanstack/svelte-query';
import {
  AddressCreated,
  ContactCreated,
  ContactReport,
  ContactDirectory,
  ContactFieldSaved,
  ContactFieldTypes,
  ContactProfile,
  ContactUpdated,
  ProfilePhotoUploaded,
  type ContactFieldInput,
  type ContactPatch,
  type ContactReportQuery,
  type DirectoryPerson
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

/** Everyone you can see, with family, following and context (the person list). */
export const directoryQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'directory'] as const,
    queryFn: ({ signal }) => apiGet('/contacts/directory', ContactDirectory, { signal }),
    staleTime: 60_000
  });

/** One person's page. Under ['contacts'], so any change to people refreshes it. */
export const profileQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['contacts', uuid, 'profile'] as const,
    queryFn: ({ signal }) => apiGet(`/contacts/${uuid}/profile`, ContactProfile, { signal }),
    staleTime: 30_000
  });

/**
 * «Følg» / stop following a person (v1's favourite). Shown at once; family is
 * followed anyway, and members of a followed group stay followed.
 */
export const followPerson = mutation({
  fn: (v: { uuid: string; follow: boolean }) =>
    apiSend('PUT', `/contacts/${v.uuid}`, { is_favorite: v.follow }),
  invalidates: () => [['contacts']],
  optimistic: {
    key: directoryQuery().queryKey,
    update: (data: ContactDirectory | undefined, v) =>
      data && {
        ...data,
        people: data.people.map((p): DirectoryPerson =>
          p.uuid === v.uuid
            ? {
                ...p,
                is_favorite: v.follow,
                followed: v.follow || (p.followed && !p.is_favorite)
              }
            : p
        )
      }
  }
});

/**
 * Kontaktoversikt: the people who match the filters, with the columns asked for. A read sent
 * as POST (the filters are JSON). Under ['contacts'], so a saved cell refreshes it; the last
 * answer stays while a new filter or column loads.
 */
export const contactReportQuery = (request: ContactReportQuery) =>
  queryOptions({
    queryKey: ['contacts', 'report', request] as const,
    queryFn: () => apiSend('POST', '/reports/contacts', request, ContactReport),
    placeholderData: keepPreviousData,
    staleTime: 30_000
  });

/** Phone, e-mail, website … They seldom change. */
export const fieldTypesQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'field-types'] as const,
    queryFn: ({ signal }) => apiGet('/contacts/field-types/list', ContactFieldTypes, { signal }),
    staleTime: Infinity
  });

/**
 * The person a write is about: one who is there, or a new one made first from a name typed in
 * a picker («Legg til «Mormor»»). Answers with their uuid.
 */
export async function personFor(v: {
  person?: string;
  newPerson?: { first_name: string; last_name: string | null };
}): Promise<string> {
  if (v.person) return v.person;
  return (await apiSend('POST', '/contacts', v.newPerson, ContactCreated)).contact.uuid;
}

/** Saves a person's own fields: a new person when there is no uuid. Answers with the uuid. */
export const savePerson = mutation({
  fn: async (v: { uuid?: string; values: ContactPatch }): Promise<string> =>
    v.uuid
      ? (await apiSend('PUT', `/contacts/${v.uuid}`, v.values, ContactUpdated)).contact.uuid
      : (await apiSend('POST', '/contacts', v.values, ContactCreated)).contact.uuid,
  invalidates: () => [['contacts']],
  silent: true
});

/** Adds a contact field (fieldId missing) or changes one. */
export const saveField = mutation({
  fn: (v: { uuid: string; fieldId?: number; values: Partial<ContactFieldInput> }) =>
    v.fieldId === undefined
      ? apiSend('POST', `/contacts/${v.uuid}/fields`, v.values, ContactFieldSaved)
      : apiSend('PUT', `/contacts/${v.uuid}/fields/${v.fieldId}`, v.values, ContactFieldSaved),
  invalidates: () => [['contacts']],
  silent: true
});

export const removeField = mutation({
  fn: (v: { uuid: string; fieldId: number }) =>
    apiSend('DELETE', `/contacts/${v.uuid}/fields/${v.fieldId}`),
  invalidates: () => [['contacts']]
});

export type AddressValues = {
  street: string;
  postal_code: string | null;
  city: string | null;
  country: string | null;
};

/** The person's own part of a new address: its kind («Hytte»), moving in, main home or not. */
export type NewStay = {
  label?: string | null;
  moved_in_at?: string | null;
  is_primary?: boolean;
};

/**
 * Adds an address where the person lives (addressId missing), or changes one (the person
 * may be left out then). A change applies to everyone who lives there. Answers with the
 * address's id.
 */
export const saveAddress = mutation({
  fn: (
    v:
      | { uuid: string; addressId?: undefined; values: AddressValues; stay?: NewStay }
      | { uuid?: string; addressId: number; values: AddressValues }
  ) =>
    v.addressId === undefined
      ? apiSend(
          'POST',
          '/addresses',
          { contact_uuid: v.uuid, ...v.values, ...v.stay },
          AddressCreated
        ).then((r) => r.address.id)
      : apiSend('PUT', `/addresses/${v.addressId}`, v.values).then(() => v.addressId),
  invalidates: () => [['contacts'], ['addresses']],
  silent: true
});

/** The person lives at an address that is already there («Samme adresse som Ella»). */
export const shareAddress = mutation({
  fn: (v: { uuid: string; addressId: number; stay?: NewStay }) =>
    apiSend('POST', '/addresses/link', {
      contact_uuid: v.uuid,
      address_id: v.addressId,
      ...v.stay
    }),
  invalidates: () => [['contacts'], ['addresses']],
  silent: true
});

/**
 * The person has moved from the address (kept as a former address), moved back to a former
 * one, or the link is removed.
 */
export const leaveAddress = mutation({
  fn: (v: { uuid: string; addressId: number; how: 'moved' | 'back' | 'remove' }) =>
    v.how === 'remove'
      ? apiSend('DELETE', `/addresses/contact/${v.uuid}/${v.addressId}`)
      : apiSend(
          'PATCH',
          `/addresses/contact/${v.uuid}/${v.addressId}/${v.how === 'moved' ? 'move-out' : 'move-in'}`,
          {}
        ),
  invalidates: () => [['contacts'], ['addresses']]
});

/** A new picture of the person; the first one becomes their profile picture. */
export const uploadProfilePhoto = mutation({
  fn: async (v: { uuid: string; file: File }) => {
    const form = new FormData();
    form.append('photo', v.file);
    return (await apiSend('POST', `/contacts/${v.uuid}/photos`, form, ProfilePhotoUploaded)).photo;
  },
  invalidates: () => [['contacts']]
});

/** One of their pictures becomes the profile picture. */
export const setProfilePhoto = mutation({
  fn: (v: { uuid: string; photoId: number }) =>
    apiSend('PUT', `/contacts/${v.uuid}/photos/${v.photoId}/primary`),
  invalidates: () => [['contacts']]
});

export const deleteProfilePhoto = mutation({
  fn: (v: { uuid: string; photoId: number }) =>
    apiSend('DELETE', `/contacts/${v.uuid}/photos/${v.photoId}`),
  invalidates: () => [['contacts']]
});

/** The person goes to the bin (Innstillinger → Papirkurv), where it can be restored. */
export const deletePerson = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/contacts/${v.uuid}`),
  invalidates: () => [['contacts']]
});
