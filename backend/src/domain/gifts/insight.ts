// The small rules behind gift planning and the history, kept pure so they are
// tested on their own (test/unit/gift-insight.test.ts). Dates are calendar
// days, YYYY-MM-DD.
import type { GiftStatus, NearOccasion, PlanState } from '../../contracts.ts';

/** The gift card shows on a person page when an occasion is closer than this (plan §7, fase 3). */
export const SIX_WEEKS = 42;

/** Someone counts as a person you give gifts to for this long after the last one. */
export const GIVING_YEARS = 3;

/** Today in Oslo. */
export function today(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' });
}

/** The calendar day of a DATE or DATETIME column, in Oslo. */
export function dayOf(value: Date | string): string {
  if (typeof value === 'string') return value.slice(0, 10);
  return value.toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' });
}

const utc = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** Whole days from a to b; positive when b is later. */
export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The next time a day of the year comes, today included. 29 February is the 28th in other years. */
export function nextDay(from: string, month: number, day: number): string {
  const at = (year: number) => {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const d = month === 2 && day === 29 && !leap ? 28 : day;
    return `${year}-${pad(month)}-${pad(d)}`;
  };
  const year = Number(from.slice(0, 4));
  const thisYear = at(year);
  return thisYear >= from ? thisYear : at(year + 1);
}

/** What the plan says about someone: ready when something is bought, idea when there are only ideas. */
export function planState(gifts: readonly { status: GiftStatus }[]): PlanState {
  if (gifts.some((g) => g.status === 'purchased' || g.status === 'wrapped' || g.status === 'given')) return 'ready';
  if (gifts.some((g) => g.status === 'idea' || g.status === 'planned' || g.status === 'reserved')) return 'idea';
  return 'missing';
}

/** A gift to someone, as the occasion rules need it. */
export type GiftFact = {
  status: GiftStatus;
  /** The occasion's type, or null for a gift without one. */
  event_type: string | null;
  /** The occasion's day, or when the gift was registered. */
  date: string;
};

export type OccasionFacts = {
  /** The family's gifts to them, not cancelled. */
  gifts: readonly GiftFact[];
  birthday: { month: number; day: number } | null;
  /** Occasions they are honoured at, or have a gift planned for. */
  events: readonly { name: string; date: string | null }[];
};

/** Whether the family gives them gifts: one in the last few years, or one on the way. */
export function givesGiftsTo(gifts: readonly GiftFact[], now: string): boolean {
  const since = `${Number(now.slice(0, 4)) - GIVING_YEARS}${now.slice(4)}`;
  return gifts.some((g) => g.date >= since);
}

/**
 * The nearest occasion to give them a gift: Christmas if they get Christmas
 * gifts, their birthday if they get birthday gifts, or an occasion they are
 * honoured at. null when there is none ahead.
 */
export function nearestOccasion(now: string, f: OccasionFacts): NearOccasion | null {
  const candidates: Omit<NearOccasion, 'days'>[] = [];
  if (f.gifts.some((g) => g.event_type === 'christmas')) {
    candidates.push({ kind: 'christmas', name: null, date: nextDay(now, 12, 24) });
  }
  if (f.birthday && f.gifts.some((g) => g.event_type === 'birthday')) {
    candidates.push({ kind: 'birthday', name: null, date: nextDay(now, f.birthday.month, f.birthday.day) });
  }
  for (const e of f.events) {
    if (e.date && e.date >= now) candidates.push({ kind: 'event', name: e.name, date: e.date });
  }
  let best: NearOccasion | null = null;
  for (const c of candidates) {
    const days = daysBetween(now, c.date);
    if (!best || days < best.days) best = { ...c, days };
  }
  return best;
}

// ── Words in titles ─────────────────────────────────────────────────────────

const FILLER = new Set([
  'til',
  'med',
  'for',
  'fra',
  'og',
  'en',
  'et',
  'av',
  'the',
  'and',
  'with',
  'of',
  'sett',
  'set',
  'stk',
  'pakke'
]);

/** The words worth comparing: lower case, letters and digits, three or more, no filler. */
export function wordsOf(title: string): string[] {
  return (title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 3 && !FILLER.has(w));
}

/**
 * A word that the newest occasions' gifts all have, and for how many
 * occasions in a row (Lego, three Christmases). Each entry is the titles of
 * one occasion, newest first. null unless at least two in a row share one.
 */
export function repeatedWord(occasions: readonly (readonly string[])[]): { word: string; times: number } | null {
  const sets = occasions.map((titles) => new Set(titles.flatMap(wordsOf)));
  const first = occasions[0];
  if (!first) return null;
  let best: { word: string; times: number } | null = null;
  for (const title of first) {
    for (const raw of title.match(/[\p{L}\p{N}]+/gu) ?? []) {
      const word = raw.toLowerCase();
      if (word.length < 3 || FILLER.has(word)) continue;
      let times = 0;
      while (times < sets.length && sets[times]?.has(word)) times++;
      if (times >= 2 && (!best || times > best.times)) best = { word: raw, times };
    }
  }
  return best;
}

/**
 * The first gift that looks like the wish: one title holds the other, or they
 * share a long word, also inside a compound (leksikon, dinosaurleksikon).
 */
export function similarGift<T extends { title: string }>(wish: string, gifts: readonly T[]): T | null {
  const a = wordsOf(wish);
  const flatA = a.join(' ');
  if (!flatA) return null;
  for (const gift of gifts) {
    const b = wordsOf(gift.title);
    const flatB = b.join(' ');
    if (!flatB) continue;
    if ((flatA.length >= 4 && flatB.includes(flatA)) || (flatB.length >= 4 && flatA.includes(flatB))) return gift;
    const shared = a.some((x) =>
      b.some((y) => (x === y && x.length >= 5) || (x.length >= 6 && y.includes(x)) || (y.length >= 6 && x.includes(y)))
    );
    if (shared) return gift;
  }
  return null;
}
