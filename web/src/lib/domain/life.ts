// Life events and reminders on a person page: a life event is a milestone in the timeline,
// placed among the posts by its date, and a reminder shows only while it is active.
import type { Component } from 'svelte';
import Armchair from '@lucide/svelte/icons/armchair';
import Baby from '@lucide/svelte/icons/baby';
import Briefcase from '@lucide/svelte/icons/briefcase';
import Flower2 from '@lucide/svelte/icons/flower-2';
import Gem from '@lucide/svelte/icons/gem';
import GraduationCap from '@lucide/svelte/icons/graduation-cap';
import Heart from '@lucide/svelte/icons/heart';
import HeartCrack from '@lucide/svelte/icons/heart-crack';
import House from '@lucide/svelte/icons/house';
import Milestone from '@lucide/svelte/icons/milestone';
import type { ProfileLifeEvent, ProfileReminder } from '#contracts';
import { hasMessage, t } from '#lib/i18n/i18n.svelte.ts';
import { formatList } from '#lib/ui/format.ts';
import type { TileTone } from '#lib/ui/tile.ts';

const ICONS: Record<string, Component> = {
  married: Heart,
  engaged: Gem,
  child_born: Baby,
  moved: House,
  new_job: Briefcase,
  retired: Armchair,
  graduated: GraduationCap,
  passed_away: Flower2,
  divorced: HeartCrack
};

/** A colour per kind, for the type picker (as v1's coloured icons). */
const TONES: Record<string, TileTone> = {
  married: 'pink',
  engaged: 'orange',
  child_born: 'green',
  moved: 'blue',
  new_job: 'purple',
  retired: 'orange',
  graduated: 'teal',
  passed_away: 'grey',
  divorced: 'grey'
};

export function lifeEventTone(type: string): TileTone {
  return TONES[type] ?? 'primary';
}

/** The icon for a kind of life event; a signpost for the rest and the family's own kinds. */
export function lifeEventIcon(type: string): Component {
  return ICONS[type] ?? Milestone;
}

/** «Gift», «Flyttet» …, or the family's own name for the kind as it is. */
export function lifeEventType(type: string): string {
  const key = `lifeEvents.types.${type}`;
  return hasMessage(key) ? t(key) : type;
}

/** «Gift med Ola», «Flyttet sammen med Mia og Jakob», or just «Ny jobb». */
export function lifeEventTitle(event: Pick<ProfileLifeEvent, 'type' | 'people'>): string {
  const what = lifeEventType(event.type);
  if (!event.people.length) return what;
  const key = `lifeEvents.withPerson.${event.type}`;
  const word = hasMessage(key) ? t(key) : t('lifeEvents.withPerson.other');
  return `${what} ${word} ${formatList(event.people.map((p) => p.first_name))}`;
}

/**
 * Where the life events go among the posts (both newest first): `before[i]` are the ones to
 * show above post i, and `after` the ones older than every post. Those are shown only when
 * the whole timeline is loaded (`complete`), so a milestone never jumps ahead of posts still
 * to come. On the same day the milestone comes first.
 */
export function placeMilestones<M extends { date: string }>(
  postDates: readonly string[],
  milestones: readonly M[],
  complete: boolean
): { before: M[][]; after: M[] } {
  const left = [...milestones].sort((a, b) => b.date.localeCompare(a.date));
  const before = postDates.map((at) => {
    const day = at.slice(0, 10);
    const here: M[] = [];
    while (left[0] && left[0].date >= day) here.push(left.shift() as M);
    return here;
  });
  return { before, after: complete ? left : [] };
}

/** How many days ahead a reminder shows on the person page. */
export const REMINDER_DAYS = 7;
/** How long a reminder that was not marked done keeps showing after its day. */
export const OVERDUE_DAYS = 30;

function addDays(day: string, days: number): string {
  const at = new Date(`${day}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/**
 * The reminders to show now: due within a week, or overdue by a month at most (not done).
 * The rest stay out of sight until their time comes; v1 hid past ones altogether.
 */
export function activeReminders(
  reminders: readonly ProfileReminder[],
  today: string
): ProfileReminder[] {
  const first = addDays(today, -OVERDUE_DAYS);
  const last = addDays(today, REMINDER_DAYS);
  return reminders.filter((r) => r.next_date >= first && r.next_date <= last);
}

/** «I dag», «I morgen», «Om 3 dager», «For 2 dager siden». */
export function reminderWhen(nextDate: string, today: string): string {
  const days = Math.round(
    (Date.parse(`${nextDate}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000
  );
  if (days === 0) return t('reminders.today');
  if (days === 1) return t('reminders.tomorrow');
  if (days > 1) return t('reminders.inDays', { days });
  return t('reminders.daysAgo', { days: -days });
}
