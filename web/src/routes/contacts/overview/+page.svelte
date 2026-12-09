<!--
  Kontaktoversikt: the people who match some filters (a group with its subgroups, a label,
  has or lacks a relation or a field …) as a table with the columns you choose: their own
  fields, or those of related people such as the parents' phone. «N mangler» per column, CSV
  and print, and with «Rediger i tabellen» a missing number is typed straight into its cell.
  A cell saves through the person sheet's own mutations, so permissions and realtime apply.
  A work surface: the table's box scrolls, not the page. The view lives in the URL as
  ?v=<json>, the same links as v1's page (lib/domain/overview.ts).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ListFilter from '@lucide/svelte/icons/list-filter';
  import Search from '@lucide/svelte/icons/search';
  import Users from '@lucide/svelte/icons/users';
  import type { ReportFieldValue, ReportRow } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import {
    contactReportQuery,
    fieldTypesQuery,
    removeField,
    saveField,
    savePerson
  } from '#lib/api/queries/contacts.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { groupDirectoryQuery } from '#lib/api/queries/groups.ts';
  import { labelsQuery } from '#lib/api/queries/labels.ts';
  import { relationshipTypesQuery } from '#lib/api/queries/relationships.ts';
  import OverviewFilterSheet from '#lib/domain/OverviewFilterSheet.svelte';
  import {
    PRESETS,
    fieldLabel,
    filterText,
    overviewColumns,
    parseKey,
    relationKey,
    rememberKeys,
    rememberedKeys,
    reportQuery,
    roleChoices,
    searchOf,
    viewFrom,
    withSortKey,
    type OverviewFilter,
    type OverviewView,
    type Savers
  } from '#lib/domain/overview.ts';
  import { fullName, relationLabel } from '#lib/domain/people.ts';
  import { allowed } from '#lib/domain/permissions.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import DataTable from '#lib/ui/DataTable.svelte';
  import type { Column, Picks, TableSort } from '#lib/ui/data-table.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatLongDate } from '#lib/ui/format.ts';
  import Input from '#lib/ui/Input.svelte';
  import { pageMeta } from '#lib/ui/page-meta.svelte.ts';
  import Select from '#lib/ui/Select.svelte';

  // A work surface: no page margins, and the title in the phone's top bar.
  $effect(() => {
    pageMeta.bleed = true;
    pageMeta.title = t('overview.title');
    pageMeta.back = { href: resolve('/contacts'), label: t('people.title') };
    return () => {
      pageMeta.bleed = false;
      pageMeta.title = null;
      pageMeta.back = null;
    };
  });

  const fieldTypes = createQuery(() => fieldTypesQuery());
  const relationTypes = createQuery(() => relationshipTypesQuery());
  const labels = createQuery(() => labelsQuery());
  const groups = createQuery(() => groupDirectoryQuery());

  // ── The view, read from the URL and written back to it ──

  /** The first name filter is the search box; the rest are chips. */
  function split(view: OverviewView) {
    const at = view.filters.findIndex((f) => f.type === 'name');
    const name = view.filters[at];
    return {
      query: name?.type === 'name' ? name.value : '',
      filters: view.filters.filter((_, i) => i !== at)
    };
  }

  const first = viewFrom(page.url.searchParams);
  let filters = $state.raw<OverviewFilter[]>(split(first).filters);
  let query = $state(split(first).query);
  let typed = $state(split(first).query);
  const firstKeys = withSortKey(first.keys ?? rememberedKeys(), first.sort);
  let visible = $state.raw<string[]>(firstKeys);
  let sort = $state.raw<TableSort>(first.sort);
  let picks = $state.raw<Picks>({ ...first.picks });
  let labelName = $state<string | null>(first.labelName);
  let editing = $state(false);
  /** The columns as last read, so only a change made here is remembered in this browser. */
  let readKeys = firstKeys;
  /** The search last written to (or read from) the URL. */
  let written = page.url.search;

  const normal = (search: string) => new URL(search, page.url.origin).search;

  // Back, forward or a link to another view: read it again
  $effect(() => {
    const search = page.url.search;
    if (search === written) return;
    written = search;
    untrack(() => {
      const view = viewFrom(page.url.searchParams);
      ({ filters, query } = split(view));
      typed = query;
      visible = readKeys = withSortKey(view.keys ?? rememberedKeys(), view.sort);
      sort = view.sort;
      picks = view.picks;
      labelName = view.labelName;
    });
  });

  // The name is looked up a moment after typing stops
  $effect(() => {
    const q = query.trim();
    if (q === typed) return;
    const timer = setTimeout(() => (typed = q), 300);
    return () => clearTimeout(timer);
  });

  const allFilters = $derived<OverviewFilter[]>(
    typed ? [{ type: 'name', value: typed }, ...filters] : filters
  );

  $effect(() => {
    const next = normal(searchOf({ filters: allFilters, keys: visible, sort, picks }));
    if (next === written) return;
    const timer = setTimeout(() => {
      written = next;
      // eslint-disable-next-line svelte/no-navigation-without-resolve -- the path is resolved
      void goto(resolve('/contacts/overview') + next, { replace: true, reset: false });
    }, 250);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (visible !== readKeys) rememberKeys(visible);
  });

  // v1's contact list sent a label by its name
  $effect(() => {
    const name = labelName?.toLowerCase();
    const list = labels.data?.labels;
    if (!name || !list) return;
    const label = list.find((l) => l.name.toLowerCase() === name);
    untrack(() => {
      labelName = null;
      if (label) filters = [...filters, { type: 'label', id: label.id }];
    });
  });

  // ── Data and columns ──

  const request = $derived(reportQuery(allFilters, visible));
  const report = createQuery(() => contactReportQuery(request));
  const rows = $derived<ReportRow[]>(report.data?.rows ?? []);

  const typeList = $derived([
    ...new Map((fieldTypes.data?.types ?? []).map((ft) => [ft.name, ft])).values()
  ]);
  const roles = $derived(roleChoices(relationTypes.data?.types ?? []));
  const labelList = $derived(labels.data?.labels ?? []);
  const groupList = $derived(groups.data?.groups ?? []);

  const person = createMutation(() => savePerson);
  const field = createMutation(() => saveField);
  // The table says what went wrong itself
  const unfield = createMutation(() => ({ ...removeField, meta: { silent: true } }));
  const savers: Savers = {
    person: (uuid, values) => person.mutateAsync({ uuid, values }),
    field: (uuid, fieldId, values) => field.mutateAsync({ uuid, fieldId, values }),
    removeField: (uuid, fieldId) => unfield.mutateAsync({ uuid, fieldId })
  };

  // Cells of people the role may not change are locked with the reason (lib/domain/permissions.ts)
  const me = createQuery(() => meQuery());
  const columns = $derived(
    overviewColumns(visible, {
      fieldTypes: typeList,
      savers,
      mayEdit: (mine) => allowed(me.data?.permissions, 'contacts.edit', mine)
    })
  );

  // ── Filters ──

  const names = $derived({
    label: (id: number) => labelList.find((l) => l.id === id)?.name,
    group: (uuid: string) => groupList.find((g) => g.uuid === uuid)?.name
  });

  let sheetOpen = $state(false);
  let editingAt = $state<number | null>(null);

  function openFilter(at: number | null) {
    editingAt = at;
    sheetOpen = true;
  }

  function applyFilter(filter: OverviewFilter) {
    filters =
      editingAt === null
        ? [...filters, filter]
        : filters.map((f, i) => (i === editingAt ? filter : f));
  }

  function removeFilter(at: number) {
    filters = filters.filter((_, i) => i !== at);
  }

  function reset() {
    filters = [];
    query = typed = '';
  }

  const countText = (shown: number, total: number) =>
    report.data?.truncated
      ? t('people.table.truncated', { shown, total: report.data.total })
      : shown === total
        ? t('people.table.count', { count: total })
        : t('ui.table.count', { shown, total });

  const printSummary = $derived(
    [
      t('people.table.count', { count: rows.length }),
      ...allFilters.map((f) => filterText(f, names)),
      formatLongDate(new Date())
    ].join(' · ')
  );

  // ── Columns for related people, from the chooser ──

  let relRole = $state('parent');
  let relWhat = $state('phone');

  function addRelated(close: () => void) {
    const key = relationKey(relRole, relWhat || null);
    if (!visible.includes(key)) visible = [...visible, key];
    close();
  }

  const telHref = (v: ReportFieldValue) =>
    v.protocol === 'tel:'
      ? `tel:${v.value.replace(/\s+/g, '')}`
      : v.protocol === 'mailto:'
        ? `mailto:${v.value}`
        : null;
</script>

{#snippet fieldValue(v: ReportFieldValue)}
  {@const href = telHref(v)}
  <span class="value">
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- tel: and mailto: -->
    {#if href}<a {href}>{v.value}</a>{:else}{v.value}{/if}
    {#if v.label}<span class="muted">{v.label}</span>{/if}
  </span>
{/snippet}

{#snippet cellOf(row: ReportRow, c: Column<ReportRow>)}
  {@const p = parseKey(c.key)}
  {#if p?.kind === 'name'}
    <a class="person" href={resolve('/contacts/[uuid=uuid]', { uuid: row.uuid })}>
      <Avatar name={fullName(row)} src={mediaUrl(row.avatar)} size="xs" />
      <span class="person-name">{c.text(row)}</span>
    </a>
  {:else if p?.kind === 'field'}
    {#each row.fields[p.field] ?? [] as v (v.id)}
      {@render fieldValue(v)}
    {:else}
      <span class="muted">–</span>
    {/each}
  {:else if p?.kind === 'relation'}
    {@const field = p.field}
    {#each row.relations?.[p.role] ?? [] as other (other.uuid)}
      {#if field}
        {@const values = other.fields[field] ?? []}
        <span class="value">
          <a class="muted" href={resolve('/contacts/[uuid=uuid]', { uuid: other.uuid })}>
            {other.first_name}
          </a>
          {#each values as v, i (v.id)}{#if i},
            {/if}{v.value}{:else}<span class="muted">–</span>{/each}
        </span>
      {:else}
        <a href={resolve('/contacts/[uuid=uuid]', { uuid: other.uuid })}>
          {fullName(other)}{other.deceased ? ' †' : ''}
        </a>
      {/if}
    {:else}
      <span class="muted">–</span>
    {/each}
  {:else if p?.kind === 'groups'}
    {#each row.groups ?? [] as group, i (`${group.uuid}-${i}`)}
      <a href={resolve('/groups/[uuid=uuid]', { uuid: group.uuid })}>{group.name}</a>
    {:else}
      <span class="muted">–</span>
    {/each}
  {:else}
    {@const text = c.text(row)}
    {#if text}<span>{text}</span>{:else}<span class="muted">–</span>{/if}
  {/if}
{/snippet}

{#snippet chipList()}
  {#if typed}
    <Chip
      label={filterText({ type: 'name', value: typed }, names)}
      onremove={() => (query = typed = '')}
    />
  {/if}
  {#each filters as f, i (i)}
    <Chip
      label={filterText(f, names)}
      onclick={() => openFilter(i)}
      onremove={() => removeFilter(i)}
    />
  {/each}
{/snippet}

<div class="overview">
  <DataTable
    label={t('overview.title')}
    {rows}
    {columns}
    rowKey={(r: ReportRow) => r.uuid}
    cell={cellOf}
    chips={allFilters.length ? chipList : undefined}
    bind:visible
    bind:sort
    bind:picks
    bind:editing
    storageKey="overview"
    csvName={t('overview.fileName')}
    {countText}
    loading={report.isFetching}
    {printSummary}
    onreset={reset}
  >
    {#snippet toolbar()}
      <h1 class="title">{t('overview.title')}</h1>
      <div class="search">
        <Input
          label={t('people.table.search')}
          hideLabel
          type="search"
          icon={Search}
          placeholder={t('people.table.search')}
          bind:value={query}
        />
      </div>
      <Button size="sm" icon={ListFilter} onclick={() => openFilter(null)}>
        {t('people.table.addFilter')}
      </Button>
    {/snippet}

    {#snippet chooser({ close }: { close: () => void })}
      <div class="more">
        <p class="heading">{t('people.table.related')}</p>
        <Select
          label={t('people.table.relatedRole')}
          bind:value={relRole}
          options={roles.map((r) => ({ value: r, label: relationLabel(r) }))}
        />
        <Select
          label={t('people.table.relatedWhat')}
          bind:value={relWhat}
          options={[
            { value: '', label: t('people.table.relatedNames') },
            ...typeList.map((ft) => ({ value: ft.name, label: fieldLabel(ft.name) }))
          ]}
        />
        <Button size="sm" onclick={() => addRelated(close)}>{t('people.table.addColumn')}</Button>
        <p class="heading">{t('people.table.presets')}</p>
        <div class="presets">
          {#each Object.entries(PRESETS) as [name, keys] (name)}
            <Button
              size="sm"
              variant="ghost"
              onclick={() => {
                visible = [...keys];
                close();
              }}
            >
              {t(`overview.preset.${name as keyof typeof PRESETS}`)}
            </Button>
          {/each}
        </div>
      </div>
    {/snippet}

    {#snippet empty({ filtered })}
      {#if report.isError}
        <EmptyState title={errorText(report.error)}>
          {#snippet action()}
            <Button onclick={() => report.refetch()}>{t('ui.retry')}</Button>
          {/snippet}
        </EmptyState>
      {:else if !report.isPending}
        <EmptyState icon={Users} title={t('overview.noResults')}>
          {#snippet action()}
            {#if filtered || allFilters.length}
              <Button onclick={reset}>{t('people.showAll')}</Button>
            {/if}
          {/snippet}
        </EmptyState>
      {/if}
    {/snippet}
  </DataTable>
</div>

<OverviewFilterSheet
  bind:open={sheetOpen}
  filter={editingAt === null ? null : (filters[editingAt] ?? null)}
  labels={labelList}
  groups={groupList}
  fields={typeList.map((ft) => ft.name)}
  {roles}
  onapply={applyFilter}
  onremove={() => editingAt !== null && removeFilter(editingAt)}
/>

<style>
  .overview {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .title {
    font-size: var(--t-lg);
    font-weight: 650;
    white-space: nowrap;
  }

  .search {
    flex: 0 1 18rem;
    min-width: 10rem;
  }

  .person {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
    color: var(--text);
    font-weight: 550;
  }

  .person-name {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .value {
    display: flex;
    gap: var(--s1);
    min-width: 0;
  }

  .muted {
    color: var(--text-3);
  }

  .more {
    display: grid;
    gap: var(--s2);
    margin-top: var(--s3);
    padding-top: var(--s3);
    border-top: var(--hairline) solid var(--border);
  }

  .heading {
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
  }

  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1);
  }

  @media (width <= 767px) {
    .title {
      display: none;
    }

    .search {
      flex: 1 1 100%;
    }
  }
</style>
