import { describe, expect, it } from 'vitest';
import type { GroupDate, GroupPage, GroupPerson } from '#contracts';
import { comingSub, comingTitle, comingUp, dateSub, pastDates } from './group-dates.ts';

const now = new Date(2026, 11, 5, 12);

function member(first_name: string, birth: [number, number, number]): GroupPerson {
  const [birth_day, birth_month, birth_year] = birth;
  return {
    uuid: first_name.toLowerCase(),
    first_name,
    last_name: 'Berg',
    avatar: null,
    birth_day,
    birth_month,
    birth_year,
    deceased: false,
    family: false,
    is_self: false,
    member: { link_id: 1, title: null, start_date: null, group: null }
  };
}

function date(
  id: number,
  title: string,
  day: string,
  time: string | null = null,
  note: string | null = null
): GroupDate {
  return { id, title, date: day, time, note };
}

const page: GroupPage = {
  group: {
    uuid: 'g',
    name: 'Fosen IKT',
    type: 'company',
    description: null,
    notes: null,
    logo: null,
    is_followed: false,
    path: [],
    children: [],
    address: null,
    latitude: null,
    longitude: null,
    website: null,
    phone: null,
    email: null
  },
  people: [member('Emil', [17, 12, 1990]), member('Lise', [20, 1, 1985])],
  families: null,
  others: [],
  former_count: 0,
  post_count: 0,
  dates: [
    date(1, 'Foreldremøte', '2026-11-12', '18:00', 'I klasserommet'),
    date(5, 'Planleggingsdag', '2026-11-30'),
    date(2, 'Julebord', '2026-12-05'),
    date(3, 'Grøt', '2026-12-17', '11:30'),
    date(4, 'Juleavslutning', '2026-12-17', '17:00', 'I gymsalen'),
    date(6, 'Vinterferie', '2027-02-22')
  ]
};

describe('a group’s own dates', () => {
  it('come with the birthdays, soonest first, the group’s dates first on the same day', () => {
    expect(comingUp(page, now).map(comingTitle)).toEqual([
      'Julebord',
      'Grøt',
      'Juleavslutning',
      'Emil fyller 36'
    ]);
    expect(comingUp(page, now, 366, Infinity).map(comingTitle)).toEqual([
      'Julebord',
      'Grøt',
      'Juleavslutning',
      'Emil fyller 36',
      'Lise fyller 42',
      'Vinterferie'
    ]);
  });

  it('have been: the latest first', () => {
    expect(pastDates(page, now).map(comingTitle)).toEqual(['Planleggingsdag', 'Foreldremøte']);
  });

  it('say when and where, or else how soon', () => {
    expect(dateSub(date(1, 'Juleavslutning', '2026-12-17', '17:00', 'I gymsalen'))).toBe(
      'Kl. 17:00 · I gymsalen'
    );
    expect(dateSub(date(1, 'Grøt', '2026-12-17', '09:05'))).toBe('Kl. 09:05');
    expect(dateSub(date(1, 'Dugnad', '2026-12-17', null, 'Ta med rive'))).toBe('Ta med rive');
    const [julebord, grot, , emil] = comingUp(page, now);
    expect(julebord && comingSub(julebord, now)).toBe('I dag');
    expect(grot && comingSub(grot, now)).toBe('Kl. 11:30');
    expect(emil && comingSub(emil, now)).toBe('Om 12 dager');
    const [planning, meeting] = pastDates(page, now);
    expect(planning && comingSub(planning, now)).not.toBe('');
    expect(meeting && comingSub(meeting, now)).toBe('Kl. 18:00 · I klasserommet');
  });
});
