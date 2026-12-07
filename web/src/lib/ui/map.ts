// MapView's pins and how they are gathered when they sit close together. In a .ts module so
// pages and their checks see the types, and so the gathering is unit tested without Leaflet.

/** One pin on a MapView. */
export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  /** Shown on hover and read by screen readers: «Fjordgata 12: Marte og Thomas». */
  label: string;
  /** Initials or a short word on the pin. */
  text: string;
  /** A hue (0–359) for the pin, from the name like Avatar's. */
  hue?: number;
  /** A photo instead of the text (already resolved, with the login if it needs one). */
  src?: string | null;
  /**
   * Round for people, square for groups and places, a framed picture for a photo (`src`),
   * a dot for one place on a small map.
   */
  shape?: 'round' | 'square' | 'photo' | 'dot';
  /** A small number on the pin: how many live there. Shown from 2. */
  count?: number;
};

/** A map position and zoom, as kept between visits. */
export type MapView = { lat: number; lng: number; zoom: number };

/** Something with a position on the screen, in pixels at the current zoom. */
export type Placed<T> = { item: T; x: number; y: number };

/** Pins that sit within a pin's width of each other at this zoom, drawn as one with a count. */
export type Cluster<T> = { items: T[]; x: number; y: number };

/** One pass: each point not yet taken gathers the points closer than `distance` to it. */
function gather<T>(points: readonly Placed<T>[], distance: number): Placed<T>[][] {
  const left = [...points];
  const groups: Placed<T>[][] = [];
  for (let seed = left.shift(); seed; seed = left.shift()) {
    const near = [seed];
    for (let i = left.length - 1; i >= 0; i--) {
      const p = left[i];
      if (p && Math.hypot(p.x - seed.x, p.y - seed.y) < distance) {
        near.push(p);
        left.splice(i, 1);
      }
    }
    groups.push(near);
  }
  return groups;
}

/**
 * Gathers points that sit closer than `distance` pixels, then gathers the clusters that still
 * overlap, until none do. Works in the order given, so the same points at the same zoom always
 * give the same clusters and pins do not jump while panning. A cluster sits at the middle of
 * its points.
 */
export function clusterPoints<T>(points: readonly Placed<T>[], distance: number): Cluster<T>[] {
  let clusters: Cluster<T>[] = gather(points, distance).map((near) => ({
    items: near.map((p) => p.item),
    x: near.reduce((sum, p) => sum + p.x, 0) / near.length,
    y: near.reduce((sum, p) => sum + p.y, 0) / near.length
  }));
  for (;;) {
    const merged = gather(
      clusters.map((c) => ({ item: c, x: c.x, y: c.y })),
      distance
    );
    if (merged.length === clusters.length) return clusters;
    clusters = merged.map((near) => {
      const items = near.flatMap((p) => p.item.items);
      const weight = (p: Placed<Cluster<T>>) => p.item.items.length;
      return {
        items,
        x: near.reduce((sum, p) => sum + p.x * weight(p), 0) / items.length,
        y: near.reduce((sum, p) => sum + p.y * weight(p), 0) / items.length
      };
    });
  }
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);

/** The pin's markup for Leaflet's divIcon. Everything from the data is escaped. */
export function pinHtml(marker: MapMarker, selected: boolean): string {
  if (marker.shape === 'dot') return '<span class="pin dot"></span>';
  const inner = marker.src ? `<img src="${escape(marker.src)}" alt="">` : escape(marker.text);
  const count =
    marker.count && marker.count > 1 ? `<span class="count">${marker.count}</span>` : '';
  const classes = ['pin', marker.shape ?? 'round', selected ? 'selected' : ''].join(' ').trim();
  return `<span class="${classes}" style="--h:${marker.hue ?? 230}">${inner}${count}</span>`;
}

/**
 * A cluster's markup: how many are gathered there. A cluster of photos shows the first of
 * them (`src`) with the count on it.
 */
export function clusterHtml(count: number, src?: string | null): string {
  if (src) {
    return `<span class="pin photo stack"><img src="${escape(src)}" alt=""><span class="count">${count}</span></span>`;
  }
  return `<span class="pin cluster">${count}</span>`;
}

/** A photo cluster's picture: the first photo, when every pin in it is a photo. */
export function clusterPhoto(items: readonly MapMarker[]): string | null {
  const [first] = items;
  return first?.src && items.every((m) => m.shape === 'photo') ? first.src : null;
}
