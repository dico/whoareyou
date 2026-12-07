<!--
  Kart: where people live, and where groups meet. A work surface like the family tree: a
  search and Alle / Nære on top, the map, and a panel that lists the places or, when a pin is
  picked, who lives there with a way to their page. On a phone the panel peeks from the
  bottom. The search, Nære, hidden layers and the picked place live in the URL; where the map
  was is kept between visits, and changing what is shown never moves it (MapView). Places and
  pins come from lib/domain/places.ts.
  Design: no draft; built like _design/a-oversikt/05-slektstre.html (toolbar, canvas, panel)
  and v1's map (frontend/js/pages/map.js).
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import Layers from '@lucide/svelte/icons/layers';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import Search from '@lucide/svelte/icons/search';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { addressMapQuery, groupDirectoryQuery } from '#lib/api/queries/groups.ts';
  import { groupIcon } from '#lib/domain/groups.ts';
  import { fullName } from '#lib/domain/people.ts';
  import {
    MAP_LAYERS,
    filterPlaces,
    mapParamsFrom,
    mapSearchFor,
    markersFor,
    placeCounts,
    placesFrom,
    type MapLayer,
    type MapParams,
    type Place
  } from '#lib/domain/places.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Input from '#lib/ui/Input.svelte';
  import List from '#lib/ui/List.svelte';
  import MapView from '#lib/ui/MapView.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import { pageMeta } from '#lib/ui/page-meta.svelte.ts';
  import Row from '#lib/ui/Row.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import SidePanel from '#lib/ui/SidePanel.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';

  const addresses = createQuery(() => addressMapQuery());
  const directory = createQuery(() => directoryQuery());
  const groups = createQuery(() => groupDirectoryQuery());

  // A work surface: no page margins, and the title in the phone's top bar.
  $effect(() => {
    pageMeta.bleed = true;
    pageMeta.title = t('map.title');
    return () => {
      pageMeta.bleed = false;
      pageMeta.title = null;
    };
  });

  const params = $derived(mapParamsFrom(page.url.searchParams));

  // The search box filters at once and writes ?q= shortly after (as on Personer).
  let query = $state(mapParamsFrom(page.url.searchParams).q);
  let written = mapParamsFrom(page.url.searchParams).q;
  $effect(() => {
    if (params.q !== written) query = written = params.q;
  });
  $effect(() => {
    const q = query;
    if (q.trim() === written.trim()) return;
    const timer = setTimeout(() => {
      written = q;
      // A new search lists what it found, so a picked place gives way
      void go({ q, at: null });
    }, 300);
    return () => clearTimeout(timer);
  });

  const active: MapParams = $derived({ ...params, q: query });

  function hrefWith(change: Partial<MapParams>): string {
    return resolve('/map') + mapSearchFor({ ...active, ...change });
  }

  function go(change: Partial<MapParams>) {
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- hrefWith resolves the path
    return goto(hrefWith(change), { replace: true, reset: false });
  }

  const loading = $derived(addresses.isPending || groups.isPending);
  const places = $derived(
    placesFrom(addresses.data?.addresses ?? [], directory.data, groups.data?.groups ?? [])
  );
  const shown = $derived(filterPlaces(places, active));
  const selected: Place | undefined = $derived(
    params.at ? places.find((p) => p.id === params.at) : undefined
  );
  // The picked place stays on the map even when the filters would leave it out.
  const onMap = $derived(
    selected && !shown.some((p) => p.id === selected.id) ? [...shown, selected] : shown
  );
  // No pins until every layer has loaded, so the first fit sees them all.
  const markers = $derived(loading ? [] : markersFor(onMap, mediaUrl));
  const counts = $derived(placeCounts(shown));

  let panelExpanded = $state(false);

  function select(id: string | null) {
    if (id) panelExpanded = true;
    void go({ at: id });
  }

  const showOptions = $derived(
    (['all', 'close'] as const).map((value) => ({
      value,
      label: t(`map.show.${value}`),
      href: hrefWith({ show: value })
    }))
  );

  // Buttons, not links: the menu shows a check box only on those.
  const layerItems: MenuItem[] = $derived(
    MAP_LAYERS.map((layer: MapLayer) => ({
      label: t(`map.${layer}`),
      checked: !params.hide.includes(layer),
      onselect: () =>
        void go({
          hide: params.hide.includes(layer)
            ? params.hide.filter((l) => l !== layer)
            : [...params.hide, layer]
        })
    }))
  );

  const toPerson = (uuid: string) => resolve('/contacts/[uuid]', { uuid });
</script>

<div class="map-page">
  <div class="tb">
    <div class="search">
      <Input
        label={t('map.search')}
        hideLabel
        type="search"
        icon={Search}
        placeholder={t('map.search')}
        bind:value={query}
      />
    </div>
    <Segmented label={t('map.show.label')} size="sm" value={params.show} options={showOptions} />
    <Menu label={t('map.layers')} items={layerItems} align="start">
      {#snippet trigger(props)}
        <Button
          size="sm"
          icon={Layers}
          badge={params.hide.length}
          aria-label={t('map.layers')}
          title={t('map.layers')}
          {...props}
        >
          <span class="desk">{t('map.layers')}</span>
        </Button>
      {/snippet}
    </Menu>
    <span class="spacer"></span>
    {#if !loading}
      <span class="summary desk">{t('map.summary', counts)}</span>
    {/if}
  </div>

  <div class="map-body">
    <div class="canvas">
      <MapView
        {markers}
        selected={params.at}
        onselect={select}
        label={t('map.label')}
        storageKey="map"
        revealKey={params.q}
      />
    </div>

    <SidePanel
      label={selected ? selected.title : t('map.title')}
      bind:expanded={panelExpanded}
      resize={{ storageKey: 'map-panel', initial: 340, min: 280, max: 560 }}
      onclose={selected ? () => select(null) : undefined}
    >
      {#snippet head()}
        {#if selected}
          <div class="place-head">
            {#if selected.group}
              <IconTile icon={groupIcon(selected.group.type)} src={mediaUrl(selected.group.logo)} />
            {:else}
              <span class="pin-icon"><MapPin /></span>
            {/if}
            <div>
              <h2>{selected.group ? selected.title : selected.sub}</h2>
              <p class="muted">{selected.group ? selected.sub : t('map.livesHere')}</p>
            </div>
          </div>
        {:else}
          <h2>{t('map.title')}</h2>
          <p class="muted">
            {#if loading}&nbsp;{:else}{t('map.summary', counts)}{/if}
          </p>
        {/if}
      {/snippet}
      {#snippet actions()}
        {#if selected?.group}
          <Button
            size="sm"
            variant="primary"
            iconEnd={ArrowRight}
            href={resolve('/groups/[uuid]', { uuid: selected.group.uuid })}
          >
            {t('map.openGroup')}
          </Button>
        {/if}
      {/snippet}
      {#if selected}
        {#if selected.people.length}
          <div class="plist">
            <List>
              {#each selected.people as p (p.uuid)}
                <Row title={fullName(p)} sub={p.label ?? undefined} href={toPerson(p.uuid)} compact>
                  {#snippet start()}<Avatar name={fullName(p)} src={mediaUrl(p.avatar)} />{/snippet}
                  {#snippet end()}{#if p.is_self}<Tag tone="primary">
                        {t('map.you')}
                      </Tag>{/if}{/snippet}
                </Row>
              {/each}
            </List>
          </div>
        {/if}
      {:else if loading}
        <Skeleton lines={4} />
      {:else if places.length === 0}
        <EmptyState compact icon={MapPin} title={t('map.empty')} text={t('map.emptyText')} />
      {:else if shown.length === 0}
        <EmptyState compact icon={Search} title={t('map.noMatch', { q: active.q })} />
      {:else}
        <div class="plist">
          <List>
            {#each shown as place (place.id)}
              {@const first = place.people[0]}
              <Row title={place.title} sub={place.sub} onclick={() => select(place.id)} compact>
                {#snippet start()}
                  {#if place.group}
                    <IconTile icon={groupIcon(place.group.type)} size="sm" />
                  {:else if first}
                    <Avatar name={fullName(first)} src={mediaUrl(first.avatar)} size="sm" />
                  {/if}
                {/snippet}
              </Row>
            {/each}
          </List>
        </div>
      {/if}
    </SidePanel>
  </div>
</div>

<style>
  .map-page {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .tb {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--s2);
    padding: var(--s3) var(--s4);
    border-bottom: var(--hairline) solid var(--border);
    background: var(--surface);
  }

  .search {
    flex: 0 1 20rem;
    min-width: 0;
  }

  .spacer {
    flex: 1;
  }

  .summary {
    color: var(--text-2);
    font-size: var(--t-sm);
    white-space: nowrap;
  }

  .map-body {
    position: relative;
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr) auto;
    min-height: 0;
  }

  .canvas {
    position: relative;
    display: grid;
    min-height: 0;
  }

  .place-head {
    display: flex;
    align-items: center;
    gap: var(--s3);
  }

  .place-head > div {
    min-width: 0;
  }

  h2 {
    font-size: var(--t-lg);
    font-weight: 650;
  }

  .muted {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .pin-icon {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: var(--control-h);
    height: var(--control-h);
    border-radius: var(--radius-md);
    background: var(--accent-subtle);
    color: var(--accent);
  }

  .pin-icon :global(svg) {
    width: var(--icon);
    height: var(--icon);
  }

  /* Rows reach the panel's edges, as in a card */
  .plist {
    margin: 0 calc(-1 * var(--s5));
  }

  @media (width <= 767px) {
    .tb {
      flex-wrap: wrap;
      padding: var(--s2) var(--s3);
    }

    .search {
      flex-basis: 100%;
    }

    .desk {
      display: none;
    }

    .map-body {
      grid-template-columns: minmax(0, 1fr);
    }

    .plist {
      margin: 0 calc(-1 * var(--s4));
    }
  }
</style>
