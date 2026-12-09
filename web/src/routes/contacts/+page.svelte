<!--
  Personer (draft 06): everyone at once, with search, Alle / Familie / Følger, groups,
  labels and «mangler», and how you know each person on every row. Filters live in the URL, so the back
  button works and a filtered list can be linked; the search box updates the URL as you type.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ArrowDownUp from '@lucide/svelte/icons/arrow-down-up';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import Cake from '@lucide/svelte/icons/cake';
  import CircleDashed from '@lucide/svelte/icons/circle-dashed';
  import ImageIcon from '@lucide/svelte/icons/image';
  import Link2 from '@lucide/svelte/icons/link-2';
  import TagIcon from '@lucide/svelte/icons/tag';
  import Network from '@lucide/svelte/icons/network';
  import Search from '@lucide/svelte/icons/search';
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
  import Table2 from '@lucide/svelte/icons/table-2';
  import UserPlus from '@lucide/svelte/icons/user-plus';
  import Users from '@lucide/svelte/icons/users';
  import type { Component } from 'svelte';
  import type { DirectoryPerson } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery, followPerson } from '#lib/api/queries/contacts.ts';
  import { groupIcon } from '#lib/domain/groups.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import PersonSheet from '#lib/domain/PersonSheet.svelte';
  import { overviewHref, type OverviewFilter } from '#lib/domain/overview.ts';
  import {
    countFacets,
    filterPeople,
    filtersFrom,
    fullName,
    letterOf,
    searchFor,
    searchText,
    sortFrom,
    SORTS,
    type Filters,
    type Missing,
    type Show
  } from '#lib/domain/people.ts';
  import PersonRow from '#lib/domain/PersonRow.svelte';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Input from '#lib/ui/Input.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toolbar from '#lib/ui/Toolbar.svelte';

  const directory = createQuery(() => directoryQuery());
  const follow = createMutation(() => followPerson);

  // The sort is remembered on the device: a link without ?sort= uses the last one chosen.
  const SORT_KEY = 'way2-people-sort';
  let savedSort = $state<Filters['sort']>(
    sortFrom(typeof localStorage !== 'undefined' ? localStorage.getItem(SORT_KEY) : null)
  );
  function chooseSort(sort: Filters['sort']) {
    savedSort = sort;
    localStorage.setItem(SORT_KEY, sort);
    void showWith({ sort });
  }
  const filters = $derived.by(() => {
    const fromUrl = filtersFrom(page.url.searchParams);
    return page.url.searchParams.has('sort') ? fromUrl : { ...fromUrl, sort: savedSort };
  });

  // The search box filters at once and writes ?q= shortly after; back and forward bring
  // the URL's text back into the box.
  let query = $state(filtersFrom(page.url.searchParams).q);
  let written = filtersFrom(page.url.searchParams).q;
  $effect(() => {
    if (filters.q !== written) query = written = filters.q;
  });
  $effect(() => {
    const q = query;
    if (q.trim() === written.trim()) return;
    const timer = setTimeout(() => {
      written = q;
      void showWith({ q }, true);
    }, 300);
    return () => clearTimeout(timer);
  });

  const active: Filters = $derived({ ...filters, q: query });
  const data = $derived(directory.data);
  const groupNames = $derived(new Map(data?.groups.map((g) => [g.uuid, g.name]) ?? []));
  const labelNames = $derived(new Map(data?.labels.map((l) => [l.id, l.name]) ?? []));
  const search = $derived(
    new Map(data?.people.map((p) => [p.uuid, searchText(p, groupNames)]) ?? [])
  );
  const list = $derived(data ? filterPeople(data, active, search) : []);
  const counts = $derived(data ? countFacets(data.people, active) : null);
  const familyCount = $derived(data?.people.filter((p) => p.family).length ?? 0);

  /** Rows with a letter heading before each new letter, when sorted by name. */
  const rows = $derived(
    list.map((person, i) => {
      const letter = letterOf(person);
      const previous = list[i - 1];
      const heading =
        (active.sort === 'name' || active.sort === 'nameDesc') &&
        (!previous || letterOf(previous) !== letter)
          ? letter
          : null;
      return { person, heading };
    })
  );

  function hrefWith(change: Partial<Filters>): string {
    return resolve('/contacts') + searchFor({ ...active, ...change });
  }

  /** Changes filters in the URL without moving the page or the focus. */
  function showWith(change: Partial<Filters>, replace = false) {
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- hrefWith resolves the path
    return goto(hrefWith(change), { replace, reset: false });
  }

  const showOptions = $derived(
    (['all', 'family', 'following'] as const).map((value: Show) => ({
      value,
      label: counts
        ? `${t(`people.show.${value}`)} ${counts.show[value]}`
        : t(`people.show.${value}`),
      href: hrefWith({ show: value })
    }))
  );

  const MISSING: { value: Missing; icon: Component }[] = [
    { value: 'birthday', icon: Cake },
    { value: 'photo', icon: ImageIcon },
    { value: 'howwemet', icon: Link2 }
  ];
  const missingLabel = (m: Missing) => t(`people.missing.${m === 'howwemet' ? 'howWeMet' : m}`);

  const groupLabel = (uuid: string) =>
    uuid === 'none' ? t('people.groups.none') : (groupNames.get(uuid) ?? '');
  const labelLabel = (id: number) => labelNames.get(id) ?? '';

  const sortChoices = () =>
    SORTS.map((sort) => ({ label: t(`people.sort.${sort}`), onselect: () => chooseSort(sort) }));
  const sortItems = $derived(sortChoices());

  /** The same people as a table: the group, label, search and «mangler» carry over. */
  const tableHref = $derived.by(() => {
    const out: OverviewFilter[] = [];
    if (active.group && active.group !== 'none') {
      const name = groupNames.get(active.group);
      out.push({ type: 'group', uuid: active.group, ...(name && { name }), subgroups: true });
    }
    if (active.label) out.push({ type: 'label', id: active.label });
    if (active.q.trim()) out.push({ type: 'name', value: active.q.trim() });
    if (active.missing === 'birthday' || active.missing === 'photo') {
      out.push({ type: 'field', field: active.missing, mode: 'missing' });
    }
    return overviewHref(out);
  });

  /** Sorting, groups and «mangler» in one menu, for screens without the side column. */
  const filterItems: MenuItem[] = $derived([
    { heading: t('people.sort.label') },
    ...sortChoices(),
    { heading: t('people.groups.title') },
    ...(data?.groups ?? []).map((g) => ({
      label: `${g.name} (${counts?.groups.get(g.uuid) ?? 0})`,
      icon: groupIcon(g.type),
      href: hrefWith({ group: filters.group === g.uuid ? null : g.uuid })
    })),
    {
      label: `${t('people.groups.none')} (${counts?.noGroup ?? 0})`,
      icon: CircleDashed,
      href: hrefWith({ group: filters.group === 'none' ? null : 'none' })
    },
    ...(data?.labels.length
      ? [
          { heading: t('people.labels.title') },
          ...data.labels.map((l) => ({
            label: `${l.name} (${counts?.labels.get(l.id) ?? 0})`,
            icon: TagIcon,
            href: hrefWith({ label: filters.label === l.id ? null : l.id })
          }))
        ]
      : []),
    { heading: t('people.missing.title') },
    ...MISSING.map((m) => ({
      label: `${missingLabel(m.value)} (${counts?.missing[m.value] ?? 0})`,
      icon: m.icon,
      href: hrefWith({ missing: filters.missing === m.value ? null : m.value })
    })),
    // The header with «Tabell» is hidden on a phone
    { separator: true },
    { label: t('people.table.open'), icon: Table2, href: tableHref }
  ]);

  // «Ny person»: the same sheet as the + sheet's, then the new person's page
  let adding = $state(false);

  /** Groups in the side column before «Vis alle»: the side column must fit on the screen. */
  const GROUPS_SHOWN = 8;
  let allGroups = $state(false);
  /** The groups with most people first; the one filtered on is always there. */
  const sideGroups = $derived.by(() => {
    if (!data || !counts) return [];
    const size = (uuid: string) => counts.groups.get(uuid) ?? 0;
    const sorted = [...data.groups].sort((a, b) => size(b.uuid) - size(a.uuid));
    if (allGroups || sorted.length <= GROUPS_SHOWN) return sorted;
    const shown = sorted.slice(0, GROUPS_SHOWN);
    const current = sorted.find((g) => g.uuid === filters.group);
    return current && !shown.includes(current) ? [...shown, current] : shown;
  });

  function onfollow(person: DirectoryPerson, followNow: boolean) {
    const name = fullName(person);
    follow.mutate(
      { uuid: person.uuid, follow: followNow },
      {
        onSuccess: () =>
          toast(t(followNow ? 'people.followed' : 'people.unfollowed', { name }), {
            action: {
              label: t('ui.undo'),
              run: () => follow.mutate({ uuid: person.uuid, follow: !followNow })
            }
          })
      }
    );
  }
</script>

<PageHeader
  title={t('people.title')}
  eyebrow={data
    ? t('people.summary', { count: data.people.length, family: familyCount })
    : undefined}
>
  {#snippet actions()}
    <Button href={tableHref} icon={Table2} title={t('people.table.openHint')}>
      {t('people.table.open')}
    </Button>
    <Button href={v2Path('/tree')} icon={Network}>{t('people.tree')}</Button>
    <Button variant="primary" icon={UserPlus} onclick={() => (adding = true)}>
      {t('people.new')}
    </Button>
  {/snippet}
</PageHeader>

<Toolbar narrow spaced>
  {#snippet search()}
    <Input
      label={t('people.search')}
      hideLabel
      type="search"
      icon={Search}
      placeholder={t('people.search')}
      bind:value={query}
    />
  {/snippet}
  <div class="show">
    <Segmented options={showOptions} value={filters.show} label={t('people.show.label')} />
  </div>
  {#snippet end()}
    <span class="sort-menu">
      <Menu items={sortItems} label={t('people.sort.label')}>
        {#snippet trigger(props)}
          <Button icon={ArrowDownUp} {...props}>
            {t(`people.sort.${filters.sort}`)}
          </Button>
        {/snippet}
      </Menu>
    </span>
    <span class="filter-menu">
      <Menu items={filterItems} label={t('people.filter')}>
        {#snippet trigger(props)}
          <Button icon={SlidersHorizontal} {...props}>{t('people.filter')}</Button>
        {/snippet}
      </Menu>
    </span>
  {/snippet}
</Toolbar>

{#if filters.group || filters.label || filters.missing}
  <div class="chips">
    {#if filters.group}
      <Chip label={groupLabel(filters.group)} onremove={() => showWith({ group: null })} />
      {#if filters.group !== 'none'}
        <!-- The facet filters the list; this is the way to the group itself. -->
        <Button
          size="sm"
          variant="ghost"
          iconEnd={ArrowRight}
          href={resolve('/groups/[uuid=uuid]', { uuid: filters.group })}
        >
          {t('people.groups.open')}
        </Button>
      {/if}
    {/if}
    {#if filters.label}
      <Chip label={labelLabel(filters.label)} onremove={() => showWith({ label: null })} />
    {/if}
    {#if filters.missing}
      <Chip label={missingLabel(filters.missing)} onremove={() => showWith({ missing: null })} />
    {/if}
  </div>
{/if}

<div class="layout">
  <div class="list">
    {#if directory.isPending}
      <Card>
        <ul class="skeleton" aria-hidden="true">
          {#each { length: 8 }, i (i)}
            <li><Skeleton shape="circle" size="var(--control-h)" /><Skeleton lines={2} /></li>
          {/each}
        </ul>
      </Card>
    {:else if directory.isError}
      <Card>
        <EmptyState title={errorText(directory.error)}>
          {#snippet action()}
            <Button onclick={() => directory.refetch()}>{t('ui.retry')}</Button>
          {/snippet}
        </EmptyState>
      </Card>
    {:else if data && data.people.length === 0}
      <Card>
        <EmptyState icon={Users} title={t('people.empty.none')} text={t('people.empty.noneText')} />
      </Card>
    {:else if rows.length === 0}
      <Card>
        <EmptyState
          icon={Search}
          title={t('people.empty.noMatch')}
          text={t('people.empty.noMatchText')}
        >
          {#snippet action()}
            <Button href={resolve('/contacts')} onclick={() => (query = '')}>
              {t('people.showAll')}
            </Button>
          {/snippet}
        </EmptyState>
      </Card>
    {:else}
      <Card>
        <ul class="people" aria-label={t('people.title')}>
          {#each rows as { person, heading } (person.uuid)}
            {#if heading}<li class="letter" aria-hidden="true">{heading}</li>{/if}
            <PersonRow
              {person}
              href={resolve('/contacts/[uuid=uuid]', { uuid: person.uuid })}
              {groupNames}
              {onfollow}
              sort={active.sort}
            />
          {/each}
        </ul>
      </Card>
    {/if}
  </div>

  {#if data && counts}
    <aside class="facets">
      <Card title={t('people.groups.title')}>
        {#snippet action()}
          <a class="all" href={resolve('/groups')}>{t('people.groups.all')}</a>
        {/snippet}
        <List>
          {#each sideGroups as group (group.uuid)}
            <Row
              title={group.name}
              href={hrefWith({ group: filters.group === group.uuid ? null : group.uuid })}
              current={filters.group === group.uuid}
              compact
            >
              {#snippet start()}{@const Icon = groupIcon(group.type)}{#if group.logo}
                  <img class="tile logo" src={mediaUrl(group.logo)} alt="" loading="lazy" />
                {:else}<span class="tile"><Icon /></span>{/if}{/snippet}
              {#snippet end()}<span class="n">{counts.groups.get(group.uuid) ?? 0}</span>{/snippet}
            </Row>
          {/each}
          <Row
            title={t('people.groups.none')}
            href={hrefWith({ group: filters.group === 'none' ? null : 'none' })}
            current={filters.group === 'none'}
            compact
          >
            {#snippet start()}<span class="tile grey"><CircleDashed /></span>{/snippet}
            {#snippet end()}<span class="n">{counts.noGroup}</span>{/snippet}
          </Row>
        </List>
        {#if data.groups.length > GROUPS_SHOWN}
          <button type="button" class="more" onclick={() => (allGroups = !allGroups)}>
            {allGroups
              ? t('people.groups.showFewer')
              : t('people.groups.showAll', { count: data.groups.length })}
          </button>
        {/if}
      </Card>
      {#if data.labels.length}
        <Card title={t('people.labels.title')}>
          <List>
            {#each data.labels as label (label.id)}
              <Row
                title={label.name}
                href={hrefWith({ label: filters.label === label.id ? null : label.id })}
                current={filters.label === label.id}
                compact
              >
                {#snippet start()}<span class="tile grey"><TagIcon /></span>{/snippet}
                {#snippet end()}<span class="n">{counts.labels.get(label.id) ?? 0}</span>{/snippet}
              </Row>
            {/each}
          </List>
        </Card>
      {/if}
      <Card title={t('people.missing.title')}>
        <List>
          {#each MISSING as m (m.value)}
            <Row
              title={missingLabel(m.value)}
              href={hrefWith({ missing: filters.missing === m.value ? null : m.value })}
              current={filters.missing === m.value}
              compact
            >
              {#snippet start()}<span class="tile grey"><m.icon /></span>{/snippet}
              {#snippet end()}<span class="n">{counts.missing[m.value]}</span>{/snippet}
            </Row>
          {/each}
        </List>
      </Card>
    </aside>
  {/if}
</div>

<PersonSheet
  bind:open={adding}
  onsaved={(uuid: string) => void goto(resolve('/contacts/[uuid=uuid]', { uuid }))}
/>

<style>
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-bottom: var(--s3);
  }

  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 17.5rem;
    align-items: start;
    gap: var(--s6);
  }

  .people {
    margin: 0;
    padding: 0 0 var(--s1);
    list-style: none;
  }

  .letter {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: var(--s1) var(--card-pad);
    background: var(--surface-2);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-weight: 650;
    letter-spacing: 0.04em;
  }

  .skeleton li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--s3);
    padding: var(--s3) var(--card-pad);
  }

  /* Sticky, and scrolls by itself when taller than the screen (many groups or labels). */
  .facets {
    position: sticky;
    top: var(--s6);
    display: grid;
    gap: var(--s4);
    max-height: calc(100dvh - 2 * var(--s6));
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
  }

  .all {
    color: var(--primary);
    font-size: var(--t-sm);
    text-decoration: none;
  }

  .all:hover {
    text-decoration: underline;
  }

  .more {
    display: block;
    width: 100%;
    padding: var(--s2) var(--card-pad) var(--s3);
    border: 0;
    background: none;
    color: var(--primary);
    font: inherit;
    font-size: var(--t-sm);
    text-align: start;
    cursor: pointer;
  }

  .more:hover {
    text-decoration: underline;
  }

  .tile {
    display: grid;
    place-items: center;
    width: var(--control-h-sm);
    height: var(--control-h-sm);
    border-radius: var(--radius-md);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .tile.logo {
    display: block;
    object-fit: cover;
    background: var(--surface-2);
  }

  .tile.grey {
    background: var(--surface-2);
    color: var(--text-2);
  }

  .tile :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .n {
    color: var(--text-3);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  .filter-menu {
    display: none;
  }

  @media (width <= 1099px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }

    .facets {
      display: none;
    }

    .filter-menu {
      display: contents;
    }

    .sort-menu {
      display: none;
    }
  }

  @media (width <= 767px) {
    .show {
      flex: 1;
    }

    .list :global(.card) {
      margin: 0 calc(-1 * var(--s4));
      border-right: 0;
      border-left: 0;
      border-radius: 0;
    }
  }
</style>
