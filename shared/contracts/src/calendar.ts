import { z } from 'zod';
import { ContextLine, GroupRef, PersonRef } from './contacts.ts';
import { Flag, Timestamp } from './common.ts';

const UpcomingPerson = PersonRef.extend({ avatar: z.string().nullable() });

/**
 * Whether a present is sorted for a birthday, from the gift events and orders
 * you can see: bought (purchased, wrapped or given), only ideas, or an event
 * with nothing on it yet. Null when there is no gift event for the day.
 */
export const BirthdayGift = z.enum(['bought', 'idea', 'none']);
export type BirthdayGift = z.infer<typeof BirthdayGift>;

/** One thing in «Snart». `date` is the day it happens, YYYY-MM-DD. */
export const UpcomingItem = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('birthday'),
    date: z.string(),
    person: UpcomingPerson,
    /** The age they turn, when the birth year is known. */
    age: z.number().int().nullable(),
    context: ContextLine.nullable(),
    gift: BirthdayGift.nullable()
  }),
  z.object({
    kind: z.literal('anniversary'),
    date: z.string(),
    person: UpcomingPerson,
    /** The other person on the event (married to …), if any. */
    with: PersonRef.nullable(),
    years: z.number().int(),
    /** A life event type name: 'married', 'engaged' … */
    event_type: z.string()
  }),
  z.object({
    kind: z.literal('gift_event'),
    date: z.string(),
    event: z.object({ uuid: z.string(), name: z.string(), event_type: z.string() }),
    /** Outgoing presents that are bought, out of all that are not cancelled. */
    gifts: z.object({ ready: z.number().int(), total: z.number().int() })
  }),
  z.object({
    kind: z.literal('group_date'),
    date: z.string(),
    /** A group's own date: «Juleavslutning», maybe at a time (HH:MM), with a note («Ta med kake»). */
    event: z.object({
      id: z.number().int(),
      title: z.string(),
      time: z.string().nullable(),
      note: z.string().nullable()
    }),
    group: GroupRef.extend({ type: z.string() }),
    /** Your family (not you) in the group or a group under it, closest first: «Ellas klasse». */
    family: z.array(PersonRef)
  })
]);
export type UpcomingItem = z.infer<typeof UpcomingItem>;

/**
 * GET /api/calendar/upcoming?from=YYYY-MM-DD&days=21
 * Birthdays of people close to you, yearly life events marked «remind every
 * year», gift events (Christmas), and the dates of groups you or your family
 * are in or that you follow (with the dates of the groups above them), in the
 * window, in date order.
 */
export const Upcoming = z.object({
  from: z.string(),
  days: z.number().int(),
  items: z.array(UpcomingItem)
});
export type Upcoming = z.infer<typeof Upcoming>;

/** The query string of GET /api/calendar/upcoming; from today, three weeks, when left out. */
export const UpcomingQuery = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD')
    .optional(),
  days: z.coerce.number().int().min(1).max(366).catch(21),
  /** Birthdays of close people only (default), or of everyone you can see. */
  scope: z.enum(['close', 'all']).catch('close')
});
export type UpcomingQuery = z.infer<typeof UpcomingQuery>;

/** One row in GET /api/reminders (v1). */
export const Reminder = z.object({
  id: z.number().int(),
  title: z.string(),
  reminder_date: Timestamp,
  is_recurring: Flag,
  is_birthday: Flag,
  is_completed: Flag,
  created_at: Timestamp,
  contact_uuid: z.string().nullable(),
  contact_first_name: z.string().nullable(),
  contact_last_name: z.string().nullable(),
  /** The next time it is due: a timestamp, or YYYY-MM-DD for recurring ones. */
  next_date: Timestamp
});
export type Reminder = z.infer<typeof Reminder>;

/** GET /api/reminders (v1): upcoming and recurring reminders, soonest first. */
export const ReminderList = z.object({ reminders: z.array(Reminder) });
export type ReminderList = z.infer<typeof ReminderList>;
