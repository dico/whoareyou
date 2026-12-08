// Reminders about a person (v1's /api/reminders). The person page gets the open ones with
// the profile (['contacts']), so every change refreshes that.
import { apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

export type ReminderValues = {
  title: string;
  /** YYYY-MM-DD */
  reminder_date: string;
  is_recurring: boolean;
};

/** A new reminder about the person (no id), or a change to one. */
export const saveReminder = mutation({
  fn: (v: { contact: string; id?: number; values: ReminderValues }) =>
    v.id === undefined
      ? apiSend('POST', '/reminders', { contact_uuid: v.contact, ...v.values })
      : apiSend('PUT', `/reminders/${v.id}`, v.values),
  invalidates: () => [['contacts']],
  silent: true
});

/** Done: it stops showing (a yearly one too, as in v1). */
export const completeReminder = mutation({
  fn: (v: { id: number }) => apiSend('PUT', `/reminders/${v.id}`, { is_completed: true }),
  invalidates: () => [['contacts']]
});

export const deleteReminder = mutation({
  fn: (v: { id: number }) => apiSend('DELETE', `/reminders/${v.id}`),
  invalidates: () => [['contacts']]
});
