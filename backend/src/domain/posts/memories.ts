// Which memory is the day's highlight, and which days count as "this day" in
// earlier years. Pure on purpose: queries.ts loads the posts, this decides, so
// the rules are unit tested without a database (test/unit/memories.test.ts).

/** What the picker needs to know about a post from this day in an earlier year. */
export type Candidate = {
  readonly uuid: string;
  /** The year it happened. */
  readonly year: number;
  /** Photos on it. */
  readonly photos: number;
  /** Videos on it (not counted as photos; a smaller bonus). */
  readonly videos?: number;
  /** About or tagging someone close, or about nobody in particular («Nære»). */
  readonly close: boolean;
  /** Length of the text. */
  readonly text: number;
};

/** Yesterday's pick, so today's is never the same and seldom from the same year. */
export type Previous = { readonly uuid: string; readonly year: number } | null;

/** A number in [0, 1) from a string: the same day and post always give the same. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h / 0x1_0000_0000;
}

/** Enough text to tell a story («Første skitur med Jonas …»). */
const STORY = 40;

/**
 * The day's highlight: photos first, then a story, then a year other than
 * yesterday's. Close people win when there are any (the highlight should be
 * about your own). Ties are broken by `day`, so the pick is stable through the
 * day and shifts from one day to the next. Never yesterday's post.
 */
export function pickHighlight(
  candidates: readonly Candidate[],
  day: string,
  previous: Previous = null
): string | null {
  const fresh = candidates.filter((c) => c.uuid !== previous?.uuid);
  const close = fresh.filter((c) => c.close);
  const pool = close.length ? close : fresh;

  let best: string | null = null;
  let bestScore = -Infinity;
  for (const c of pool) {
    const score =
      (c.photos > 0
        ? 4 + Math.min(c.photos, 5) * 0.2
        : (c.videos ?? 0) > 0
          ? 3
          : 0) +
      (c.text >= STORY ? 1 : 0) +
      (previous && c.year !== previous.year ? 1.5 : 0) +
      hash(`${day}:${c.uuid}`) * 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = c.uuid;
    }
  }
  return best;
}

/** A day of the year, and the year it falls in. */
export type Anniversary = { readonly year: number; readonly month: number; readonly day: number };

/** 2026-12-05 → Date at local midnight, or null when it is not a real date. */
export function parseDay(text: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

/** Date → 2026-12-05 (local). */
export function formatDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/**
 * The days that count as "this day": the day itself, or the week around it
 * (three days each side). A post matches a day when it has the same month and
 * day in an earlier year than that day's.
 */
export function anniversaries(date: Date, days: 1 | 7): Anniversary[] {
  const offsets = days === 1 ? [0] : [-3, -2, -1, 0, 1, 2, 3];
  return offsets.map((offset) => {
    const d = addDays(date, offset);
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
  });
}

/** How many years ago a post on `postDate` was, seen from the matching day. */
export function yearsAgo(postDate: Date, days: readonly Anniversary[]): number {
  const match = days.find(
    (a) => a.month === postDate.getMonth() + 1 && a.day === postDate.getDate()
  );
  return (match?.year ?? postDate.getFullYear()) - postDate.getFullYear();
}
