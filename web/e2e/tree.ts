// The family graph for the fake API (GET /api/relationships/graph): the Nordby family from
// draft 05-slektstre, seen on 5 December 2026. Kari is you; Jonas is in the middle in most
// tests. People shared with profiles.ts keep the same uuids.

const person = (
  uuid: string,
  first_name: string,
  last_name: string | null,
  birth_year: number | null,
  death_year: number | null = null
) => ({
  uuid,
  first_name,
  last_name,
  avatar: null,
  birth_year,
  deceased: death_year !== null,
  death_year
});

let id = 100;
/** b is a's type (as stored). */
const rel = (a: string, type: string, b: string, category = 'family') => ({
  id: ++id,
  a,
  b,
  type,
  category,
  ended: false
});

const parents = (child: string, ...of: string[]) => of.map((p) => rel(child, 'parent', p));

export const GRAPH = {
  self_uuid: 'p-kari',
  people: [
    person('p-johan', 'Johan', 'Nordby', 1920, 2004),
    person('p-marit', 'Marit', 'Nordby', 1924, 2015),
    person('p-aud', 'Aud', 'Nordby', 1951),
    person('p-leif', 'Leif', 'Nordby', 1949),
    person('p-randi', 'Randi', 'Lie', 1953),
    person('p-tor', 'Tor', 'Lie', 1950, 2021),
    person('p-kari', 'Kari', 'Nordby', 1983),
    person('p-ola', 'Ola', 'Nordby', 1981),
    person('p-per', 'Per', 'Nordby', 1984),
    person('p-line', 'Line', 'Nordby', 1985),
    person('p-hanne', 'Hanne', 'Lie', 1988),
    person('p-sverre', 'Sverre', 'Moe', 1986),
    person('p-ella', 'Ella', 'Nordby', 2018),
    person('p-emil', 'Emil', 'Nordby', 2021),
    person('p-jonas-n', 'Jonas', 'Nordby', 2017),
    person('p-ingrid', 'Ingrid', 'Nordby', 2020),
    person('p-mia', 'Mia', 'Moe', 2016),
    person('p-oskar', 'Oskar', 'Moe', 2020),
    person('p-marte', 'Marte', 'Haugen', 1987)
  ],
  relationships: [
    rel('p-johan', 'spouse', 'p-marit'),
    ...parents('p-leif', 'p-johan', 'p-marit'),
    rel('p-leif', 'spouse', 'p-aud'),
    ...parents('p-ola', 'p-leif', 'p-aud'),
    ...parents('p-per', 'p-leif', 'p-aud'),
    rel('p-tor', 'spouse', 'p-randi'),
    ...parents('p-line', 'p-tor', 'p-randi'),
    ...parents('p-hanne', 'p-tor', 'p-randi'),
    rel('p-ola', 'spouse', 'p-kari'),
    ...parents('p-ella', 'p-ola', 'p-kari'),
    ...parents('p-emil', 'p-ola', 'p-kari'),
    rel('p-per', 'spouse', 'p-line'),
    ...parents('p-jonas-n', 'p-per', 'p-line'),
    ...parents('p-ingrid', 'p-per', 'p-line'),
    rel('p-hanne', 'partner', 'p-sverre'),
    ...parents('p-mia', 'p-hanne', 'p-sverre'),
    ...parents('p-oskar', 'p-hanne', 'p-sverre'),
    rel('p-kari', 'friend', 'p-marte', 'social')
  ]
};

export const RELATIONSHIP_TYPES = {
  types: [
    { id: 1, name: 'parent', inverse_name: 'child', category: 'family' },
    { id: 3, name: 'sibling', inverse_name: 'sibling', category: 'family' },
    { id: 4, name: 'spouse', inverse_name: 'spouse', category: 'family' },
    { id: 5, name: 'partner', inverse_name: 'partner', category: 'family' },
    { id: 20, name: 'friend', inverse_name: 'friend', category: 'social' },
    { id: 30, name: 'colleague', inverse_name: 'colleague', category: 'professional' }
  ]
};
