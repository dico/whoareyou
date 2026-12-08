import { queryOptions } from '@tanstack/svelte-query';
import { ContactListResponse, ReminderList, Upcoming } from '#contracts';
import { apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

/**
 * «Snart»: birthdays, yearly events and gift occasions from `from` (YYYY-MM-DD), three
 * weeks ahead. Under ['contacts'], so changes to people refresh it; the server also names
 * this key when gifts or life events change.
 */
export const upcomingQuery = (from: string) =>
  queryOptions({
    queryKey: ['contacts', 'upcoming', from] as const,
    queryFn: ({ signal }) =>
      apiGet(`/calendar/upcoming?from=${from}&days=21`, Upcoming, { signal }),
    staleTime: 60_000
  });

/** «Kommer»: everything from `from`, `days` ahead (up to 366); birthdays of close people or all. */
export const upcomingRangeQuery = (from: string, days: number, scope: 'close' | 'all') =>
  queryOptions({
    queryKey: ['contacts', 'upcoming', from, days, scope] as const,
    queryFn: ({ signal }) =>
      apiGet(`/calendar/upcoming?from=${from}&days=${days}&scope=${scope}`, Upcoming, { signal }),
    staleTime: 60_000
  });

/** v1's reminders: upcoming and recurring, soonest first (completed ones included). */
export const remindersQuery = () =>
  queryOptions({
    queryKey: ['reminders'] as const,
    queryFn: ({ signal }) => apiGet('/reminders', ReminderList, { signal }),
    staleTime: 60_000
  });

/** Ticks a reminder off, shown at once. */
export const completeReminder = mutation({
  fn: (v: { id: number }) => apiSend('PUT', `/reminders/${v.id}`, { is_completed: true }),
  invalidates: () => [['reminders']],
  optimistic: {
    key: remindersQuery().queryKey,
    update: (data: ReminderList | undefined, v) =>
      data && {
        reminders: data.reminders.map((r) => (r.id === v.id ? { ...r, is_completed: true } : r))
      }
  }
});

/** The people you opened last (v1's list sorted by your views). */
export const recentlyViewedQuery = () =>
  queryOptions({
    queryKey: ['contacts', 'recently-viewed'] as const,
    queryFn: ({ signal }) =>
      apiGet('/contacts?sort=last_viewed&order=desc&limit=5', ContactListResponse, { signal }),
    staleTime: 0
  });
