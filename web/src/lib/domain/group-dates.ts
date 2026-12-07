// A group's own dates («Juleavslutning», «Foreldremøte») next to the birthdays on the group
// page (draft 07): «Kommer» has what comes in the next weeks, «Hendelser» the year ahead and
// the dates that have been. A parent group's dates come along, marked with its name. Also
// the words for a group date in «Snart» on Hjem (draft 01): «Ellas klasse, 3B · kl. 17:00».
// Apart from the pages so it can be unit tested.
import type { GroupDate, GroupPage } from '#contracts';
import { t } from '#lib/i18n/i18n.svelte.ts';
import { daysBetween, formatAgo, formatList, formatTimeOfDay, parseDay } from '#lib/ui/format.ts';
import {
  inDaysText,
  typeLabel,
  upcomingBirthdays,
  upcomingTitle,
  UPCOMING_DAYS,
  UPCOMING_MAX,
  type Upcoming
} from './groups.ts';

/** Something in the group on a day: a member's birthday, or a date of the group's own. */
export type Coming =
  | { kind: 'birthday'; key: string; date: Date; inDays: number; birthday: Upcoming }
  | { kind: 'date'; key: string; date: Date; inDays: number; event: GroupDate };

function ownDates(page: GroupPage, now: Date): Coming[] {
  return page.dates.map((event) => {
    const date = parseDay(event.date);
    return { kind: 'date', key: `d${event.id}`, date, inDays: daysBetween(now, date), event };
  });
}

/**
 * Birthdays and the group's own dates in the next `days` days, soonest first. On the same
 * day the group's dates come first, by time. «Kommer» shows a few, «Hendelser» the year.
 */
export function comingUp(
  page: GroupPage,
  now = new Date(),
  days = UPCOMING_DAYS,
  max = UPCOMING_MAX
): Coming[] {
  const birthdays = upcomingBirthdays(page, now, days, Infinity).map((birthday): Coming => ({
    kind: 'birthday',
    key: `b${birthday.person.uuid}`,
    date: birthday.date,
    inDays: birthday.inDays,
    birthday
  }));
  const dates = ownDates(page, now).filter((d) => d.inDays >= 0 && d.inDays <= days);
  return [...dates, ...birthdays].sort((a, b) => a.inDays - b.inDays).slice(0, max);
}

/** The group's dates that have been, the latest first. */
export function pastDates(page: GroupPage, now = new Date()): Coming[] {
  return ownDates(page, now)
    .filter((d) => d.inDays < 0)
    .reverse();
}

/** «kl. 17:00», from HH:MM. */
export function clockText(time: string): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return t('groupDates.at', { time: formatTimeOfDay(new Date(2000, 0, 1, hours, minutes)) });
}

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** «Kl. 17:00 · I gymsalen, ta med kake», or nothing. */
export function dateSub(event: Pick<GroupDate, 'time' | 'note'>): string {
  const time = event.time ? capitalize(clockText(event.time)) : '';
  return [time, event.note ?? ''].filter(Boolean).join(' · ');
}

/** «Juleavslutning», «Juleavslutning · Haukås skole» (a parent group's), «Noah fyller 8». */
export function comingTitle(c: Coming): string {
  if (c.kind === 'birthday') return upcomingTitle(c.birthday);
  return c.event.group ? `${c.event.title} · ${c.event.group.name}` : c.event.title;
}

/** «Ellas», «Jonas'» (and «Ella's» in English). */
export function possessive(name: string): string {
  return /s$/i.test(name)
    ? t('groupDates.possessiveS', { name })
    : t('groupDates.possessive', { name });
}

// Types with a word that reads well after a name: «Ellas klasse», not «Karis bedrift».
const WHOSE_TYPES = new Set(['class', 'school', 'team', 'club', 'association']);

/**
 * Whose group a date in «Snart» is: «Ellas klasse, 3B», «Ella og Noahs lag, Byåsen J2018».
 * Just the name when none of your family is in it (you, or a group you follow) or the type
 * has no such word.
 */
export function whoseGroup(
  group: { name: string; type: string },
  family: readonly { first_name: string }[]
): string {
  if (!family.length || !WHOSE_TYPES.has(group.type)) return group.name;
  return t('groupDates.whose', {
    whose: possessive(formatList(family.map((p) => p.first_name))),
    type: typeLabel(group.type).toLocaleLowerCase(),
    group: group.name
  });
}

/**
 * The line under it: a date's time and note, or else how soon (how long ago, once it has
 * been); a birthday's how soon.
 */
export function comingSub(c: Coming, now = new Date()): string {
  if (c.kind === 'birthday') return inDaysText(c.inDays);
  return dateSub(c.event) || (c.inDays < 0 ? formatAgo(c.date, now) : inDaysText(c.inDays));
}
