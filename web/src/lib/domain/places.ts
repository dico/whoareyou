// The map's logic, apart from the page so it can be unit tested: addresses (with who lives
// there), groups and photos with a position become places, the search and Alle / Nære pick
// some, and each place becomes a pin. Who is close comes from the backend (the person
// directory's family and followed, and the timeline's rule for photos); this only joins and
// filters.
import type { ContactDirectory, GroupSummary, MapAddress, MapPhoto } from '#contracts';
import { t } from '#lib/i18n/i18n.svelte.ts';
import { hueFor, initials } from '#lib/ui/avatar.ts';
import { formatList, formatLongDate, parseDay } from '#lib/ui/format.ts';
import type { MapMarker } from '#lib/ui/map.ts';
import { groupSub } from './groups.ts';
import { fold, fullName } from './people.ts';
import { nameOf, plainText } from './posts.ts';

export type MapShow = 'all' | 'close';
export type MapLayer = 'people' | 'groups' | 'photos';
export const MAP_LAYERS: readonly MapLayer[] = ['people', 'groups', 'photos'];

/** The map's URL: ?q= search, ?show=close, ?hide=groups,photos, ?at= the selected place. */
export type MapParams = { q: string; show: MapShow; hide: readonly MapLayer[]; at: string | null };

export function mapParamsFrom(params: Pick<URLSearchParams, 'get'>): MapParams {
  const hide = (params.get('hide') ?? '')
    .split(',')
    .filter((l): l is MapLayer => MAP_LAYERS.includes(l as MapLayer));
  return {
    q: params.get('q') ?? '',
    show: params.get('show') === 'close' ? 'close' : 'all',
    hide,
    at: params.get('at') || null
  };
}

/** The query string, leaving defaults out so plain /map stays plain. */
export function mapSearchFor(p: Partial<MapParams>): string {
  const params = new URLSearchParams();
  if (p.q?.trim()) params.set('q', p.q.trim());
  if (p.show === 'close') params.set('show', 'close');
  if (p.hide?.length) params.set('hide', p.hide.join(','));
  if (p.at) params.set('at', p.at);
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** The pin id of an address, as in ?at= and the person page's small map. */
export const addressPlaceId = (addressId: number) => `a${addressId}`;
export const groupPlaceId = (uuid: string) => `g${uuid}`;
const photoPlaceId = (id: number) => `p${id}`;

export type PlacePerson = {
  uuid: string;
  first_name: string;
  last_name: string | null;
  avatar: string | null;
  /** The address's label for them («Hytta»), if any. */
  label: string | null;
  is_self: boolean;
  /** You, family, or followed. */
  close: boolean;
};

export type Place = {
  id: string;
  kind: 'address' | 'group' | 'photo';
  lat: number;
  lng: number;
  /** «Marte og Thomas Haugen», the group's name, or the day a photo was taken. */
  title: string;
  /** «Fjordgata 12, 7010 Trondheim», the group's kind and size, or who is on a photo. */
  sub: string;
  /** Who lives there (addresses only). */
  people: PlacePerson[];
  group: GroupSummary | null;
  photo: MapPhoto | null;
  /** Folded text for the search. */
  search: string;
};

/** A position from an address as the person page has it (numbers or strings), if it has one. */
export function pointOf(a: {
  latitude: string | number | null;
  longitude: string | number | null;
}): { lat: number; lng: number } | null {
  const lat = Number(a.latitude);
  const lng = Number(a.longitude);
  if (a.latitude === null || a.longitude === null || !lat || !lng) return null;
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/** «Fjordgata 12, 7010 Trondheim» */
export function addressLine(a: Pick<MapAddress, 'street' | 'postal_code' | 'city'>): string {
  const place = [a.postal_code, a.city].filter(Boolean).join(' ');
  return [a.street, place].filter(Boolean).join(', ');
}

/** «Marte og Thomas Haugen» when they share a last name, else «Marte Haugen og Per Berg». */
export function namesText(people: readonly { first_name: string; last_name: string | null }[]) {
  const last = people[0]?.last_name ?? null;
  if (people.length > 1 && last && people.every((p) => p.last_name === last)) {
    return `${formatList(people.map((p) => p.first_name))} ${last}`;
  }
  return formatList(people.map(fullName));
}

/** The day a photo was taken (from the file), else the post's date. */
function photoDay(photo: MapPhoto): Date {
  return photo.taken_at ? parseDay(photo.taken_at) : new Date(photo.post_date);
}

/** «Ella og Ola · Oppdal»: who is on the photo's post and where (empty when neither). */
export function photoSub(photo: MapPhoto): string {
  const people = [photo.about, ...photo.people].filter((p) => p !== null);
  const who = people.length ? formatList(people.map(nameOf)) : null;
  return [who, photo.place].filter(Boolean).join(' · ');
}

/** «Bilde fra 4. desember 2026: Ella og Ola · Hytta, Oppdal», for a photo's pin and button. */
export function photoLabel(place: Pick<Place, 'title' | 'sub'>): string {
  return [t('map.photoFrom', { date: place.title }), place.sub].filter(Boolean).join(': ');
}

/** Addresses, groups and photos with a position, joined with the person directory. */
export function placesFrom(
  addresses: readonly MapAddress[],
  directory: ContactDirectory | undefined,
  groups: readonly GroupSummary[],
  photos: readonly MapPhoto[] = []
): Place[] {
  const known = new Map(directory?.people.map((p) => [p.uuid, p]) ?? []);
  const self = directory?.self_uuid ?? null;
  const places: Place[] = [];
  for (const a of addresses) {
    const people = a.contacts.map((c): PlacePerson => {
      const p = known.get(c.uuid);
      const isSelf = c.uuid === self;
      return {
        uuid: c.uuid,
        first_name: c.first_name,
        last_name: c.last_name,
        avatar: p?.avatar ?? null,
        label: c.label,
        is_self: isSelf,
        close: isSelf || Boolean(p && (p.family || p.followed))
      };
    });
    if (people.length === 0) continue;
    const line = addressLine(a);
    places.push({
      id: addressPlaceId(a.address_id),
      kind: 'address',
      lat: a.latitude,
      lng: a.longitude,
      title: namesText(people),
      sub: line,
      people,
      group: null,
      photo: null,
      search: fold([line, ...people.map(fullName), ...people.map((p) => p.label)].join(' '))
    });
  }
  for (const g of groups) {
    if (g.latitude === null || g.longitude === null) continue;
    places.push({
      id: groupPlaceId(g.uuid),
      kind: 'group',
      lat: g.latitude,
      lng: g.longitude,
      title: g.name,
      sub: groupSub(g),
      people: [],
      group: g,
      photo: null,
      search: fold([g.name, ...g.path].join(' '))
    });
  }
  for (const photo of photos) {
    const people = [photo.about, ...photo.people].filter((p) => p !== null);
    places.push({
      id: photoPlaceId(photo.id),
      kind: 'photo',
      lat: photo.latitude,
      lng: photo.longitude,
      title: formatLongDate(photoDay(photo)),
      sub: photoSub(photo),
      people: [],
      group: null,
      photo,
      search: fold([plainText(photo.body), photo.place, ...people.map(fullName)].join(' '))
    });
  }
  return places;
}

const LAYER_OF: Record<Place['kind'], MapLayer> = {
  address: 'people',
  group: 'groups',
  photo: 'photos'
};

/**
 * The places to show: the layers that are on, the search, and with «Nære» only those where
 * someone close lives (and only them), groups you follow or have family in, and photos the
 * timeline would show under «Nære».
 */
export function filterPlaces(places: readonly Place[], p: MapParams): Place[] {
  const words = fold(p.q.trim()).split(/\s+/).filter(Boolean);
  const out: Place[] = [];
  for (const place of places) {
    if (p.hide.includes(LAYER_OF[place.kind])) continue;
    if (!words.every((w) => place.search.includes(w))) continue;
    if (p.show === 'close') {
      if (place.photo) {
        if (!place.photo.close) continue;
      } else if (place.group) {
        if (!place.group.is_followed && place.group.yours.length === 0) continue;
      } else {
        const people = place.people.filter((x) => x.close);
        if (people.length === 0) continue;
        out.push({ ...place, people, title: namesText(people) });
        continue;
      }
    }
    out.push(place);
  }
  return out;
}

export type PlaceCounts = { people: number; places: number; photos: number };

/** How many people, places and photos are shown, for «12 personer på 9 steder · 3 bilder». */
export function placeCounts(places: readonly Place[]): PlaceCounts {
  const people = new Set(places.flatMap((p) => p.people.map((x) => x.uuid)));
  const photos = places.filter((p) => p.kind === 'photo').length;
  return { people: people.size, places: places.length - photos, photos };
}

/** «12 personer på 9 steder», with «· 3 bilder» when photos are shown (or only the photos). */
export function countsText(c: PlaceCounts): string {
  if (c.photos === 0) return t('map.summary', c);
  const photos = t('map.photoCount', { count: c.photos });
  return c.places === 0 ? photos : `${t('map.summary', c)} · ${photos}`;
}

/** A pin per place: the first resident's face (or initials) and how many live there, or the photo. */
export function markersFor(
  places: readonly Place[],
  photo: (path: string | null) => string | null
): MapMarker[] {
  return places.map((place): MapMarker => {
    if (place.photo) {
      const p = place.photo;
      return {
        id: place.id,
        lat: place.lat,
        lng: place.lng,
        label: photoLabel(place),
        text: '',
        src: photo(p.thumbnail_path ?? p.medium_path ?? p.file_path),
        shape: 'photo'
      };
    }
    const first = place.people[0];
    const name = first ? fullName(first) : place.title;
    return {
      id: place.id,
      lat: place.lat,
      lng: place.lng,
      label: place.group
        ? `${place.title}: ${place.sub}`
        : `${place.sub}: ${place.people.map((p) => (p.is_self ? t('map.you') : p.first_name)).join(', ')}`,
      text: initials(name),
      hue: hueFor(name),
      src: first ? photo(first.avatar) : null,
      shape: place.group ? 'square' : 'round',
      count: place.people.length
    };
  });
}
