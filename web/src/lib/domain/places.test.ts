import { describe, expect, it } from 'vitest';
import type {
  ContactDirectory,
  DirectoryPerson,
  GroupSummary,
  MapAddress,
  MapPhoto
} from '#contracts';
import {
  countsText,
  filterPlaces,
  mapParamsFrom,
  mapSearchFor,
  markersFor,
  namesText,
  photoLabel,
  placeCounts,
  placesFrom,
  pointOf
} from './places.ts';

function person(first_name: string, extra: Partial<DirectoryPerson> = {}): DirectoryPerson {
  return {
    uuid: first_name.toLowerCase(),
    first_name,
    last_name: 'Haugen',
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

const ref = (first_name: string, last_name = 'Haugen') => ({
  uuid: first_name.toLowerCase(),
  first_name,
  last_name,
  label: null
});

const addresses: MapAddress[] = [
  {
    address_id: 1,
    street: 'Fjordgata 12',
    postal_code: '7010',
    city: 'Trondheim',
    latitude: 63.43,
    longitude: 10.39,
    contacts: [ref('Marte'), ref('Thomas')]
  },
  {
    address_id: 2,
    street: 'Lillebyveien 4',
    postal_code: null,
    city: 'Trondheim',
    latitude: 63.44,
    longitude: 10.45,
    contacts: [ref('Kari', 'Nordby'), ref('Ola', 'Nordby')]
  }
];

const directory: ContactDirectory = {
  self_uuid: 'kari',
  people: [
    person('Marte', { avatar: '/uploads/m.jpg' }),
    person('Thomas'),
    person('Ola', { last_name: 'Nordby', family: true })
  ],
  groups: [],
  labels: []
};

const group: GroupSummary = {
  uuid: 'lilleby',
  name: 'Lilleby skole',
  type: 'school',
  description: null,
  logo: null,
  parent: null,
  path: [],
  member_count: 3,
  subgroup_count: 1,
  is_followed: false,
  yours: [],
  latitude: 63.45,
  longitude: 10.4
};

const photo = (id: number, extra: Partial<MapPhoto> = {}): MapPhoto => ({
  id,
  post_uuid: `post${id}`,
  latitude: 62.6,
  longitude: 9.7,
  file_path: `/uploads/${id}.jpg`,
  medium_path: null,
  thumbnail_path: `/uploads/${id}_thumb.jpg`,
  taken_at: null,
  post_date: '2026-12-04T15:20:00.000Z',
  body: '',
  place: null,
  about: null,
  people: [],
  close: true,
  ...extra
});

describe('the map', () => {
  const places = placesFrom(addresses, directory, [group, { ...group, uuid: 'x', latitude: null }]);

  it('reads and writes the URL, leaving defaults out', () => {
    const p = mapParamsFrom(new URLSearchParams('q=fjord&show=close&hide=groups,odd&at=a1'));
    expect(p).toEqual({ q: 'fjord', show: 'close', hide: ['groups'], at: 'a1' });
    expect(mapSearchFor(p)).toBe('?q=fjord&show=close&hide=groups&at=a1');
    expect(mapSearchFor({ q: '', show: 'all', hide: [], at: null })).toBe('');
  });

  it('joins addresses with people and keeps groups that have a position', () => {
    expect(places.map((p) => [p.id, p.title, p.sub])).toEqual([
      ['a1', 'Marte og Thomas Haugen', 'Fjordgata 12, 7010 Trondheim'],
      ['a2', 'Kari og Ola Nordby', 'Lillebyveien 4, Trondheim'],
      ['glilleby', 'Lilleby skole', 'Skole · 3 medlemmer']
    ]);
    expect(places[1]?.people.map((p) => [p.first_name, p.is_self, p.close])).toEqual([
      ['Kari', true, true],
      ['Ola', false, true]
    ]);
    expect(namesText([ref('Marte'), ref('Per', 'Berg')])).toBe('Marte Haugen og Per Berg');
    expect(pointOf({ latitude: '63.43', longitude: 10.39 })).toEqual({ lat: 63.43, lng: 10.39 });
    expect(pointOf({ latitude: null, longitude: 10 })).toBeNull();
    expect(pointOf({ latitude: '0', longitude: '0' })).toBeNull();
  });

  it('filters by search, closeness and layers', () => {
    const all = { q: '', show: 'all', hide: [], at: null } as const;
    expect(filterPlaces(places, { ...all, q: 'thomas' }).map((p) => p.id)).toEqual(['a1']);
    expect(filterPlaces(places, { ...all, show: 'close' }).map((p) => p.id)).toEqual(['a2']);
    expect(filterPlaces(places, { ...all, hide: ['people'] }).map((p) => p.id)).toEqual([
      'glilleby'
    ]);
    expect(placeCounts(places)).toEqual({ people: 4, places: 3, photos: 0 });
  });

  it('makes a pin per place with a face and how many live there', () => {
    const [first, , school] = markersFor(places, (path) => path);
    expect(first).toMatchObject({
      id: 'a1',
      text: 'MH',
      src: '/uploads/m.jpg',
      shape: 'round',
      count: 2,
      label: 'Fjordgata 12, 7010 Trondheim: Marte, Thomas'
    });
    expect(school).toMatchObject({ shape: 'square', count: 0, text: 'LS' });
  });
});

describe('photos on the map', () => {
  const ella = { uuid: 'ella', first_name: 'Ella', last_name: 'Nordby', avatar: null, close: true };
  const marte = { uuid: 'marte', first_name: 'Marte', last_name: 'Haugen', avatar: null };
  const places = placesFrom(
    addresses,
    directory,
    [],
    [
      photo(7, {
        taken_at: '2026-12-04',
        body: `Snø med @[ella:Ella] på hytta`,
        place: 'Hytta, Oppdal',
        people: [ella]
      }),
      photo(8, { about: { ...marte, close: false }, close: false }),
      photo(9)
    ]
  );

  it('become places with the day, who is on them and where', () => {
    expect(places.slice(2).map((p) => [p.id, p.kind, p.title, p.sub])).toEqual([
      ['p7', 'photo', '4. desember 2026', 'Ella · Hytta, Oppdal'],
      ['p8', 'photo', '4. desember 2026', 'Marte Haugen'],
      ['p9', 'photo', '4. desember 2026', '']
    ]);
    expect(photoLabel(places[2] ?? { title: '', sub: '' })).toBe(
      'Bilde fra 4. desember 2026: Ella · Hytta, Oppdal'
    );
    expect(photoLabel(places[4] ?? { title: '', sub: '' })).toBe('Bilde fra 4. desember 2026');
  });

  it('are found by text and place, follow Nære and have their own layer', () => {
    const all = { q: '', show: 'all', hide: [], at: null } as const;
    const ids = (p: Parameters<typeof filterPlaces>[1]) => filterPlaces(places, p).map((x) => x.id);
    expect(ids({ ...all, q: 'hytta sno' })).toEqual(['p7']);
    expect(ids({ ...all, show: 'close' })).toEqual(['a2', 'p7', 'p9']);
    expect(ids({ ...all, hide: ['photos'] })).toEqual(['a1', 'a2']);
    expect(ids({ ...all, hide: ['people'] })).toEqual(['p7', 'p8', 'p9']);
  });

  it('are counted apart from places', () => {
    expect(placeCounts(places)).toEqual({ people: 4, places: 2, photos: 3 });
    expect(countsText(placeCounts(places))).toBe('4 personer på 2 steder · 3 bilder');
    expect(countsText({ people: 0, places: 0, photos: 3 })).toBe('3 bilder');
    expect(countsText({ people: 4, places: 2, photos: 0 })).toBe('4 personer på 2 steder');
  });

  it('get a pin with the photo', () => {
    expect(markersFor(places, (path) => path)[2]).toEqual({
      id: 'p7',
      lat: 62.6,
      lng: 9.7,
      label: 'Bilde fra 4. desember 2026: Ella · Hytta, Oppdal',
      text: '',
      src: '/uploads/7_thumb.jpg',
      shape: 'photo'
    });
  });
});
