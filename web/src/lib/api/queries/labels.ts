// Labels («Merkelapper», admins): the list, the people with one, and the changes v1's label
// page makes. Under ['labels']; a person's page has their labels, so ['contacts'] goes stale
// too when people are added or taken off.
import { queryOptions } from '@tanstack/svelte-query';
import {
  GroupFromLabelCreated,
  LabelPeople,
  Labels,
  LabelSaved,
  type GroupType,
  type LabelInput
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

export const labelsQuery = () =>
  queryOptions({
    queryKey: ['labels'] as const,
    queryFn: ({ signal }) => apiGet('/labels', Labels, { signal })
  });

/** The label and the people with it. */
export const labelPeopleQuery = (id: number) =>
  queryOptions({
    queryKey: ['labels', id, 'people'] as const,
    queryFn: ({ signal }) => apiGet(`/labels/${id}/contacts`, LabelPeople, { signal })
  });

/** A new label (no id) or a new name and colour; answers with its id. */
export const saveLabel = mutation({
  fn: async (v: { id?: number; values: LabelInput }) => {
    const { label } = v.id
      ? await apiSend('PUT', `/labels/${v.id}`, v.values, LabelSaved)
      : await apiSend('POST', '/labels', v.values, LabelSaved);
    return label.id;
  },
  invalidates: () => [['labels'], ['contacts']],
  silent: true
});

/** People stay; only the label and who had it go. */
export const deleteLabel = mutation({
  fn: (v: { id: number }) => apiSend('DELETE', `/labels/${v.id}`),
  invalidates: () => [['labels'], ['contacts']]
});

export const addToLabel = mutation({
  fn: (v: { id: number; contact: string }) =>
    apiSend('POST', `/labels/${v.id}/contacts`, { contact_uuid: v.contact }),
  invalidates: () => [['labels'], ['contacts']]
});

export const removeFromLabel = mutation({
  fn: (v: { id: number; contacts: string[] }) =>
    apiSend('POST', `/labels/${v.id}/contacts/batch-remove`, { contact_uuids: v.contacts }),
  invalidates: () => [['labels'], ['contacts']]
});

/** Give people another label too (copy), or instead of this one (move), as v1's two lists. */
export const transferLabel = mutation({
  fn: async (v: { from: number; to: number; contacts: string[]; move: boolean }) => {
    await apiSend('POST', `/labels/${v.to}/contacts/batch`, { contact_uuids: v.contacts });
    if (v.move) {
      await apiSend('POST', `/labels/${v.from}/contacts/batch-remove`, {
        contact_uuids: v.contacts
      });
    }
  },
  invalidates: () => [['labels'], ['contacts']]
});

/** A group with the label's people (domain/groups); the label can go at the same time. */
export const labelToGroup = mutation({
  fn: async (v: { id: number; type: GroupType; deleteLabel: boolean }) => {
    const group = await apiSend(
      'POST',
      '/companies/import-from-label',
      { label_id: v.id, type: v.type, delete_label: v.deleteLabel },
      GroupFromLabelCreated
    );
    return group.uuid;
  },
  invalidates: () => [['labels'], ['contacts']]
});

/** A new label (or interest) made from a person's page, and given to them at once. */
export const addNewLabel = mutation({
  fn: async (v: { name: string; category: 'group' | 'interest'; contact: string }) => {
    const { label } = await apiSend(
      'POST',
      '/labels',
      { name: v.name, category: v.category },
      LabelSaved
    );
    await apiSend('POST', `/labels/${label.id}/contacts`, { contact_uuid: v.contact });
  },
  invalidates: () => [['labels'], ['contacts']],
  silent: true
});
