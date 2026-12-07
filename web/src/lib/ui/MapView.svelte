<!--
  A map with pins: people where they live, groups where they meet, photos where they were
  taken. Leaflet with OpenStreetMap tiles, loaded only when a map is shown (leaflet.ts). Pins
  that sit close together at the current zoom are gathered into one with a count (a cluster of
  photos shows the first one); a tap on it zooms in, or, when zooming in would not split it
  (the same spot), hands its pins to `onpick` for a list. The selected pin is never gathered. Zoom and «fit all» buttons sit in the corner. With `interactive={false}`
  it is a small still picture of one place (the person page's «Bor»), the draft's ".mini-map".
  The map keeps the user's view: it fits the pins only the first time (when no view was kept),
  with the fit button, when a newly selected pin is out of view, or when `revealKey` changes
  (a new search) and none of the pins is in view. New pins from a filter or a layer never move
  it. `inset` is what covers the bottom of the map (a panel peeking on a phone): fitting, «in
  view» and the map's credit leave it out. The page can call fit(), zoomBy(step) and show(id)
  (bind:this). Tiles are dimmed in the dark theme. Pins and their markup: map.ts.
  Design: _design/a-oversikt/02-person.html ".mini-map"; v1 frontend/js/pages/map.js.
-->
<script lang="ts">
  import type * as Leaflet from 'leaflet';
  import { onMount, untrack } from 'svelte';
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import Scan from '@lucide/svelte/icons/scan';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import {
    clusterHtml,
    clusterPhoto,
    clusterPoints,
    pinHtml,
    type MapMarker,
    type MapView as View
  } from './map.ts';

  let {
    markers,
    selected = null,
    onselect,
    onpick,
    label,
    interactive = true,
    revealKey = '',
    inset = 0,
    storageKey,
    zoom: startZoom = 15
  }: {
    markers: readonly MapMarker[];
    /** The id of the selected pin: drawn larger, never gathered, kept in view. */
    selected?: string | null;
    onselect?: (id: string) => void;
    /** A cluster that zooming in would not split was tapped: the ids of its pins. */
    onpick?: (ids: string[]) => void;
    /** The map's accessible name. */
    label: string;
    /** false: a still picture without buttons, drag or zoom. */
    interactive?: boolean;
    /** When this changes (a new search) and none of the pins is in view, the map fits them. */
    revealKey?: string;
    /** Pixels at the bottom covered by something on top of the map, such as a peeking panel. */
    inset?: number;
    /** Keeps where the map was between visits ('way2-map:<key>'). */
    storageKey?: string;
    /** The zoom for a single pin. */
    zoom?: number;
  } = $props();

  const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const MAX_ZOOM = 19;
  /** Pins closer than this many pixels are gathered. */
  const CELL = 44;
  const PIN = 36;
  const SELECTED_PIN = 44;
  /** Where the map starts with no pins and nothing kept (Oslo, as v1). */
  const HOME: View = { lat: 59.9, lng: 10.75, zoom: 10 };

  let el: HTMLDivElement;
  let L: typeof Leaflet | null = $state(null);
  let map: Leaflet.Map | null = null;
  let layer: Leaflet.LayerGroup | null = null;
  let level = $state(0);
  /** Whether a view was kept from the last visit, read before the map moves at all. */
  let kept = false;
  /** The first view is set (kept, or fitted to the first pins). */
  let placed = false;
  let revealedFor = '';
  let shownFor: string | null = null;
  /** A pin tapped on the map: it is in view already, so selecting it does not move the map. */
  let tapped: string | null = null;

  const key = $derived(storageKey ? `way2-map:${storageKey}` : null);

  function savedView(): View | null {
    if (!key) return null;
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<View> | null;
      return v &&
        typeof v.lat === 'number' &&
        typeof v.lng === 'number' &&
        typeof v.zoom === 'number'
        ? { lat: v.lat, lng: v.lng, zoom: v.zoom }
        : null;
    } catch {
      return null;
    }
  }

  onMount(() => {
    let gone = false;
    let resize: ResizeObserver | null = null;
    void import('./leaflet.ts').then(({ default: lib }) => {
      if (gone) return;
      const still = !interactive;
      const m = lib.map(el, {
        zoomControl: false,
        attributionControl: true,
        dragging: !still,
        touchZoom: !still,
        scrollWheelZoom: !still,
        doubleClickZoom: !still,
        boxZoom: !still,
        keyboard: !still,
        maxZoom: MAX_ZOOM
      });
      m.attributionControl.setPrefix(false);
      lib
        .tileLayer(TILES, {
          maxZoom: MAX_ZOOM,
          // A still map may sit inside a link, so its credit is plain text.
          attribution: still
            ? t('map.attribution')
            : `<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">${t('map.attribution')}</a>`
        })
        .addTo(m);
      const saved = interactive ? savedView() : null;
      kept = saved !== null;
      const start = saved ?? HOME;
      m.setView([start.lat, start.lng], start.zoom);
      m.on('zoomend', () => (level = m.getZoom()));
      m.on('moveend', () => {
        if (!key || still) return;
        const c = m.getCenter();
        localStorage.setItem(key, JSON.stringify({ lat: c.lat, lng: c.lng, zoom: m.getZoom() }));
      });
      layer = lib.layerGroup().addTo(m);
      map = m;
      level = m.getZoom();
      // A panel dragged wider, or a phone turned: Leaflet must measure again.
      resize = new ResizeObserver(() => m.invalidateSize());
      resize.observe(el);
      L = lib;
    });
    return () => {
      gone = true;
      resize?.disconnect();
      map?.remove();
      map = null;
      layer = null;
    };
  });

  /** The map's centre that puts this point in the middle of the part that is not covered. */
  function centreFor(at: [number, number], zoom: number): Leaflet.LatLng | [number, number] {
    if (!map || !inset) return at;
    return map.unproject(map.project(at, zoom).add([0, inset / 2]), zoom);
  }

  /** What can be seen: the map without the covered strip at the bottom. */
  function visibleBounds(): Leaflet.LatLngBounds | null {
    if (!map || !L) return null;
    const size = map.getSize();
    return L.latLngBounds(
      map.containerPointToLatLng([0, 0]),
      map.containerPointToLatLng([size.x, Math.max(0, size.y - inset)])
    );
  }

  /** Fits these pins in view (or centres the one pin). */
  function fitTo(pins: readonly MapMarker[]) {
    if (!map || !L || pins.length === 0) return;
    if (pins.length === 1) {
      const only = pins[0];
      if (only) map.setView(centreFor([only.lat, only.lng], startZoom), startZoom);
      return;
    }
    const bounds = L.latLngBounds(pins.map((m) => [m.lat, m.lng] as [number, number]));
    map.fitBounds(bounds, {
      paddingTopLeft: [PIN, PIN],
      paddingBottomRight: [PIN, PIN + inset],
      maxZoom: startZoom
    });
  }

  /** Fits all pins in view (or centres the one pin). */
  export function fit() {
    fitTo(markers);
  }

  /** Zooms one step in (1) or out (-1). */
  export function zoomBy(step: number) {
    map?.setZoom(map.getZoom() + step);
  }

  /** Brings a pin into view without changing the zoom, unless it is gathered with others. */
  export function show(id: string) {
    const marker = markers.find((m) => m.id === id);
    if (!map || !marker) return;
    const at: [number, number] = [marker.lat, marker.lng];
    if (map.getZoom() < 13) {
      const zoom = Math.max(map.getZoom(), 14);
      map.setView(centreFor(at, zoom), zoom);
    } else if (!visibleBounds()?.pad(-0.1).contains(at)) {
      map.panTo(centreFor(at, map.getZoom()));
    }
  }

  /** Pins other than the selected one (which stays on the map whatever the filters say). */
  const others = () => markers.filter((p) => p.id !== selected);

  function anyInView(pins: readonly MapMarker[]): boolean {
    const view = visibleBounds();
    return Boolean(view && pins.some((p) => view.contains([p.lat, p.lng])));
  }

  // Where the map looks. The first pins fit it, unless a view was kept from the last visit (a
  // search in the address still fits when nothing it found is in that view) or a pin is
  // selected (a link from the person page), which is brought into view. After that it moves
  // only for a new search that found nothing in view, and to bring a pin picked from a list
  // into view. Pins coming and going with filters and layers never move it.
  $effect(() => {
    const id = selected;
    const reveal = revealKey;
    if (!L || !map || markers.length === 0) return;
    untrack(() => {
      const found = others();
      if (!placed) {
        placed = true;
        revealedFor = reveal;
        shownFor = id;
        if (id && markers.some((p) => p.id === id)) show(id);
        else if (!kept) fit();
        else if (reveal && found.length && !anyInView(found)) fitTo(found);
        return;
      }
      if (reveal !== revealedFor) {
        revealedFor = reveal;
        if (found.length && !anyInView(found)) fitTo(found);
      }
      if (id !== shownFor) {
        shownFor = id;
        if (id && id !== tapped) show(id);
      }
      tapped = null;
    });
  });

  // Draws the pins, gathered by what is close at this zoom.
  $effect(() => {
    const lib = L;
    const m = map;
    const group = layer;
    if (!lib || !m || !group) return;
    const zoom = level;
    group.clearLayers();

    const loose = markers.filter((p) => p.id !== selected);
    const pick = markers.find((p) => p.id === selected);
    // Also at the closest zoom: pins on the same spot (photos taken at home) become one.
    const gather = interactive;
    const placed = loose.map((p) => {
      const at = m.project([p.lat, p.lng], zoom);
      return { item: p, x: at.x, y: at.y };
    });
    const clusters = gather
      ? clusterPoints(placed, CELL)
      : placed.map((p) => ({ items: [p.item], x: p.x, y: p.y }));

    for (const c of clusters) {
      const [one] = c.items;
      if (c.items.length === 1 && one) addPin(lib, group, one, false);
      else addCluster(lib, m, group, c.items, m.unproject([c.x, c.y], zoom));
    }
    if (pick) addPin(lib, group, pick, true);
  });

  function addPin(lib: typeof Leaflet, group: Leaflet.LayerGroup, p: MapMarker, on: boolean) {
    const size = p.shape === 'dot' ? 28 : on ? SELECTED_PIN : PIN;
    const marker = lib.marker([p.lat, p.lng], {
      icon: lib.divIcon({
        html: pinHtml(p, on),
        className: 'map-icon',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2]
      }),
      keyboard: interactive,
      interactive,
      title: interactive ? p.label : '',
      zIndexOffset: on ? 1000 : 0,
      riseOnHover: true
    });
    if (onselect) {
      marker.on('click', () => {
        tapped = p.id;
        onselect(p.id);
      });
    }
    marker.addTo(group);
    const node = marker.getElement();
    if (node && interactive) {
      node.setAttribute('role', 'button');
      node.setAttribute('aria-label', p.label);
      if (on) node.setAttribute('aria-pressed', 'true');
    }
  }

  function addCluster(
    lib: typeof Leaflet,
    m: Leaflet.Map,
    group: Leaflet.LayerGroup,
    items: MapMarker[],
    at: Leaflet.LatLng
  ) {
    const photo = clusterPhoto(items);
    const text = t(photo ? 'map.clusterPhotos' : 'map.cluster', { count: items.length });
    const marker = lib.marker(at, {
      icon: lib.divIcon({
        html: clusterHtml(items.length, photo),
        className: 'map-icon',
        iconSize: [PIN, PIN],
        iconAnchor: [PIN / 2, PIN / 2]
      }),
      keyboard: true,
      title: text
    });
    marker.on('click', () => {
      const bounds = lib.latLngBounds(items.map((p) => [p.lat, p.lng] as [number, number]));
      const padding = PIN * 2;
      // Would they still be gathered at the zoom that fits them? Then list them instead.
      const zoom = Math.min(
        m.getBoundsZoom(bounds, false, lib.point(padding * 2, padding * 2 + inset)),
        MAX_ZOOM
      );
      const placed = items.map((p) => {
        const xy = m.project([p.lat, p.lng], zoom);
        return { item: p, x: xy.x, y: xy.y };
      });
      if (onpick && clusterPoints(placed, CELL).length === 1) onpick(items.map((p) => p.id));
      else {
        m.fitBounds(bounds, {
          paddingTopLeft: [padding, padding],
          paddingBottomRight: [padding, padding + inset],
          maxZoom: MAX_ZOOM
        });
      }
    });
    marker.addTo(group);
    const node = marker.getElement();
    node?.setAttribute('role', 'button');
    node?.setAttribute('aria-label', text);
  }
</script>

<div
  class="map"
  class:still={!interactive}
  role="region"
  aria-label={label}
  style:--map-inset="{inset}px"
>
  <div class="leaflet" bind:this={el}></div>
  {#if interactive}
    <div class="zoom">
      <button
        type="button"
        aria-label={t('ui.zoomIn')}
        title={t('ui.zoomIn')}
        onclick={() => zoomBy(1)}
      >
        <Plus />
      </button>
      <button
        type="button"
        aria-label={t('ui.zoomOut')}
        title={t('ui.zoomOut')}
        onclick={() => zoomBy(-1)}
      >
        <Minus />
      </button>
      <button type="button" aria-label={t('ui.fit')} title={t('ui.fit')} onclick={fit}>
        <Scan />
      </button>
    </div>
  {/if}
</div>

<style>
  /* Leaflet's own layers stack inside the map, below sheets and menus (isolation). */
  .map {
    position: relative;
    height: 100%;
    isolation: isolate;
    min-height: 0;
    overflow: hidden;
    background: var(--surface-2);
  }

  /* z-index 0: Leaflet's panes (z-index 400 and up) stay below the zoom buttons. */
  .leaflet {
    position: absolute;
    inset: 0;
    z-index: 0;
    background: var(--surface-2);
    font: inherit;
  }

  .still {
    height: 92px;
    border-radius: var(--radius-md);
  }

  .still .leaflet {
    pointer-events: none;
  }

  /* The dark theme dims the light map instead of loading other tiles. */
  :global(:root[data-theme='dark']) .map :global(.leaflet-tile-pane) {
    filter: invert(1) hue-rotate(180deg) brightness(0.85) contrast(0.9);
  }

  /* The credit stays above a panel that covers the bottom */
  .map :global(.leaflet-bottom) {
    bottom: var(--map-inset, 0);
  }

  .map :global(.leaflet-control-attribution) {
    padding: 0 var(--s1);
    background: color-mix(in sRGB, var(--surface) 80%, transparent);
    color: var(--text-3);
    font-size: var(--t-2xs);
  }

  .map :global(.leaflet-control-attribution a) {
    color: inherit;
  }

  .map :global(.map-icon) {
    border: 0;
    background: none;
  }

  .map :global(.map-icon:focus-visible) {
    outline: none;
  }

  /* Pins: initials on the avatar colour, a photo, or a count */
  .map :global(.pin) {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    border: 2px solid var(--surface);
    border-radius: var(--radius-full);
    /* stylelint-disable function-disallowed-list -- the hue comes from the name; lightness and chroma are tokens */
    background: hsl(var(--h) var(--avatar-c) var(--avatar-l));
    color: hsl(var(--h) 45% var(--avatar-text-l));
    /* stylelint-enable function-disallowed-list */
    box-shadow: var(--shadow-md);
    font-size: var(--t-xs);
    font-weight: 650;
    line-height: 1;
    cursor: pointer;
    transition: transform var(--fast);
  }

  .map :global(.pin img) {
    width: 100%;
    height: 100%;
    border-radius: inherit;
    object-fit: cover;
  }

  .map :global(.pin.square) {
    border-radius: var(--radius-md);
  }

  /* A photo: a small framed picture; a cluster of photos looks like a pile */
  .map :global(.pin.photo) {
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .map :global(.pin.photo.stack) {
    box-shadow:
      3px 3px 0 -1px var(--surface),
      3px 3px 0 0 var(--border-strong),
      var(--shadow-md);
  }

  .map :global(.map-icon:hover .pin),
  .map :global(.map-icon:focus-visible .pin) {
    transform: scale(1.08);
  }

  .map :global(.map-icon:focus-visible .pin) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .map :global(.pin.selected) {
    box-shadow:
      0 0 0 3px var(--primary),
      var(--shadow-lg);
    font-size: var(--t-sm);
  }

  .map :global(.pin .count) {
    position: absolute;
    right: -6px;
    bottom: -4px;
    min-width: 18px;
    height: 18px;
    padding: 0 4px;
    border: 2px solid var(--surface);
    border-radius: var(--radius-full);
    background: var(--primary);
    color: var(--on-primary);
    font-size: var(--t-2xs);
    line-height: 14px;
    text-align: center;
  }

  .map :global(.pin.cluster) {
    background: var(--primary);
    color: var(--on-primary);
    box-shadow:
      0 0 0 6px color-mix(in sRGB, var(--primary) 25%, transparent),
      var(--shadow-md);
    font-size: var(--t-sm);
  }

  /* One place on a small map: a dot with a soft ring, as the draft */
  .map :global(.pin.dot) {
    border: 0;
    background: radial-gradient(
      circle,
      var(--accent) 0 5px,
      color-mix(in sRGB, var(--accent) 25%, transparent) 6px 14px,
      transparent 15px
    );
    box-shadow: none;
    cursor: default;
  }

  /* Zoom buttons, in the corner */
  .zoom {
    position: absolute;
    top: var(--s3);
    right: var(--s3);
    z-index: 1;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }

  .zoom button {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    color: var(--text-2);
  }

  .zoom button + button {
    border-top: var(--hairline) solid var(--border);
  }

  .zoom button:hover {
    background: var(--surface-2);
    color: var(--text);
  }

  .zoom :global(svg) {
    width: var(--icon);
    height: var(--icon);
  }

  @media (pointer: coarse) {
    .zoom button {
      width: var(--tap);
      height: var(--tap);
    }
  }
</style>
