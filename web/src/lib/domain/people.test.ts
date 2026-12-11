import { describe, expect, it } from 'vitest';
import type { ContactDirectory, DirectoryPerson } from '#contracts';
import {
  contextText,
  countFacets,
  filterPeople,
  filtersFrom,
  fold,
  isMissing,
  lifeYears,
  searchFor,
  searchText,
  whenText,
  type Filters
} from './people.ts';

function person(first_name: string, extra: Partial<DirectoryPerson> = {}): DirectoryPerson {
  return {
    uuid: first_name.toLowerCase(),
    first_name,
    last_name: 'Berg',
    nickname: null,
    avatar: null,
    birth_day: null,
    birth_month: null,
    birth_year: null,
    deceased_date: null,
    is_favorite: false,
    family: false,
    followed: false,
    context: null,
    groups: [],
    labels: [],
    last_mentioned_at: null,
    has_how_we_met: false,
    added_at: null,
    viewed_at: null,
    ...extra
  };
}

const directory: ContactDirectory = {
  self_uuid: 'me',
  labels: [{ id: 7, name: 'Nabo', color: null, category: null }],
  groups: [{ uuid: 'g1', name: '3B, Lilleby', type: 'class', is_followed: false }],
  people: [
    person('Åse', { family: true, context: { kind: 'relation', type: 'spouse' }, avatar: 'a.jpg' }),
    person('Ola', { family: true, birth_day: 3, birth_month: 12 }),
    person('Marte', {
      groups: ['g1'],
      context: {
        kind: 'via',
        type: 'parent',
        person: { uuid: 's', first_name: 'Sofie', last_name: null },
        group: { uuid: 'g1', name: '3B, Lilleby' }
      },
      last_mentioned_at: '2026-12-01T10:00:00.000Z'
    }),
    person('Mona', { is_favorite: true, followed: true, has_how_we_met: true })
  ]
};

const all: Filters = { q: '', show: 'all', group: null, label: null, missing: null, sort: 'name' };
const names = (list: DirectoryPerson[]) => list.map((p) => p.first_name);
const groupNames = new Map([['g1', '3B, Lilleby']]);
const search = new Map(directory.people.map((p) => [p.uuid, searchText(p, groupNames)]));

describe('context line in words', () => {
  it('names the relation, the person in between and the group', () => {
    expect(contextText({ kind: 'relation', type: 'spouse' })).toBe('Ektefelle');
    expect(contextText(directory.people[2].context)).toBe('Forelder til Sofie i 3B, Lilleby');
    expect(
      contextText({
        kind: 'group',
        group: { uuid: 'g', name: 'Fosen IKT' },
        title: 'Prosjektleder'
      })
    ).toBe('Prosjektleder · Fosen IKT');
    expect(contextText({ kind: 'relation', type: 'egen_type' })).toBe('egen_type');
    expect(contextText(null)).toBe('');
  });

  it('adds life years for those who have died', () => {
    expect(
      lifeYears(person('Marit', { birth_year: 1925, deceased_date: '2015-03-01T23:00:00.000Z' }))
    ).toBe('1925–2015');
    // With the whole birth date, the age they reached: not yet 90 on 1 March 2015.
    expect(
      lifeYears(
        person('Marit', {
          birth_year: 1925,
          birth_month: 9,
          birth_day: 28,
          deceased_date: '2015-03-01T23:00:00.000Z'
        })
      )
    ).toBe('1925–2015 (89 år)');
    expect(lifeYears(person('Ola'))).toBe('');
  });
});

describe('filters in the URL', () => {
  it('reads what it wrote and leaves defaults out', () => {
    const filters: Filters = {
      q: 'mor',
      show: 'family',
      group: 'g1',
      label: 7,
      missing: 'photo',
      sort: 'mentioned'
    };
    expect(filtersFrom(new URLSearchParams(searchFor(filters)))).toEqual(filters);
    expect(searchFor(all)).toBe('');
    expect(filtersFrom(new URLSearchParams('show=odd&missing=x'))).toEqual(all);
  });
});

describe('search', () => {
  it('ignores case and Norwegian letters, and looks in context and groups', () => {
    expect(fold('Ødegård Æsir')).toBe('odegard aesir');
    expect(names(filterPeople(directory, { ...all, q: 'ase' }, search))).toEqual(['Åse']);
    expect(names(filterPeople(directory, { ...all, q: 'forelder sofie' }, search))).toEqual([
      'Marte'
    ]);
    expect(names(filterPeople(directory, { ...all, q: 'lilleby' }, search))).toEqual(['Marte']);
  });
});

describe('filters and counts', () => {
  it('sorts by name the Norwegian way, or by last mentioned', () => {
    expect(names(filterPeople(directory, all, search))).toEqual(['Marte', 'Mona', 'Ola', 'Åse']);
    expect(names(filterPeople(directory, { ...all, sort: 'mentioned' }, search))[0]).toBe('Marte');
    expect(names(filterPeople(directory, { ...all, sort: 'nameDesc' }, search))).toEqual([
      'Åse',
      'Ola',
      'Mona',
      'Marte'
    ]);
  });

  it('sorts by newest and by last opened, those without a time last by name', () => {
    const dir = {
      ...directory,
      people: directory.people.map((p) =>
        p.first_name === 'Ola'
          ? { ...p, added_at: '2026-12-01T10:00:00.000Z', viewed_at: '2026-12-07T10:00:00.000Z' }
          : p.first_name === 'Åse'
            ? { ...p, added_at: '2026-12-05T10:00:00.000Z' }
            : p
      )
    };
    expect(names(filterPeople(dir, { ...all, sort: 'added' }, search))).toEqual([
      'Åse',
      'Ola',
      'Marte',
      'Mona'
    ]);
    expect(names(filterPeople(dir, { ...all, sort: 'viewed' }, search))).toEqual([
      'Ola',
      'Marte',
      'Mona',
      'Åse'
    ]);
    expect(filtersFrom(new URLSearchParams('sort=viewed')).sort).toBe('viewed');
    expect(filtersFrom(new URLSearchParams('sort=nope')).sort).toBe('name');
  });

  it('keeps family and the people you follow apart', () => {
    expect(names(filterPeople(directory, { ...all, show: 'family' }, search))).toEqual([
      'Ola',
      'Åse'
    ]);
    expect(names(filterPeople(directory, { ...all, show: 'following' }, search))).toEqual(['Mona']);
  });

  it('filters by label and counts people per label', () => {
    const labelled: ContactDirectory = {
      ...directory,
      people: directory.people.map((p) => (p.first_name === 'Mona' ? { ...p, labels: [7] } : p))
    };
    const text = new Map(labelled.people.map((p) => [p.uuid, searchText(p, groupNames)]));
    expect(names(filterPeople(labelled, { ...all, label: 7 }, text))).toEqual(['Mona']);
    expect(countFacets(labelled.people, all).labels.get(7)).toBe(1);
    expect(countFacets(labelled.people, { ...all, label: 7 }).show.all).toBe(1);
  });

  it('finds what is missing', () => {
    const [ase, ola, marte, mona] = directory.people as [
      DirectoryPerson,
      DirectoryPerson,
      DirectoryPerson,
      DirectoryPerson
    ];
    expect(isMissing(ola, 'birthday')).toBe(false);
    expect(isMissing(ase, 'birthday')).toBe(true);
    expect(isMissing(marte, 'birthday')).toBe(false); // not family
    expect(isMissing({ ...ase, pet: true }, 'birthday')).toBe(false); // a pet is not asked
    expect(isMissing(ase, 'photo')).toBe(false);
    expect(isMissing(marte, 'howwemet')).toBe(true);
    expect(isMissing(mona, 'howwemet')).toBe(false);
  });

  it('counts each facet within the other filters', () => {
    const counts = countFacets(directory.people, { ...all, show: 'family' });
    expect(counts.show).toEqual({ all: 4, family: 2, following: 1 });
    expect(counts.groups.get('g1') ?? 0).toBe(0);
    expect(counts.noGroup).toBe(2);
    expect(counts.missing).toEqual({ birthday: 1, photo: 1, howwemet: 0 });
  });
});

describe('the right-hand column', () => {
  const now = new Date(2026, 11, 5, 12);

  it('shows a birthday in the next two weeks, with the age', () => {
    expect(
      whenText(person('Ola', { birth_day: 12, birth_month: 12, birth_year: 1986 }), now)
    ).toEqual({
      text: '40 år 12. des.',
      soon: true
    });
  });

  it('otherwise shows when they were last mentioned', () => {
    const p = person('Marte', {
      birth_day: 1,
      birth_month: 6,
      last_mentioned_at: '2026-12-04T09:00:00.000Z'
    });
    expect(whenText(p, now)).toEqual({ text: 'I går', soon: false });
    expect(whenText(person('Ny'), now)).toEqual({ text: '', soon: false });
  });
});
