// Groups and the map as the API gives them (GET /api/companies/directory, /api/companies/:uuid/page
// and /api/addresses/map), for the family Nordby on 5 December 2026: Ella is in 3B at Lilleby
// skole and on Byåsen J2018, Kari works at Fosen IKT.

const yours = (uuid: string, first_name: string, last_name: string, is_self = false) => ({
  uuid,
  first_name,
  last_name,
  is_self
});
const ELLA = yours('p-ella', 'Ella', 'Nordby');
const KARI = yours('p-kari', 'Kari', 'Nordby', true);

function summary(uuid: string, name: string, type: string, extra: object = {}) {
  return {
    uuid,
    name,
    type,
    description: null,
    logo: null,
    parent: null,
    path: [] as string[],
    member_count: 0,
    subgroup_count: 0,
    is_followed: false,
    yours: [] as ReturnType<typeof yours>[],
    latitude: null as number | null,
    longitude: null as number | null,
    ...extra
  };
}

export const GROUP_DIRECTORY = {
  groups: [
    summary('g-class', '3B', 'class', {
      parent: { uuid: 'g-school', name: 'Lilleby skole' },
      path: ['Lilleby skole'],
      member_count: 9,
      yours: [ELLA]
    }),
    summary('g-book', 'Bokklubben', 'club', { member_count: 5 }),
    summary('g-team', 'Byåsen J2018', 'team', {
      member_count: 14,
      is_followed: true,
      yours: [ELLA],
      latitude: 63.4072,
      longitude: 10.3517
    }),
    summary('g-work', 'Fosen IKT', 'company', { member_count: 2, yours: [KARI] }),
    summary('g-school', 'Lilleby skole', 'school', {
      member_count: 9,
      subgroup_count: 1,
      yours: [ELLA],
      latitude: 63.4389,
      longitude: 10.4188
    })
  ]
};

type Birth = [day: number | null, month: number | null, year: number | null];

function person(
  uuid: string,
  first_name: string,
  last_name: string,
  birth: Birth = [null, null, null],
  extra: object = {}
) {
  return {
    uuid,
    first_name,
    last_name,
    avatar: null,
    birth_day: birth[0],
    birth_month: birth[1],
    birth_year: birth[2],
    deceased: false,
    family: false,
    is_self: false,
    sensitive: false,
    member: null as null | {
      link_id: number;
      title: string | null;
      start_date: string | null;
      group: null | { uuid: string; name: string };
    },
    ...extra
  };
}

let link = 0;
const member = (title: string | null = null, start_date: string | null = null) => ({
  member: { link_id: ++link, title, start_date, group: null }
});

/** A date of a group's own («Juleavslutning»), or of a group above it (`group`). */
export type FakeDate = {
  id: number;
  title: string;
  date: string;
  time: string | null;
  note: string | null;
  group: { uuid: string; name: string } | null;
};

/** 3B: seven children, their parents (you and Ola among them), and the teacher. */
export const CLASS_PAGE = {
  group: {
    uuid: 'g-class',
    name: '3B',
    type: 'class',
    description: null,
    notes:
      'Bursdager: hele klassen eller alle jentene. Gave rundt 150 kr. Sofie tåler ikke egg, Noah ikke nøtter.',
    logo: null,
    is_followed: false,
    show_families: true,
    path: [{ uuid: 'g-school', name: 'Lilleby skole' }],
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
    person('p-aksel', 'Aksel', 'Fossum', [null, null, 2018], member()),
    person('p-eirik', 'Eirik', 'Fossum'),
    person('p-ella', 'Ella', 'Nordby', [2, 4, 2018], {
      family: true,
      ...member(null, '2024-08-14T22:00:00.000Z')
    }),
    person('p-emil', 'Emil', 'Lie', [17, 12, 2018], member()),
    person('p-ida', 'Ida', 'Berg'),
    person('p-kari', 'Kari', 'Nordby', undefined, { is_self: true }),
    person('p-kjetil', 'Kjetil', 'Ås', undefined, member('Klassekontakt')),
    person('p-marte', 'Marte', 'Haugen'),
    person('p-noah', 'Noah', 'Berg', [9, 1, 2019], member()),
    person('p-nora', 'Nora', 'Bakken', [30, 6, 2018], member()),
    person('p-ola', 'Ola', 'Nordby', undefined, { family: true }),
    person('p-silje', 'Silje', 'Bakken'),
    person('p-sindre', 'Sindre', 'Lund'),
    person('p-sofie', 'Sofie', 'Haugen', [21, 9, 2018], member()),
    person('p-thomas', 'Thomas', 'Haugen'),
    person('p-trine', 'Trine', 'Fossum'),
    person('p-turid', 'Turid', 'Lærer', undefined, member('Kontaktlærer')),
    person('p-vilde', 'Vilde', 'Ås', [3, 2, 2018], member())
  ],
  families: [
    { child: 'p-aksel', parents: ['p-eirik', 'p-trine'] },
    { child: 'p-ella', parents: ['p-kari', 'p-ola'] },
    { child: 'p-emil', parents: [] },
    { child: 'p-noah', parents: ['p-ida', 'p-sindre'] },
    { child: 'p-nora', parents: ['p-silje'] },
    { child: 'p-sofie', parents: ['p-marte', 'p-thomas'] },
    { child: 'p-vilde', parents: ['p-kjetil'] }
  ],
  others: ['p-turid'],
  former_count: 2,
  /** t-hall and the two in CLASS_POSTS (./posts.ts) */
  post_count: 3,
  // Juleavslutning as in draft 07, a parents' meeting that has been, and the school's concert.
  dates: [
    {
      id: 1,
      title: 'Foreldremøte',
      date: '2026-11-12',
      time: '18:00',
      note: 'I klasserommet',
      group: null
    },
    {
      id: 2,
      title: 'Juleavslutning',
      date: '2026-12-17',
      time: '17:00',
      note: 'I gymsalen · ta med kake',
      group: null
    },
    {
      id: 3,
      title: 'Vinterkonsert',
      date: '2027-02-10',
      time: null,
      note: null,
      group: { uuid: 'g-school', name: 'Lilleby skole' }
    }
  ] as FakeDate[]
};

/** Fosen IKT: a workplace, so no families; it opens on «Personer». */
export const WORK_PAGE = {
  group: {
    ...CLASS_PAGE.group,
    uuid: 'g-work',
    name: 'Fosen IKT',
    type: 'company',
    notes: null,
    show_families: false,
    path: []
  },
  people: [
    person('p-kari', 'Kari', 'Nordby', [3, 3, 1987], { is_self: true, ...member('Utvikler') }),
    person('p-lise', 'Lise', 'Aune', [20, 12, 1990], member('Prosjektleder'))
  ],
  families: null,
  others: [],
  former_count: 0,
  post_count: 0,
  dates: [] as FakeDate[]
};

const at = (uuid: string, first_name: string, last_name: string, label: string | null = null) => ({
  uuid,
  first_name,
  last_name,
  label
});

/** Homes with a position (GET /api/addresses/map). */
export const ADDRESS_MAP = {
  addresses: [
    {
      address_id: 1,
      street: 'Fjordgata 12',
      postal_code: '7010',
      city: 'Trondheim',
      latitude: 63.4339,
      longitude: 10.4017,
      contacts: [
        at('p-kari', 'Kari', 'Nordby'),
        at('p-ola', 'Ola', 'Nordby'),
        at('p-ella', 'Ella', 'Nordby')
      ]
    },
    {
      address_id: 2,
      street: 'Fjordgata 14',
      postal_code: '7010',
      city: 'Trondheim',
      latitude: 63.4342,
      longitude: 10.4031,
      contacts: [at('p-mona', 'Mona', 'Strand')]
    },
    {
      address_id: 3,
      street: 'Lillebyveien 4',
      postal_code: '7036',
      city: 'Trondheim',
      latitude: 63.4241,
      longitude: 10.4402,
      contacts: [at('p-marte', 'Marte', 'Haugen'), at('p-sofie', 'Sofie', 'Haugen')]
    },
    {
      address_id: 4,
      street: 'Bakkegata 1',
      postal_code: '7014',
      city: 'Trondheim',
      latitude: 63.4318,
      longitude: 10.4085,
      contacts: [at('p-lise', 'Lise', 'Aune')]
    },
    {
      address_id: 5,
      street: 'Hyttestien 3',
      postal_code: '7340',
      city: 'Oppdal',
      latitude: 62.5945,
      longitude: 9.6912,
      contacts: [at('p-leif', 'Leif', 'Nordby', 'Hytta')]
    }
  ]
};
