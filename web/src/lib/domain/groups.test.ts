import { describe, expect, it } from 'vitest';
import type { GroupPage, GroupPerson, GroupSummary } from '#contracts';
import {
  childLine,
  countShows,
  familyCards,
  filterGroups,
  findFamilies,
  groupFiltersFrom,
  groupSearchFor,
  groupSearchText,
  groupSub,
  hereText,
  inDaysText,
  isoToday,
  parentsOf,
  personLine,
  selfAndBelow,
  sortPeople,
  typeCounts,
  upcomingBirthdays,
  upcomingTitle,
  yoursSince
} from './groups.ts';

function group(name: string, extra: Partial<GroupSummary> = {}): GroupSummary {
  return {
    uuid: name.toLowerCase(),
    name,
    type: 'class',
    description: null,
    logo: null,
    parent: null,
    path: [],
    member_count: 0,
    subgroup_count: 0,
    is_followed: false,
    yours: [],
    latitude: null,
    longitude: null,
    ...extra
  };
}

function person(first_name: string, extra: Partial<GroupPerson> = {}): GroupPerson {
  return {
    uuid: first_name.toLowerCase(),
    first_name,
    last_name: 'Berg',
    avatar: null,
    birth_day: null,
    birth_month: null,
    birth_year: null,
    deceased: false,
    family: false,
    is_self: false,
    sensitive: false,
    member: { link_id: 1, title: null, start_date: null, group: null },
    ...extra
  };
}

const ella = { uuid: 'ella', first_name: 'Ella', last_name: 'Nordby', is_self: false };
const me = { uuid: 'me', first_name: 'Kari', last_name: 'Nordby', is_self: true };

describe('selfAndBelow', () => {
  it('is the group and every group under it, never a place to move it to', () => {
    const school = group('Skolen');
    const trinn = group('3. trinn', { parent: { uuid: 'skolen', name: 'Skolen' } });
    const klass = group('3B', { parent: { uuid: '3. trinn', name: '3. trinn' } });
    const other = group('Koret');
    expect(selfAndBelow([school, trinn, klass, other], 'skolen')).toEqual([
      'skolen',
      '3. trinn',
      '3b'
    ]);
    expect(selfAndBelow([school, trinn, klass, other], '3b')).toEqual(['3b']);
  });
});

describe('hereText', () => {
  it('says who of yours is in the group, with the verb for the kind of group', () => {
    expect(hereText('class', [ella])).toBe('Ella går her');
    expect(hereText('company', [me])).toBe('Du jobber her');
    expect(hereText('team', [me, ella])).toBe('Ella og du er med');
    expect(hereText('class', [])).toBe('');
  });
});

describe('the group list', () => {
  const groups = [
    group('3B', { path: ['Lilleby skole'], yours: [ella], member_count: 22 }),
    group('Fosen IKT', { type: 'company', is_followed: true, member_count: 1 }),
    group('Lilleby skole', { type: 'school' })
  ];
  const search = new Map(groups.map((g) => [g.uuid, groupSearchText(g)]));

  it('reads and writes filters in the URL, leaving defaults out', () => {
    const filters = groupFiltersFrom(new URLSearchParams('q=lille&show=odd&type=class'));
    expect(filters).toEqual({ q: 'lille', show: 'all', type: 'class' });
    expect(groupSearchFor({ ...filters, show: 'yours' })).toBe('?q=lille&show=yours&type=class');
    expect(groupSearchFor({ q: ' ', show: 'all', type: null })).toBe('');
  });

  it('searches names, the groups above and your family, without accents', () => {
    const all = { q: '', show: 'all', type: null } as const;
    expect(filterGroups(groups, { ...all, q: 'lilleby' }, search).map((g) => g.name)).toEqual([
      '3B',
      'Lilleby skole'
    ]);
    expect(filterGroups(groups, { ...all, q: 'ella' }, search).map((g) => g.name)).toEqual(['3B']);
    expect(filterGroups(groups, { ...all, show: 'following' }, search)).toHaveLength(1);
    expect(filterGroups(groups, { ...all, type: 'school' }, search)).toHaveLength(1);
    expect(countShows(groups, { ...all, q: 'lilleby' }, search)).toEqual({
      all: 2,
      yours: 1,
      following: 0
    });
  });

  it('counts types and describes each group', () => {
    expect(typeCounts(groups)).toEqual([
      { type: 'company', count: 1 },
      { type: 'class', count: 1 },
      { type: 'school', count: 1 }
    ]);
    expect(groupSub(groups[0] ?? group('x'))).toBe('Lilleby skole · Klasse · 22 medlemmer');
    expect(groupSub(groups[1] ?? group('x'))).toBe('Bedrift · 1 medlem');
  });
});

describe('the group page', () => {
  const now = new Date(2026, 11, 5);
  const page: GroupPage = {
    group: {
      uuid: '3b',
      name: '3B',
      type: 'class',
      description: null,
      notes: null,
      logo: null,
      is_followed: false,
      show_families: true,
      path: [],
      children: [],
      address: null,
      latitude: null,
      longitude: null,
      website: null,
      phone: null,
      email: null,
      org_number: null,
      industry: null
    },
    people: [
      person('Ella', {
        family: true,
        birth_day: 2,
        birth_month: 4,
        birth_year: 2018,
        member: { link_id: 1, title: null, start_date: '2024-08-15T00:00:00.000Z', group: null }
      }),
      person('Kari', { is_self: true, member: null }),
      person('Marte', { member: null }),
      person('Noah', { birth_day: 9, birth_month: 1, birth_year: 2019 }),
      person('Sofie', { birth_day: 7, birth_month: 12 }),
      person('Turid', { member: { link_id: 9, title: 'Lærer', start_date: null, group: null } })
    ],
    families: [
      { child: 'sofie', parents: ['marte'] },
      { child: 'noah', parents: [] },
      { child: 'ella', parents: ['kari'] }
    ],
    others: ['turid'],
    former_count: 0,
    post_count: 0,
    dates: []
  };

  it('puts your family first, then the children by name', () => {
    const cards = familyCards(page);
    expect(cards.map((c) => [c.child.first_name, c.mine])).toEqual([
      ['Ella', true],
      ['Noah', false],
      ['Sofie', false]
    ]);
    expect(findFamilies(cards, 'marte').map((c) => c.child.first_name)).toEqual(['Sofie']);
    expect(findFamilies(cards, ' ')).toHaveLength(3);
  });

  it('describes children and people', () => {
    expect(childLine(page.people[0] ?? person('x'), now)).toBe('8 år · 2. apr.');
    expect(childLine(person('Ukjent'), now)).toBe('');
    const parents = parentsOf(page);
    expect(parents.get('marte')).toEqual(['Sofie']);
    expect(personLine(person('Marte', { member: null }), parents.get('marte'))).toBe(
      'Forelder til Sofie'
    );
    expect(
      personLine(
        person('Ida', {
          member: {
            link_id: 3,
            title: 'Trener',
            start_date: null,
            group: { uuid: 'g', name: 'G9' }
          }
        })
      )
    ).toBe('Trener · I G9');
    expect(sortPeople(page.people).map((p) => p.first_name)).toEqual([
      'Ella',
      'Kari',
      'Marte',
      'Noah',
      'Sofie',
      'Turid'
    ]);
    expect(yoursSince(page)?.getFullYear()).toBe(2024);
  });

  it('lists the children’s birthdays coming up, soonest first', () => {
    const coming = upcomingBirthdays(page, now);
    expect(coming.map((u) => [u.person.first_name, u.inDays, u.age])).toEqual([
      ['Sofie', 2, null],
      ['Noah', 35, 8]
    ]);
    expect(coming.map(upcomingTitle)).toEqual(['Sofie har bursdag', 'Noah fyller 8']);
    expect(upcomingBirthdays(page, now, 366, Infinity).map((u) => u.person.first_name)).toEqual([
      'Sofie',
      'Noah',
      'Ella'
    ]);
    expect([0, 1, 12].map(inDaysText)).toEqual(['I dag', 'I morgen', 'Om 12 dager']);
    expect(isoToday(now)).toBe('2026-12-05');
  });
});
