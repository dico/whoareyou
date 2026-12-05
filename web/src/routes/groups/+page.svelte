<!--
  Grupper: every group at once (classes, teams, workplaces, clubs), with search, Alle / Dine /
  Følger and a filter by kind. Each row says who of yours is there («Ella går her») and can be
  followed. Filters live in the URL, as on Personer. A new group opens its page.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import MapIcon from '@lucide/svelte/icons/map';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
  import UsersRound from '@lucide/svelte/icons/users-round';
  import type { GroupSummary } from '#contracts';
  import { followGroup, groupDirectoryQuery } from '#lib/api/queries/groups.ts';
  import GroupRow from '#lib/domain/GroupRow.svelte';
  import GroupSheet from '#lib/domain/GroupSheet.svelte';
  import {
    GROUP_SHOWS,
    countShows,
    filterGroups,
    groupFiltersFrom,
    groupIcon,
    groupSearchFor,
    groupSearchText,
    typeCounts,
    typeLabel,
    type GroupFilters
  } from '#lib/domain/groups.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const directory = createQuery(() => groupDirectoryQuery());
  const follow = createMutation(() => followGroup);

  const filters = $derived(groupFiltersFrom(page.url.searchParams));

  // The search box filters at once and writes ?q= shortly after; back and forward bring
  // the URL's text back into the box.
  let query = $state(groupFiltersFrom(page.url.searchParams).q);
  let written = groupFiltersFrom(page.url.searchParams).q;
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

  const active: GroupFilters = $derived({ ...filters, q: query });
  const groups = $derived(directory.data?.groups ?? []);
  const search = $derived(new Map(groups.map((g) => [g.uuid, groupSearchText(g)])));
  const list = $derived(filterGroups(groups, active, search));
  const counts = $derived(countShows(groups, active, search));

  function hrefWith(change: Partial<GroupFilters>): string {
    return resolve('/groups') + groupSearchFor({ ...active, ...change });
  }

  function showWith(change: Partial<GroupFilters>, replace = false) {
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- hrefWith resolves the path
    return goto(hrefWith(change), { replace, reset: false });
  }

  const showOptions = $derived(
    GROUP_SHOWS.map((value) => ({
      value,
      label: directory.data
        ? `${t(`groups.list.show.${value}`)} ${counts[value]}`
        : t(`groups.list.show.${value}`),
      href: hrefWith({ show: value })
    }))
  );

  const typeItems: MenuItem[] = $derived([
    {
      label: t('groups.allTypes'),
      href: hrefWith({ type: null }),
      selected: !filters.type
    },
    { separator: true },
    ...typeCounts(groups).map(({ type, count }) => ({
      label: `${typeLabel(type)} (${count})`,
      icon: groupIcon(type),
      href: hrefWith({ type: filters.type === type ? null : type }),
      selected: filters.type === type
    }))
  ]);

  function onfollow(group: GroupSummary, followNow: boolean) {
    follow.mutate(
      { uuid: group.uuid, follow: followNow },
      {
        onSuccess: () =>
          toast(t(followNow ? 'groups.followed' : 'groups.unfollowed', { name: group.name }), {
            action: {
              label: t('ui.undo'),
              run: () => follow.mutate({ uuid: group.uuid, follow: !followNow })
            }
          })
      }
    );
  }

  let newOpen = $state(false);
  const opened = (uuid: string) => goto(resolve('/groups/[uuid]', { uuid }));
</script>

<PageHeader
  title={t('groups.title')}
  eyebrow={directory.data ? t('groups.list.summary', { count: groups.length }) : undefined}
>
  {#snippet actions()}
    <Button href={resolve('/map')} icon={MapIcon}>{t('map.title')}</Button>
    <Button variant="primary" icon={Plus} onclick={() => (newOpen = true)}>
      {t('groups.sheet.new')}
    </Button>
  {/snippet}
</PageHeader>

<div class="controls">
  <div class="search">
    <Input
      label={t('groups.list.search')}
      hideLabel
      type="search"
      icon={Search}
      placeholder={t('groups.list.search')}
      bind:value={query}
    />
  </div>
  <div class="show">
    <Segmented options={showOptions} value={filters.show} label={t('groups.list.show.label')} />
  </div>
  <Menu items={typeItems} label={t('groups.filterByType')}>
    {#snippet trigger(props)}
      <Button size="sm" icon={SlidersHorizontal} badge={filters.type ? 1 : 0} {...props}>
        {t('groups.list.filter')}
      </Button>
    {/snippet}
  </Menu>
  <span class="new-phone">
    <IconButton
      icon={Plus}
      variant="primary"
      label={t('groups.sheet.new')}
      onclick={() => (newOpen = true)}
    />
  </span>
</div>

{#if filters.type}
  <div class="chips">
    <Chip label={typeLabel(filters.type)} onremove={() => showWith({ type: null })} />
  </div>
{/if}

{#if directory.isPending}
  <Card>
    <ul class="skeleton" aria-hidden="true">
      {#each { length: 6 }, i (i)}
        <li><Skeleton shape="circle" size="var(--control-h)" /><Skeleton lines={2} /></li>
      {/each}
    </ul>
  </Card>
{:else if directory.isError}
  <Card>
    <EmptyState title={t('ui.failed', { message: directory.error.message })}>
      {#snippet action()}
        <Button onclick={() => directory.refetch()}>{t('ui.retry')}</Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else if groups.length === 0}
  <Card>
    <EmptyState icon={UsersRound} title={t('groups.list.empty')} text={t('groups.list.emptyText')}>
      {#snippet action()}
        <Button variant="primary" icon={Plus} onclick={() => (newOpen = true)}>
          {t('groups.sheet.new')}
        </Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else if list.length === 0}
  <Card>
    <EmptyState icon={Search} title={t('groups.list.noMatch')} text={t('groups.list.noMatchText')}>
      {#snippet action()}
        <Button href={resolve('/groups')} onclick={() => (query = '')}>
          {t('groups.list.showAll')}
        </Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else}
  <div class="list">
    <Card>
      <ul class="groups" aria-label={t('groups.title')}>
        {#each list as group (group.uuid)}
          <GroupRow {group} href={resolve('/groups/[uuid]', { uuid: group.uuid })} {onfollow} />
        {/each}
      </ul>
    </Card>
  </div>
{/if}

<GroupSheet bind:open={newOpen} mode="new" onsaved={opened} />

<style>
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s3);
    margin-bottom: var(--s4);
  }

  .search {
    flex: 1;
    min-width: 16rem;
    max-width: 29rem;
  }

  .new-phone {
    display: none;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-bottom: var(--s3);
  }

  .groups {
    margin: 0;
    padding: var(--s1) 0;
    list-style: none;
  }

  .skeleton li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--s3);
    padding: var(--s3) var(--card-pad);
  }

  @media (width <= 767px) {
    .search {
      flex-basis: 100%;
      min-width: 0;
      max-width: none;
    }

    .show {
      flex: 1;
    }

    .new-phone {
      display: contents;
    }

    .list :global(.card) {
      margin: 0 calc(-1 * var(--s4));
      border-right: 0;
      border-left: 0;
      border-radius: 0;
    }
  }
</style>
