// Reminders about a person (v1's /api/reminders). The person page gets the open ones with
// the profile (['contacts']), so every change refreshes that.
import { apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';
import { personFor } from './contacts.ts';
import type { NewPerson } from './relationships.ts';

export type ReminderValues = {
  title: string;
  /** YYYY-MM-DD */
  reminder_date: string;
  is_recurring: boolean;
};

/**
 * A new reminder about the person (no id), or a change to one. The person may be new, made
 * first from a name (the + sheet). Answers with the person's uuid.
 */
export const saveReminder = mutation({
  fn: async (v: {
    contact?: string;
    newPerson?: NewPerson;
    id?: number;
    values: ReminderValues;
  }): Promise<string> => {
    if (v.id !== undefined) {
      await apiSend('PUT', `/reminders/${v.id}`, v.values);
      return v.contact ?? '';
    }
    const contact = await personFor({ person: v.contact, newPerson: v.newPerson });
    await apiSend('POST', '/reminders', { contact_uuid: contact, ...v.values });
    return contact;
  },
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
