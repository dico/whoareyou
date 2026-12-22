// Dates, numbers, amounts and ages: formatted here only, never with
// toLocale…String in pages (docs/conventions.md, One place per thing). Follows the language from lib/i18n.
import { intlLocale } from '#lib/i18n/i18n.svelte.ts';

const cache = new Map<string, Intl.DateTimeFormat>();

function dateFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = intlLocale() + JSON.stringify(options);
  let format = cache.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(intlLocale(), options);
    cache.set(key, format);
  }
  return format;
}

/** 14:03:27 (from a Date or epoch milliseconds) */
export function formatTime(at: Date | number): string {
  return dateFormat({ timeStyle: 'medium' }).format(at);
}

/** 14:03 */
export function formatTimeOfDay(at: Date | number): string {
  return dateFormat({ timeStyle: 'short' }).format(at);
}

/** 5. des. 2026, 14:03 */
export function formatDateTime(at: Date | string): string {
  return dateFormat({ dateStyle: 'medium', timeStyle: 'short' }).format(
    typeof at === 'string' ? new Date(at) : at
  );
}

/** 7. des. 2026 */
export function formatShortDate(at: Date | string): string {
  return dateFormat({ dateStyle: 'medium' }).format(typeof at === 'string' ? new Date(at) : at);
}

const relativeCache = new Map<string, Intl.RelativeTimeFormat>();

function relativeFormat(): Intl.RelativeTimeFormat {
  let format = relativeCache.get(intlLocale());
  if (!format) {
    format = new Intl.RelativeTimeFormat(intlLocale(), { numeric: 'auto' });
    relativeCache.set(intlLocale(), format);
  }
  return format;
}

const DAY = 86_400_000;

/** Whole days from `from` to `to`, counted in local calendar days. */
export function daysBetween(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / DAY);
}

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/**
 * How long ago, as a person would say it: I dag, I går, Søndag, For 2 uker siden,
 * 22. nov., 2019. Recent days by weekday, older dates by date, other years by year.
 */
export function formatAgo(at: Date | string, now: Date = new Date()): string {
  return capitalize(formatAgoInline(at, now));
}

/** formatAgo for the middle of a sentence: «aktiv i dag», «brukt torsdag» (en: «Thursday»). */
export function formatAgoInline(at: Date | string, now: Date = new Date()): string {
  const date = typeof at === 'string' ? new Date(at) : at;
  const days = daysBetween(date, now);
  if (days <= 1) return relativeFormat().format(-Math.max(days, 0), 'day');
  if (days < 7) return dateFormat({ weekday: 'long' }).format(date);
  if (days < 28) return relativeFormat().format(-Math.round(days / 7), 'week');
  if (date.getFullYear() === now.getFullYear()) return formatDayMonth(date);
  return String(date.getFullYear());
}

/** 14. mars 2017, or 14. mars without a year. */
export function formatLongDate(date: Date, withYear = true): string {
  return dateFormat(
    withYear
      ? { day: 'numeric', month: 'long', year: 'numeric' }
      : { day: 'numeric', month: 'long' }
  ).format(date);
}

/** 12. des. */
export function formatDayMonth(date: Date): string {
  return dateFormat({ day: 'numeric', month: 'short' }).format(date);
}

/** «des», «jan»: a short month without the full stop, for a date badge. */
export function formatMonthShort(date: Date): string {
  return dateFormat({ month: 'short' }).format(date).replace(/\.$/, '');
}

/** august 2024 */
export function formatMonthYear(date: Date): string {
  return dateFormat({ month: 'long', year: 'numeric' }).format(date);
}

/** lørdag */
export function formatWeekday(date: Date): string {
  return dateFormat({ weekday: 'long' }).format(date);
}

/** Torsdag 3. desember */
export function formatToday(date: Date): string {
  return capitalize(dateFormat({ weekday: 'long', day: 'numeric', month: 'long' }).format(date));
}

/** The next birthday on or after today, with the age then if the year is known. */
export function nextBirthday(
  day: number,
  month: number,
  year: number | null,
  now: Date = new Date()
): { date: Date; inDays: number; age: number | null } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let date = new Date(now.getFullYear(), month - 1, day);
  if (date < today) date = new Date(now.getFullYear() + 1, month - 1, day);
  return {
    date,
    inDays: daysBetween(today, date),
    age: year === null ? null : date.getFullYear() - year
  };
}

const listCache = new Map<string, Intl.ListFormat>();

function listFormat(): Intl.ListFormat {
  let format = listCache.get(intlLocale());
  if (!format) {
    format = new Intl.ListFormat(intlLocale(), { type: 'conjunction' });
    listCache.set(intlLocale(), format);
  }
  return format;
}

/** Aud, Leif, Randi og Tor */
export function formatList(items: readonly string[]): string {
  return listFormat().format(items);
}

/**
 * The words between the items of a list, for lists of links: ['', ', ', ' og ', ''] for
 * three items. Item i goes after separator i.
 */
export function listSeparators(count: number): string[] {
  const parts = listFormat().formatToParts(Array.from({ length: count }, (_, i) => String(i)));
  const separators = [''];
  for (const part of parts) {
    if (part.type === 'literal') separators[separators.length - 1] += part.value;
    else separators.push('');
  }
  return separators;
}

/** Age in whole years on `now`, from a birth date that may lack day and month. */
export function ageOn(
  year: number,
  month: number | null,
  day: number | null,
  now: Date = new Date()
): number {
  const age = now.getFullYear() - year;
  if (!month || !day) return age;
  const hadBirthday =
    now.getMonth() + 1 > month || (now.getMonth() + 1 === month && now.getDate() >= day);
  return hadBirthday ? age : age - 1;
}

/** January … December in the current language, for a month picker. */
export function monthNames(): string[] {
  const format = dateFormat({ month: 'long' });
  return Array.from({ length: 12 }, (_, i) => format.format(new Date(2000, i, 1)));
}

const two = (n: number) => String(n).padStart(2, '0');

/** A local calendar day as YYYY-MM-DD (date fields, file names). */
export function isoDay(date: Date): string {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** 2026-12-19 14:03:22 in local time: sorts as text, for CSV files. */
export function formatStamp(at: Date | string): string {
  const d = typeof at === 'string' ? new Date(at) : at;
  return `${isoDay(d)} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

/** A calendar day from the API (YYYY-MM-DD) as a local date, so it never slips a day. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

const amountCache = new Map<string, Intl.NumberFormat>();

/** 6 480 kr: whole kroner, from a number or a DECIMAL string ('449.00'). */
export function formatKroner(amount: number | string): string {
  let format = amountCache.get(intlLocale());
  if (!format) {
    format = new Intl.NumberFormat(intlLocale(), {
      style: 'currency',
      currency: 'NOK',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    });
    amountCache.set(intlLocale(), format);
  }
  return format.format(Number(amount));
}

const SIZE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const;

/** 340 kB, 1,2 MB: a file's size, in steps of 1024 as v1 showed it. */
export function formatFileSize(bytes: number): string {
  let value = bytes;
  let step = 0;
  while (value >= 1024 && step < SIZE_UNITS.length - 1) {
    value /= 1024;
    step += 1;
  }
  return new Intl.NumberFormat(intlLocale(), {
    style: 'unit',
    unit: SIZE_UNITS[step] ?? 'byte',
    unitDisplay: 'short',
    maximumFractionDigits: step >= 2 ? 1 : 0
  }).format(value);
}
