import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  givesGiftsTo,
  nearestOccasion,
  nextDay,
  planState,
  repeatedWord,
  similarGift,
  wordsOf
} from '../../src/domain/gifts/insight.ts';

describe('days', () => {
  it('counts whole days, across years', () => {
    expect(daysBetween('2026-12-03', '2026-12-24')).toBe(21);
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2026-12-24', '2026-12-03')).toBe(-21);
  });

  it('finds the next time a day comes, today included', () => {
    expect(nextDay('2026-12-03', 12, 24)).toBe('2026-12-24');
    expect(nextDay('2026-12-24', 12, 24)).toBe('2026-12-24');
    expect(nextDay('2026-12-25', 12, 24)).toBe('2027-12-24');
    expect(nextDay('2026-12-05', 3, 14)).toBe('2027-03-14');
    // 29 February is the 28th in other years.
    expect(nextDay('2026-12-05', 2, 29)).toBe('2027-02-28');
    expect(nextDay('2027-12-05', 2, 29)).toBe('2028-02-29');
  });
});

describe('the plan', () => {
  it('is ready when something is bought, an idea when there are only ideas', () => {
    expect(planState([])).toBe('missing');
    expect(planState([{ status: 'idea' }, { status: 'reserved' }])).toBe('idea');
    expect(planState([{ status: 'idea' }, { status: 'wrapped' }])).toBe('ready');
    expect(planState([{ status: 'purchased' }])).toBe('ready');
    expect(planState([{ status: 'given' }])).toBe('ready');
  });
});

describe('occasions', () => {
  const now = '2026-12-03';
  const christmasGift = { status: 'given' as const, event_type: 'christmas', date: '2025-12-24' };
  const birthdayGift = { status: 'given' as const, event_type: 'birthday', date: '2026-03-14' };

  it('someone you gave to in the last three years is someone you give to', () => {
    expect(givesGiftsTo([christmasGift], now)).toBe(true);
    expect(givesGiftsTo([{ ...christmasGift, date: '2023-12-24' }], now)).toBe(true);
    expect(givesGiftsTo([{ ...christmasGift, date: '2022-12-24' }], now)).toBe(false);
    expect(givesGiftsTo([], now)).toBe(false);
  });

  it('Christmas counts for people who get Christmas gifts', () => {
    expect(nearestOccasion(now, { gifts: [christmasGift], birthday: null, events: [] })).toEqual({
      kind: 'christmas',
      name: null,
      date: '2026-12-24',
      days: 21
    });
  });

  it('a birthday counts for people who get birthday gifts; the nearest wins', () => {
    const facts = { gifts: [christmasGift, birthdayGift], birthday: { month: 12, day: 10 }, events: [] };
    expect(nearestOccasion(now, facts)).toMatchObject({ kind: 'birthday', date: '2026-12-10', days: 7 });
    // No birthday gifts before: the birthday is not an occasion for them.
    expect(nearestOccasion(now, { ...facts, gifts: [christmasGift] })).toMatchObject({ kind: 'christmas' });
  });

  it('an occasion they are honoured at counts when it is ahead', () => {
    const events = [
      { name: 'Bryllup', date: '2026-12-12' },
      { name: 'Konfirmasjon', date: '2026-05-01' },
      { name: 'Udatert', date: null }
    ];
    expect(nearestOccasion(now, { gifts: [], birthday: null, events })).toEqual({
      kind: 'event',
      name: 'Bryllup',
      date: '2026-12-12',
      days: 9
    });
    expect(nearestOccasion(now, { gifts: [], birthday: { month: 12, day: 4 }, events: [] })).toBeNull();
  });
});

describe('words in titles', () => {
  it('keeps the words worth comparing', () => {
    expect(wordsOf('Lego Technic: Monster Jam (2 stk)')).toEqual(['lego', 'technic', 'monster', 'jam']);
    expect(wordsOf('Bok til Ole')).toEqual(['bok', 'ole']);
  });

  it('finds a word the newest occasions share, keeping how it was written', () => {
    expect(
      repeatedWord([['LEGO Technic Monster Jam'], ['Lego City brannstasjon', 'Ullsokker'], ['Lego Duplo'], ['Bok']])
    ).toEqual({ word: 'LEGO', times: 3 });
    expect(repeatedWord([['Lego Duplo'], ['Bok'], ['Lego City']])).toBeNull();
    expect(repeatedWord([['Lego Duplo']])).toBeNull();
    expect(repeatedWord([])).toBeNull();
  });

  it('a wish looks like a gift when they share a long word, also in a compound', () => {
    const got = [{ title: 'Lego Technic Monster Jam' }, { title: 'Store dinosaurleksikon' }];
    expect(similarGift('Dinosaurleksikon', got)).toBe(got[1]);
    expect(similarGift('Leksikon om havet', got)).toBe(got[1]);
    expect(similarGift('Monster Jam', got)).toBe(got[0]);
    // The same brand is not the same thing.
    expect(similarGift('Lego Minecraft Grotten', got)).toBeNull();
    expect(similarGift('Ski', got)).toBeNull();
  });
});
