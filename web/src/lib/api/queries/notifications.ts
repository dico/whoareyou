import { queryOptions } from '@tanstack/svelte-query';
import {
  NotificationFeed,
  NotificationOverrideSaved,
  NotificationOverrides,
  NotificationPrefSaved,
  NotificationPrefs,
  type NotificationOverrideInput,
  type NotificationPrefPatch,
  type OverrideMode
} from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

/**
 * The newest notifications, each marked when it is about others, and the unread count for the
 * bell. The list and the bell share it. Realtime refreshes everything under ['notifications'].
 */
export const feedQuery = () =>
  queryOptions({
    queryKey: ['notifications', 'feed'] as const,
    queryFn: ({ signal }) => apiGet('/notifications/feed?limit=100', NotificationFeed, { signal }),
    staleTime: 60_000
  });

/** These as read, or all when `ids` is left out. Shown at once. */
export const markRead = mutation({
  fn: (v: { ids?: number[] }) =>
    apiSend('POST', '/notifications/mark-read', v.ids ? { ids: v.ids } : {}),
  invalidates: () => [['notifications']],
  optimistic: {
    key: feedQuery().queryKey,
    update: (data: NotificationFeed | undefined, v) => {
      if (!data) return data;
      const read = (id: number) => !v.ids || v.ids.includes(id);
      let close = 0;
      let others = 0;
      for (const n of data.notifications) {
        if (n.is_read || !read(n.id)) continue;
        if (n.about_others) others++;
        else close++;
      }
      return {
        notifications: data.notifications.map((n) => (read(n.id) ? { ...n, is_read: true } : n)),
        unread: v.ids ? Math.max(0, data.unread - close) : 0,
        unread_others: v.ids ? Math.max(0, data.unread_others - others) : 0
      };
    }
  }
});

/** The user's rule per type, and the scopes each type allows. */
export const prefsQuery = () =>
  queryOptions({
    queryKey: ['notifications', 'prefs'] as const,
    queryFn: ({ signal }) => apiGet('/notifications/prefs', NotificationPrefs, { signal })
  });

/** Changes one type's rule. Shown at once. */
export const savePref = mutation({
  fn: (v: { type: string; patch: NotificationPrefPatch }) =>
    apiSend(
      'PUT',
      `/notifications/prefs/${encodeURIComponent(v.type)}`,
      v.patch,
      NotificationPrefSaved
    ),
  invalidates: () => [['notifications', 'prefs']],
  optimistic: {
    key: prefsQuery().queryKey,
    update: (data: NotificationPrefs | undefined, v) =>
      data && {
        ...data,
        prefs: data.prefs.map((p) =>
          p.type === v.type
            ? {
                ...p,
                ...Object.fromEntries(Object.entries(v.patch).filter(([, x]) => x !== undefined))
              }
            : p
        )
      }
  }
});

/** Per-person overrides: always or never notify about someone. */
export const overridesQuery = () =>
  queryOptions({
    queryKey: ['notifications', 'overrides'] as const,
    queryFn: ({ signal }) => apiGet('/notifications/overrides', NotificationOverrides, { signal })
  });

/**
 * Sets a person's overrides: `modes` has one entry per type, null for «follow the rule».
 * Only the types that change are sent.
 */
export const saveOverrides = mutation({
  fn: async (v: {
    contactUuid: string;
    modes: Record<string, NotificationOverrideInput['mode'] | null>;
    current: { id: number; type: string; mode: string }[];
  }) => {
    const calls: Promise<unknown>[] = [];
    for (const [type, mode] of Object.entries(v.modes)) {
      const existing = v.current.find((o) => o.type === type);
      if ((existing?.mode ?? null) === mode) continue;
      if (mode === null) {
        if (existing) calls.push(apiSend('DELETE', `/notifications/overrides/${existing.id}`));
      } else {
        calls.push(
          apiSend('POST', '/notifications/overrides', { contact_uuid: v.contactUuid, type, mode })
        );
      }
    }
    await Promise.all(calls);
  },
  // «Aldri» for a birthday or yearly day leaves it out of Kommer and Snart too.
  invalidates: () => [
    ['notifications', 'overrides'],
    ['contacts', 'upcoming']
  ],
  silent: true
});

/** Removes every override for one person. */
export const clearOverrides = mutation({
  fn: (v: { ids: number[] }) =>
    Promise.all(v.ids.map((id) => apiSend('DELETE', `/notifications/overrides/${id}`))).then(
      () => undefined
    ),
  invalidates: () => [
    ['notifications', 'overrides'],
    ['contacts', 'upcoming']
  ]
});

/** What Kommer can hide: someone's birthday, or their yearly days (anniversaries). */
export type YearlyType = 'birthday' | 'anniversary';

/**
 * «Skjul» on a birthday or yearly day in Kommer: «Aldri» for that person and type, so it is
 * neither shown in Kommer and Snart nor notified. Gives what «Angre» needs: the override and
 * the mode the person had before (null: the general rule).
 */
export const hideYearly = mutation({
  fn: async (v: { contactUuid: string; type: YearlyType }) => {
    const { overrides } = await apiGet('/notifications/overrides', NotificationOverrides);
    const before = overrides.find((o) => o.contact_uuid === v.contactUuid && o.type === v.type);
    const { id } = await apiSend(
      'POST',
      '/notifications/overrides',
      { contact_uuid: v.contactUuid, type: v.type, mode: 'never' },
      NotificationOverrideSaved
    );
    return { id, before: before?.mode ?? null };
  },
  invalidates: () => [
    ['notifications', 'overrides'],
    ['contacts', 'upcoming']
  ]
});

/** «Angre» after hideYearly: the person's override for the type back as it was. */
export const unhideYearly = mutation({
  fn: (v: { contactUuid: string; type: YearlyType; id: number; before: OverrideMode | null }) =>
    v.before
      ? apiSend('POST', '/notifications/overrides', {
          contact_uuid: v.contactUuid,
          type: v.type,
          mode: v.before
        })
      : apiSend('DELETE', `/notifications/overrides/${v.id}`),
  invalidates: () => [
    ['notifications', 'overrides'],
    ['contacts', 'upcoming']
  ]
});
