// The day's highlight and the days that count as "this day" (domain/posts/memories.ts),
// and the next birthday or anniversary in a window (domain/calendar/upcoming.ts).
import { describe, expect, it } from 'vitest';
import { nextOccurrence } from '../../src/domain/calendar/upcoming.ts';
import {
  anniversaries,
  formatDay,
  parseDay,
  pickHighlight,
  yearsAgo,
  type Candidate
} from '../../src/domain/posts/memories.ts';

const memory = (uuid: string, extra: Partial<Candidate> = {}): Candidate => ({
  uuid,
  year: 2022,
  photos: 0,
  close: true,
  text: 10,
  ...extra
});

describe('pickHighlight', () => {
  it('prefers photos, then a story', () => {
    const list = [memory('note'), memory('story', { text: 120 }), memory('photo', { photos: 3 })];
    expect(pickHighlight(list, '2026-12-05')).toBe('photo');
    expect(pickHighlight(list.slice(0, 2), '2026-12-05')).toBe('story');
  });

  it('takes close people over others, even with fewer photos', () => {
    const list = [memory('others', { photos: 8, close: false }), memory('ours', { close: true })];
    expect(pickHighlight(list, '2026-12-05')).toBe('ours');
  });

  it('falls back to others when nothing is close', () => {
    expect(pickHighlight([memory('others', { close: false })], '2026-12-05')).toBe('others');
  });

  it('is never the same as yesterday, and seldom from the same year', () => {
    const list = [
      memory('a', { photos: 2, year: 2022 }),
      memory('b', { photos: 2, year: 2022 }),
      memory('c', { photos: 2, year: 2019 })
    ];
    expect(pickHighlight(list, '2026-12-05', { uuid: 'a', year: 2022 })).toBe('c');
    expect(pickHighlight([memory('a')], '2026-12-05', { uuid: 'a', year: 2022 })).toBeNull();
  });

  it('is stable through the day', () => {
    const list = ['a', 'b', 'c', 'd'].map((uuid) => memory(uuid, { photos: 1 }));
    const first = pickHighlight(list, '2026-12-05');
    expect(pickHighlight([...list].reverse(), '2026-12-05')).toBe(first);
  });

  it('gives nothing for no memories', () => {
    expect(pickHighlight([], '2026-12-05')).toBeNull();
  });
});

describe('days', () => {
  it('parses and formats calendar days', () => {
    const d = parseDay('2026-12-05');
    expect(d && formatDay(d)).toBe('2026-12-05');
    expect(parseDay('2026-02-30')).toBeNull();
    expect(parseDay('5.12.2026')).toBeNull();
  });

  it('is the day itself, or three days each side across new year', () => {
    expect(anniversaries(new Date(2026, 11, 5), 1)).toEqual([{ year: 2026, month: 12, day: 5 }]);
    const week = anniversaries(new Date(2026, 11, 30), 7);
    expect(week[0]).toEqual({ year: 2026, month: 12, day: 27 });
    expect(week[6]).toEqual({ year: 2027, month: 1, day: 2 });
  });

  it('counts years from the matching day', () => {
    const week = anniversaries(new Date(2026, 11, 30), 7);
    expect(yearsAgo(new Date(2022, 11, 28), week)).toBe(4);
    expect(yearsAgo(new Date(2026, 0, 2), week)).toBe(1);
  });
});

describe('nextOccurrence', () => {
  const from = new Date(2026, 11, 5);

  it('finds the day in the window, also after new year', () => {
    expect(nextOccurrence(12, 12, from, 21)).toEqual(new Date(2026, 11, 12));
    expect(nextOccurrence(12, 5, from, 21)).toEqual(new Date(2026, 11, 5));
    expect(nextOccurrence(1, 2, new Date(2026, 11, 20), 21)).toEqual(new Date(2027, 0, 2));
  });

  it('leaves out days outside the window', () => {
    expect(nextOccurrence(12, 4, from, 21)).toBeNull();
    expect(nextOccurrence(12, 26, from, 21)).toBeNull();
  });

  it('puts 29 February on the 28th in other years', () => {
    expect(nextOccurrence(2, 29, new Date(2027, 1, 20), 21)).toEqual(new Date(2027, 1, 28));
  });
});
