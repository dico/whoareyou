// Person pages for the fake API (GET /api/contacts/:uuid/profile): a child in the family
// and an acquaintance, seen on 5 December 2026.

/** `uuid` is `owner`'s `type`; stored the same way round (B is A's T). */
const relation = (
  owner: string,
  id: number,
  type: string,
  uuid: string,
  first_name: string,
  extra = {}
) => ({
  relationship_id: id,
  type,
  category: 'family',
  stored: { a: owner, b: uuid, type },
  person: {
    uuid,
    first_name,
    last_name: 'Nordby',
    avatar: null,
    birth_year: null,
    deceased: false,
    ...extra
  }
});

const sections = (extra = {}) => ({
  how_we_know: false,
  contact: false,
  family: false,
  timeline: false,
  notes: false,
  gifts: false,
  ...extra
});

const person = (extra: object) => ({
  nickname: null,
  avatar: null,
  birth_day: null,
  birth_month: null,
  birth_year: null,
  deceased_date: null,
  how_we_met: null,
  notes: null,
  is_favorite: false,
  is_sensitive: false,
  visibility: 'shared',
  is_self: false,
  family: false,
  followed: false,
  context: null,
  ...extra
});

const group = (link_id: number, uuid: string, name: string, type: string, title: string) => ({
  link_id,
  title,
  start_date: null,
  end_date: null,
  company_uuid: uuid,
  company_name: name,
  company_logo: null,
  company_type: type
});

/** A plain person page for someone in the tree who has no page of their own here. */
export function basicProfile(p: {
  uuid: string;
  first_name: string;
  last_name: string | null;
  birth_year: number | null;
}) {
  return {
    person: person({ ...p, family: true }),
    fields: [],
    addresses: [],
    groups: [],
    relations: [],
    household: [],
    recent_posts: [],
    counts: { posts: 0, photos: 0 },
    sections: sections({ family: true }),
    photos: [],
    labels: [],
    life_events: [],
    reminders: []
  };
}

export const PROFILES: Record<
  string,
  { person: Record<string, unknown>; [part: string]: unknown }
> = {
  'p-ella': {
    person: person({
      uuid: 'p-ella',
      first_name: 'Ella',
      last_name: 'Nordby',
      birth_day: 2,
      birth_month: 4,
      birth_year: 2018,
      notes: 'Allergisk mot nøtter. Vil helst ikke ha klær i gave.',
      family: true,
      context: { kind: 'relation', type: 'child' }
    }),
    fields: [],
    addresses: [
      {
        link_id: 1,
        address_id: 1,
        street: 'Fjordgata 12',
        street2: null,
        postal_code: '7010',
        city: 'Trondheim',
        country: null,
        latitude: null,
        longitude: null,
        label: null,
        is_primary: 1,
        moved_in_at: null,
        moved_out_at: null
      }
    ],
    groups: [group(1, 'g-school', 'Lilleby skole', 'school', '3B')],
    relations: [
      relation('p-ella', 1, 'parent', 'p-kari', 'Kari'),
      relation('p-ella', 2, 'parent', 'p-ola', 'Ola'),
      relation('p-ella', 3, 'sibling', 'p-jakob', 'Jakob'),
      relation('p-ella', 4, 'grandparent', 'p-leif', 'Leif'),
      relation('p-ella', 5, 'grandparent', 'p-aud', 'Aud'),
      relation('p-ella', 6, 'grandparent', 'p-marit', 'Marit', { deceased: true }),
      relation('p-ella', 7, 'cousin', 'p-mia', 'Mia')
    ],
    household: [
      { uuid: 'p-ola', first_name: 'Ola', last_name: 'Nordby', avatar: null, address_id: 1 },
      { uuid: 'p-jakob', first_name: 'Jakob', last_name: 'Nordby', avatar: null, address_id: 1 }
    ],
    recent_posts: [
      {
        uuid: 'post-1',
        body: 'Første ordentlige snøen i år! Ella bygde snøhule hele ettermiddagen og insisterte på at hulen måtte ha vindu.',
        post_date: '2026-12-04T15:00:00.000Z',
        author: 'Kari'
      },
      {
        uuid: 'post-2',
        body: 'Skøyter på Theisendammen. Ella holdt seg på beina hele tiden.',
        post_date: '2026-11-22T12:00:00.000Z',
        author: 'Ola'
      }
    ],
    counts: { posts: 48, photos: 126 },
    sections: sections({ family: true, timeline: true, notes: true }),
    photos: [
      { id: 1, file_path: '/uploads/contacts/ella-1.jpg', thumbnail_path: null, is_primary: true },
      { id: 2, file_path: '/uploads/contacts/ella-2.jpg', thumbnail_path: null, is_primary: false }
    ],
    labels: [
      { id: 1, name: 'Dinosaurer', color: null, category: 'interest' },
      { id: 2, name: 'Tegning', color: null, category: 'interest' },
      { id: 3, name: 'Klassen', color: null, category: 'group' }
    ],
    life_events: [
      {
        uuid: 'le-moved',
        type: 'moved',
        icon: null,
        color: null,
        date: '2024-08-01',
        description: 'Til Trondheim',
        remind_annually: false,
        people: [{ uuid: 'p-jakob', first_name: 'Jakob', last_name: 'Nordby' }]
      }
    ],
    // One due in two days (shown), one in March (not yet)
    reminders: [
      { id: 1, title: 'Kjøp skøyter', next_date: '2026-12-07', is_recurring: false },
      { id: 2, title: 'Påmelding til skirenn', next_date: '2027-03-01', is_recurring: false }
    ]
  },
  'p-marte': {
    person: person({
      uuid: 'p-marte',
      first_name: 'Marte',
      last_name: 'Haugen',
      how_we_met: 'Møttes på foreldremøtet i 1. klasse. Kjørte sammen til cupen på Støren i juni.',
      context: {
        kind: 'via',
        type: 'parent',
        person: { uuid: 'p-sofie', first_name: 'Sofie', last_name: 'Haugen' },
        group: { uuid: 'g-class', name: '3B, Lilleby skole' }
      }
    }),
    fields: [
      { id: 1, value: '912 34 567', label: null, type: 'phone', icon: null, protocol: 'tel:' },
      {
        id: 2,
        value: 'marte@example.com',
        label: null,
        type: 'email',
        icon: null,
        protocol: 'mailto:'
      },
      {
        id: 3,
        value: 'https://www.facebook.com/marte.haugen',
        label: null,
        type: 'facebook',
        icon: null,
        protocol: null
      }
    ],
    addresses: [],
    groups: [
      group(2, 'g-class', '3B, Lilleby skole', 'class', 'Forelder'),
      group(3, 'g-team', 'Byåsen J2018', 'team', 'Lagleder')
    ],
    relations: [relation('p-marte', 8, 'child', 'p-sofie', 'Sofie', { last_name: 'Haugen' })],
    household: [],
    recent_posts: [
      {
        uuid: 'post-3',
        body: 'Bursdag hos Sofie. Ella kom hjem med ansiktsmaling og tre godteposer.',
        post_date: '2026-09-12T12:00:00.000Z',
        author: 'Kari'
      }
    ],
    counts: { posts: 4, photos: 0 },
    sections: sections({ how_we_know: true, contact: true, family: true, timeline: true }),
    photos: [],
    labels: [],
    life_events: [],
    reminders: []
  }
};
