import { queryOptions } from '@tanstack/svelte-query';
import {
  AddressMap,
  ContactCreated,
  GroupCreated,
  GroupDateCreated,
  GroupDirectory,
  GroupLogoSaved,
  GroupPage,
  type GroupDateInput,
  GroupMemberHistory,
  type GroupPatch
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';
import type { NewPerson } from './relationships.ts';

// Groups and the map show people, so their queries live under ['contacts']: any change to
// people, relationships, addresses or groups (group.changed) refreshes them.

/** Every group, with its path, members and your family in it (the group list). */
export const groupDirectoryQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'groups'] as const,
    queryFn: ({ signal }) => apiGet('/companies/directory', GroupDirectory, { signal }),
    staleTime: 60_000
  });

/** One group's page: members, children with their parents, the rest. */
export const groupPageQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['contacts', 'groups', uuid] as const,
    queryFn: ({ signal }) => apiGet(`/companies/${uuid}/page`, GroupPage, { signal }),
    staleTime: 30_000
  });

/** Addresses with coordinates and who lives there (the map). */
export const addressMapQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'map'] as const,
/** Everyone who is or was in a group, with when (the composer's «Merk medlemmer»). */
export const groupMemberHistoryQuery = (uuid: string) =>
  queryOptions({
    queryKey: ['contacts', 'groups', uuid, 'history'] as const,
    queryFn: ({ signal }) =>
      apiGet(`/companies/${uuid}/member-history`, GroupMemberHistory, { signal }),
    staleTime: 30_000
  });

    queryFn: ({ signal }) => apiGet('/addresses/map', AddressMap, { signal }),
    staleTime: 60_000
  });

const putFollow = (v: { uuid: string; follow: boolean }) =>
  apiSend('PUT', `/companies/${v.uuid}`, { is_followed: v.follow });

/** «Følg» a group from the list: shown at once. Its members count as close. */
export const followGroup = mutation({
  fn: putFollow,
  invalidates: () => [['contacts']],
  optimistic: {
    key: groupDirectoryQuery().queryKey,
    update: (data: GroupDirectory | undefined, v) =>
      data && {
        groups: data.groups.map((g) => (g.uuid === v.uuid ? { ...g, is_followed: v.follow } : g))
      }
  }
});

/** «Følg» from the group's own page: shown at once there. */
export const followThisGroup = (uuid: string) =>
  mutation({
    fn: putFollow,
    invalidates: () => [['contacts']],
    optimistic: {
      key: groupPageQuery(uuid).queryKey,
      update: (data: GroupPage | undefined, v) =>
        data && { ...data, group: { ...data.group, is_followed: v.follow } }
    }
  });

/** Saves a group: a new one when there is no uuid. Answers with the uuid. */
export const saveGroup = mutation({
  fn: async (v: { uuid?: string; values: GroupPatch }): Promise<string> => {
    if (v.uuid) {
      await apiSend('PUT', `/companies/${v.uuid}`, v.values);
      return v.uuid;
    }
    return (await apiSend('POST', '/companies', v.values, GroupCreated)).company.uuid;
  },
  invalidates: () => [['contacts']],
  silent: true
});

/** A new logo for the group (fitted in ImageCropper first). */
export const uploadGroupLogo = mutation({
  fn: async (v: { uuid: string; file: File }) => {
    const form = new FormData();
    form.append('logo', v.file);
    return (await apiSend('POST', `/companies/${v.uuid}/logo`, form, GroupLogoSaved)).logo_path;
  },
  invalidates: () => [['contacts']]
});

export const deleteGroup = mutation({
  fn: (v: { uuid: string }) => apiSend('DELETE', `/companies/${v.uuid}`),
  invalidates: () => [['contacts']]
});

/** Adds someone to a group: a person who is there, or a new one made first. */
export const addMember = mutation({
  fn: async (v: {
    group: string;
    person?: string;
    newPerson?: NewPerson;
    title: string | null;
  }): Promise<string> => {
    const uuid =
      v.person ?? (await apiSend('POST', '/contacts', v.newPerson, ContactCreated)).contact.uuid;
    await apiSend('POST', `/companies/${v.group}/employees`, {
      contact_uuid: uuid,
      title: v.title
    });
    return uuid;
  },
  invalidates: () => [['contacts']],
  silent: true
});

/** No longer a member from today: kept as a former member, as in v1. */
export const endMembership = mutation({
  fn: (v: { linkId: number; today: string }) =>
    apiSend('PUT', `/companies/employees/${v.linkId}`, { end_date: v.today }),
  invalidates: () => [['contacts']]
});

/** Saves a date of the group's own («Juleavslutning»): a new one when there is no id. */
export const saveGroupDate = mutation({
  fn: async (v: { group: string; id?: number; values: GroupDateInput }): Promise<void> => {
    if (v.id) await apiSend('PUT', `/companies/dates/${v.id}`, v.values);
    else await apiSend('POST', `/companies/${v.group}/dates`, v.values, GroupDateCreated);
  },
  invalidates: () => [['contacts']],
  silent: true
});

export const deleteGroupDate = mutation({
  fn: (v: { id: number }) => apiSend('DELETE', `/companies/dates/${v.id}`),
  invalidates: () => [['contacts']]
});
