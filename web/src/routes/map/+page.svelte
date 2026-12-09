<!--
  Kart: where people live, where groups meet, and where photos were taken. A work surface like
  the family tree: a search and Alle / Nære on top, the map, and a panel that lists the places
  and photos or, when a pin is picked, who lives there with a way to their page and the address's, or the photo
  with a way to its post (opened in a sheet). A cluster on one spot lists its pins in the
  panel. On a phone the panel peeks from the bottom. The search, Nære, hidden layers and the picked place live in the URL; where the map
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
  import Camera from '@lucide/svelte/icons/camera';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import Users from '@lucide/svelte/icons/users';
  import UsersRound from '@lucide/svelte/icons/users-round';
  import Search from '@lucide/svelte/icons/search';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { addressMapQuery, groupDirectoryQuery } from '#lib/api/queries/groups.ts';
  import { photoMapQuery, postViewQuery } from '#lib/api/queries/posts.ts';
  import { groupIcon } from '#lib/domain/groups.ts';
  import { peekLink } from '#lib/domain/peek.svelte.ts';
  import { fullName } from '#lib/domain/people.ts';
  import {
    MAP_LAYERS,
    countsText,
    filterPlaces,
    mapParamsFrom,
    mapSearchFor,
    markersFor,
    photoLabel,
    placeCounts,
    placesFrom,
    type MapLayer,
    type MapParams,
    type Place
  } from '#lib/domain/places.ts';
  import PostCard from '#lib/domain/PostCard.svelte';
  import { plainText } from '#lib/domain/posts.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Input from '#lib/ui/Input.svelte';
  import List from '#lib/ui/List.svelte';
  import MapView from '#lib/ui/MapView.svelte';
  import ToggleGroup from '#lib/ui/ToggleGroup.svelte';
  import { pageMeta } from '#lib/ui/page-meta.svelte.ts';
  import Photo from '#lib/ui/Photo.svelte';
  import PhotoViewer from '#lib/ui/PhotoViewer.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import SidePanel from '#lib/ui/SidePanel.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';

  const addresses = createQuery(() => addressMapQuery());
  const directory = createQuery(() => directoryQuery());
  const groups = createQuery(() => groupDirectoryQuery());
  const photos = createQuery(() => photoMapQuery());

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

  const loading = $derived(addresses.isPending || groups.isPending || photos.isPending);
  const places = $derived(
    placesFrom(
      addresses.data?.addresses ?? [],
      directory.data,
      groups.data?.groups ?? [],
      photos.data?.photos ?? []
    )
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
  // The button that hides the panel (kept per page); a new pick or search shows it again.
  let panelHidden = $state(false);
  // On a phone the folded panel covers the bottom of the map.
  let panelCover = $state(0);

  // A cluster on one spot (photos taken at home, say) is listed in the panel.
  let picked = $state<string[] | null>(null);
  const pickedPlaces = $derived(picked ? onMap.filter((p) => picked?.includes(p.id)) : []);

  // The panel is closed until something is picked or searched for (1000 contacts is no list).
  const panelOpen = $derived(Boolean(selected) || pickedPlaces.length > 0 || query.trim() !== '');

  function select(id: string | null) {
    picked = null;
    if (id) {
      panelExpanded = true;
      panelHidden = false;
    }
    void go({ at: id });
  }

  function pick(ids: string[]) {
    picked = ids;
    panelExpanded = true;
    panelHidden = false;
    if (params.at) void go({ at: null });
  }

  // A photo's post opens in a sheet, as on Minner.
  let postUuid = $state<string | null>(null);
  let postOpen = $state(false);
  const post = createQuery(() => ({
    ...postViewQuery(postUuid ?? ''),
    enabled: postUuid !== null
  }));

  function openPost(uuid: string) {
    postUuid = uuid;
    postOpen = true;
  }

  const showOptions = $derived(
    (['all', 'close'] as const).map((value) => ({
      value,
      label: t(`map.show.${value}`),
      href: hrefWith({ show: value })
    }))
  );

  // Each layer is its own toggle in the toolbar, so what the map can show is in plain sight.
  const layerIcons = { people: Users, groups: UsersRound, photos: Camera };
  const layerOptions = $derived(
    MAP_LAYERS.map((layer: MapLayer) => ({
      value: layer,
      label: t(`map.${layer}`),
      icon: layerIcons[layer],
      on: !params.hide.includes(layer)
    }))
  );
  const toggleLayer = (layer: MapLayer, on: boolean) =>
    void go({ hide: on ? params.hide.filter((l) => l !== layer) : [...params.hide, layer] });

  // The picked photo, large in the viewer.
  let viewing = $state(false);

  const toPerson = (uuid: string) => resolve('/contacts/[uuid=uuid]', { uuid });
  const thumb = (place: Place) =>
    mediaUrl(place.photo?.thumbnail_path ?? place.photo?.medium_path ?? place.photo?.file_path);
</script>

<!-- Places as rows, and photos as a grid of pictures below them -->
{#snippet placeList(list: readonly Place[])}
  {@const rows = list.filter((p) => !p.photo)}
  {@const pictures = list.filter((p) => p.photo)}
  {#if rows.length}
    <div class="plist">
      <List>
        {#each rows as place (place.id)}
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
  {#if pictures.length}
    <section class="photos" aria-labelledby="map-photos">
      <h3 id="map-photos">{t('map.photos')}</h3>
      <ul>
        {#each pictures as place (place.id)}
          <li>
            <button type="button" aria-label={photoLabel(place)} onclick={() => select(place.id)}>
              <Photo src={thumb(place)} ratio="1 / 1" />
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
{/snippet}

<!-- The button under a selected group or photo -->
{#snippet placeActions()}
  {#if selected?.group}
    <Button
      size="sm"
      variant="primary"
      iconEnd={ArrowRight}
      href={resolve('/groups/[uuid=uuid]', { uuid: selected.group.uuid })}
    >
      {t('map.openGroup')}
    </Button>
  {:else if selected?.kind === 'address'}
    <Button
      size="sm"
      variant="primary"
      iconEnd={ArrowRight}
      href={resolve('/addresses/[id=int]', { id: selected.id.replace(/^a/, '') })}
    >
      {t('map.openAddress')}
    </Button>
  {:else if selected?.photo}
    {@const uuid = selected.photo.post_uuid}
    <Button size="sm" variant="primary" iconEnd={ArrowRight} onclick={() => openPost(uuid)}>
      {t('map.openPost')}
    </Button>
  {/if}
{/snippet}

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
    <ToggleGroup label={t('map.layers')} options={layerOptions} onchange={toggleLayer} />
    <span class="spacer"></span>
    {#if !loading}
      <span class="summary desk">{countsText(counts)}</span>
    {/if}
  </div>

  <div class="map-body">
    <div class="canvas">
      <MapView
        {markers}
        selected={params.at}
        onselect={select}
        onpick={pick}
        label={t('map.label')}
        storageKey="map"
        revealKey={params.q}
        inset={panelOpen ? panelCover : 0}
      />
    </div>

    {#if panelOpen}
      <SidePanel
        label={selected
          ? selected.title
          : pickedPlaces.length
            ? t('map.here', { count: pickedPlaces.length })
            : t('map.results')}
        bind:expanded={panelExpanded}
        bind:cover={panelCover}
        bind:hidden={panelHidden}
        hideKey="map"
        resize={{ storageKey: 'map-panel', initial: 340, min: 280, max: 560 }}
        actions={selected ? placeActions : undefined}
        onclose={selected
          ? () => select(null)
          : pickedPlaces.length
            ? () => (picked = null)
            : () => (query = '')}
      >
        {#snippet head()}
          {#if selected}
            <div class="place-head">
              {#if selected.group}
                <IconTile
                  icon={groupIcon(selected.group.type)}
                  src={mediaUrl(selected.group.logo)}
                />
              {:else}
                <span class="pin-icon">
                  {#if selected.photo}<Camera />{:else}<MapPin />{/if}
                </span>
              {/if}
              <div>
                <h2>{selected.kind === 'address' ? selected.sub : selected.title}</h2>
                <p class="muted">
                  {selected.kind === 'address'
                    ? t('map.livesHere')
                    : selected.sub || t('map.photo')}
                </p>
              </div>
            </div>
          {:else if pickedPlaces.length}
            <h2>{t('map.here', { count: pickedPlaces.length })}</h2>
            <p class="muted">{countsText(placeCounts(pickedPlaces))}</p>
          {:else}
            <h2>{t('map.results')}</h2>
            <p class="muted">
              {#if loading}&nbsp;{:else}{countsText(counts)}{/if}
            </p>
          {/if}
        {/snippet}
        {#if selected?.photo}
          {@const photo = selected.photo}
          {@const text = plainText(photo.body).trim()}
          {@const people = [photo.about, ...photo.people].filter((p) => p !== null)}
          <button
            type="button"
            class="photo-link"
            aria-label={t('map.openPhoto')}
            onclick={() => (viewing = true)}
          >
            <Photo src={mediaUrl(photo.medium_path ?? photo.file_path)} ratio="4 / 3" />
          </button>
          <PhotoViewer
            bind:open={viewing}
            title={t('map.photo')}
            photos={[{ src: mediaUrl(photo.file_path), alt: text.slice(0, 120) }]}
          />
          {#if text}<p class="text">{text}</p>{/if}
          {#if people.length}
            <div class="plist">
              <List>
                {#each people as p (p.uuid)}
                  <Row
                    title={fullName(p)}
                    href={toPerson(p.uuid)}
                    onclick={peekLink(p.uuid)}
                    compact
                  >
                    {#snippet start()}<Avatar
                        name={fullName(p)}
                        src={mediaUrl(p.avatar)}
                      />{/snippet}
                  </Row>
                {/each}
              </List>
            </div>
          {/if}
        {:else if selected}
          {#if selected.people.length}
            <div class="plist">
              <List>
                {#each selected.people as p (p.uuid)}
                  <Row
                    title={fullName(p)}
                    sub={p.label ?? undefined}
                    href={toPerson(p.uuid)}
                    onclick={peekLink(p.uuid)}
                    compact
                  >
                    {#snippet start()}<Avatar
                        name={fullName(p)}
                        src={mediaUrl(p.avatar)}
                      />{/snippet}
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
        {:else if pickedPlaces.length}
          {@render placeList(pickedPlaces)}
        {:else if shown.length === 0}
          <EmptyState compact icon={Search} title={t('map.noMatch', { q: active.q })} />
        {:else}
          {@render placeList(shown)}
        {/if}
      </SidePanel>
    {/if}
  </div>
</div>

<Sheet bind:open={postOpen} title={selected?.photo ? selected.title : t('map.photo')} size="lg">
  {#if post.data}
    <PostCard post={post.data.post} />
  {:else if post.isError}
    <EmptyState compact title={errorText(post.error)} />
  {:else}
    <Skeleton lines={4} />
  {/if}
</Sheet>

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

  .photos h3 {
    margin-bottom: var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .photos ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr));
    gap: var(--s1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .photos button,
  .photo-link {
    display: block;
    overflow: hidden;
    width: 100%;
    border-radius: var(--radius-sm);
  }

  .photo-link {
    display: block;
    width: 100%;
    padding: 0;
    border-radius: var(--radius-md);
    cursor: zoom-in;
  }

  .photos button:focus-visible,
  .photo-link:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .text {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 6;
    line-clamp: 6;
    white-space: pre-line;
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
