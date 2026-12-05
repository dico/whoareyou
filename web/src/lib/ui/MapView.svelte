<!--
  A map with pins: people where they live, groups where they meet. Leaflet with OpenStreetMap
  tiles, loaded only when a map is shown (leaflet.ts). Pins that sit close together at the
  current zoom are gathered into one with a count; a tap on it zooms in. The selected pin is
  never gathered. Zoom and «fit all» buttons sit in the corner. With `interactive={false}`
  it is a small still picture of one place (the person page's «Bor»), the draft's ".mini-map".
  The page can call fit(), zoomBy(step) and show(id) (bind:this). Tiles are dimmed in the
  dark theme. Pins and their markup: map.ts.
  Design: _design/a-oversikt/02-person.html ".mini-map"; v1 frontend/js/pages/map.js.
-->
<script lang="ts">
  import type * as Leaflet from 'leaflet';
  import { onMount } from 'svelte';
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import Scan from '@lucide/svelte/icons/scan';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import {
    clusterHtml,
    clusterPoints,
    pinHtml,
    type MapMarker,
    type MapView as View
  } from './map.ts';

  let {
    markers,
    selected = null,
    onselect,
    label,
    interactive = true,
    fitKey = '',
    storageKey,
    zoom: startZoom = 15
  }: {
    markers: readonly MapMarker[];
    /** The id of the selected pin: drawn larger, never gathered, kept in view. */
    selected?: string | null;
    onselect?: (id: string) => void;
    /** The map's accessible name. */
    label: string;
    /** false: a still picture without buttons, drag or zoom. */
    interactive?: boolean;
    /** When this changes, the map is fitted to the pins again (a new search, say). */
    fitKey?: string;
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
  let fittedFor: string | null = null;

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
      const start = savedView() ?? HOME;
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

  /** Fits all pins in view (or centres the one pin). */
  export function fit() {
    if (!map || !L || markers.length === 0) return;
    if (markers.length === 1) {
      const only = markers[0];
      if (only) map.setView([only.lat, only.lng], startZoom);
      return;
    }
    const bounds = L.latLngBounds(markers.map((m) => [m.lat, m.lng] as [number, number]));
    map.fitBounds(bounds, { padding: [PIN, PIN], maxZoom: startZoom });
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
    if (map.getZoom() < 13) map.setView(at, Math.max(map.getZoom(), 14));
    else if (!map.getBounds().pad(-0.1).contains(at)) map.panTo(at);
  }

  // The first pins fit the map, unless a kept view says where it was; a new fitKey fits again.
  $effect(() => {
    if (!L || markers.length === 0) return;
    const want = fitKey;
    if (fittedFor === want) return;
    const first = fittedFor === null;
    fittedFor = want;
    if (first && interactive && savedView()) return;
    fit();
  });

  // A pin picked from a list elsewhere comes into view.
  $effect(() => {
    if (L && selected) show(selected);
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
    const gather = interactive && zoom < MAX_ZOOM;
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
    if (onselect) marker.on('click', () => onselect(p.id));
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
    const text = t('map.cluster', { count: items.length });
    const marker = lib.marker(at, {
      icon: lib.divIcon({
        html: clusterHtml(items.length),
        className: 'map-icon',
        iconSize: [PIN, PIN],
        iconAnchor: [PIN / 2, PIN / 2]
      }),
      keyboard: true,
      title: text
    });
    marker.on('click', () => {
      const bounds = lib.latLngBounds(items.map((p) => [p.lat, p.lng] as [number, number]));
      m.fitBounds(bounds, { padding: [PIN * 2, PIN * 2], maxZoom: MAX_ZOOM });
    });
    marker.addTo(group);
    const node = marker.getElement();
    node?.setAttribute('role', 'button');
    node?.setAttribute('aria-label', text);
  }
</script>

<div class="map" class:still={!interactive} role="region" aria-label={label}>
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
