<!--
  Add or change one filter of the contact overview (lib/domain/overview.ts) in a Sheet: a group
  (with or without its subgroups), a label, has or lacks a relation or a field, birth year or
  month, place, last name, or whether you follow them. The name is the search box on the page.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import Trash from '@lucide/svelte/icons/trash-2';
  import type { GroupSummary } from '#contracts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import Combobox from '#lib/ui/Combobox.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { groupIcon } from './groups.ts';
  import {
    BUILTIN_FIELDS,
    FILTER_CHOICES,
    checkLabel,
    fieldLabel,
    filterFrom,
    monthName,
    type FilterType,
    type OverviewFilter
  } from './overview.ts';
  import { fold, relationLabel } from './people.ts';

  let {
    open = $bindable(false),
    filter = null,
    labels,
    groups,
    fields,
    roles,
    onapply,
    onremove
  }: {
    open: boolean;
    /** null: a new filter. */
    filter?: OverviewFilter | null;
    labels: readonly { id: number; name: string }[];
    groups: readonly GroupSummary[];
    /** Contact field type names. */
    fields: readonly string[];
    roles: readonly string[];
    onapply: (filter: OverviewFilter) => void;
    onremove?: () => void;
  } = $props();

  let kind = $state<FilterType>('group');
  let mode = $state('');
  let group = $state<{ uuid: string; name: string } | null>(null);
  let groupQuery = $state('');
  let subgroups = $state(true);
  let labelId = $state(0);
  let role = $state('parent');
  let field = $state('phone');
  let value = $state('');
  let from = $state('');
  let to = $state('');
  let month = $state(1);

  $effect.pre(() => {
    if (open) untrack(reset);
  });

  function reset() {
    const f = filter;
    kind = f?.type ?? 'group';
    mode = (f && 'mode' in f && f.mode) || '';
    group = f?.type === 'group' ? { uuid: f.uuid, name: f.name ?? nameOf(f.uuid) } : null;
    groupQuery = '';
    subgroups = f?.type === 'group' ? f.subgroups : true;
    labelId = f?.type === 'label' ? f.id : (labels[0]?.id ?? 0);
    role = f?.type === 'relation' ? f.role : roles.includes('parent') ? 'parent' : (roles[0] ?? '');
    field = f?.type === 'field' ? f.field : 'phone';
    value = f && 'value' in f && typeof f.value === 'string' ? f.value : '';
    from = f?.type === 'birth_year' && f.from ? String(f.from) : '';
    to = f?.type === 'birth_year' && f.to ? String(f.to) : '';
    month = f?.type === 'birth_month' ? f.value : new Date().getMonth() + 1;
  }

  function nameOf(uuid: string): string {
    return groups.find((g) => g.uuid === uuid)?.name ?? '';
  }

  /** The filter as it stands, or null while something is missing. */
  const result = $derived(
    filterFrom({
      type: kind,
      mode,
      uuid: group?.uuid,
      name: group?.name,
      subgroups,
      id: labelId,
      role,
      field,
      value: kind === 'birth_month' ? month : value,
      from,
      to
    })
  );

  const groupMatches = $derived.by(() => {
    const q = fold(groupQuery.trim());
    if (!q) return groups.slice(0, 30);
    return groups.filter((g) => fold([g.name, ...g.path].join(' ')).includes(q)).slice(0, 30);
  });

  const kindOptions: { value: FilterType; label: string }[] = $derived(
    FILTER_CHOICES.map((k) => ({ value: k, label: t(`people.table.kinds.${k}`) }))
  );

  const modeOptions = $derived.by(() => {
    switch (kind) {
      case 'group':
        return [
          { value: '', label: t('overview.mode.isIn') },
          { value: 'not', label: t('overview.mode.notIn') }
        ];
      case 'label':
        return [
          { value: '', label: t('overview.mode.has') },
          { value: 'not', label: t('overview.mode.hasNot') }
        ];
      case 'relation':
      case 'field':
        return [
          { value: '', label: t('overview.mode.has') },
          { value: 'missing', label: t('overview.mode.missing') }
        ];
      case 'favorite':
        return [
          { value: '', label: t('people.table.filter.followed') },
          { value: 'not', label: t('people.table.filter.notFollowed') }
        ];
      default:
        return [];
    }
  });

  // A mode that belongs to another kind of filter goes back to the first
  $effect(() => {
    const options = modeOptions;
    if (options.length && !options.some((o) => o.value === mode)) {
      untrack(() => (mode = options[0]?.value ?? ''));
    }
  });

  const fieldOptions = $derived([
    ...BUILTIN_FIELDS.map((f) => ({ value: f, label: checkLabel(f) })),
    ...fields.map((f) => ({ value: f, label: fieldLabel(f) }))
  ]);

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!result) return;
    onapply(result);
    open = false;
  }
</script>

<Sheet bind:open title={filter ? t('people.table.sheet.edit') : t('people.table.sheet.add')}>
  <form id="overview-filter-form" class="form" onsubmit={submit} novalidate>
    <Select label={t('people.table.sheet.kind')} bind:value={kind} options={kindOptions} />

    {#if modeOptions.length}
      <Select label={t('people.table.sheet.mode')} bind:value={mode} options={modeOptions} />
    {/if}

    {#if kind === 'group'}
      {#if group}
        <div class="chosen">
          <Chip
            label={group.name}
            icon={groupIcon(groups.find((g) => g.uuid === group?.uuid)?.type ?? '')}
            onremove={() => (group = null)}
          />
        </div>
      {:else}
        <Combobox
          label={t('people.table.sheet.group')}
          placeholder={t('overview.searchGroup')}
          bind:query={groupQuery}
          items={groupMatches}
          key={(g: GroupSummary) => g.uuid}
          text={(g: GroupSummary) => g.name}
          onselect={(g: GroupSummary) => (group = { uuid: g.uuid, name: g.name })}
        >
          {#snippet item(g: GroupSummary)}
            <span class="group">
              <span>{g.name}</span>
              {#if g.path.length}<span class="path">{g.path.join(' › ')}</span>{/if}
            </span>
          {/snippet}
        </Combobox>
      {/if}
      <Toggle label={t('people.table.sheet.subgroups')} bind:checked={subgroups} />
    {:else if kind === 'label'}
      {#if labels.length}
        <Select
          label={t('people.table.sheet.label')}
          bind:value={labelId}
          options={labels.map((l) => ({ value: l.id, label: l.name }))}
        />
      {:else}
        <p class="none">{t('people.table.sheet.noLabels')}</p>
      {/if}
    {:else if kind === 'relation'}
      <Select
        label={t('people.table.sheet.role')}
        bind:value={role}
        options={roles.map((r) => ({ value: r, label: relationLabel(r) }))}
      />
    {:else if kind === 'field'}
      <Select label={t('people.table.sheet.field')} bind:value={field} options={fieldOptions} />
    {:else if kind === 'birth_year'}
      <div class="pair">
        <Input
          label={t('people.table.sheet.from')}
          type="number"
          inputmode="numeric"
          bind:value={from}
        />
        <Input
          label={t('people.table.sheet.to')}
          type="number"
          inputmode="numeric"
          bind:value={to}
        />
      </div>
    {:else if kind === 'birth_month'}
      <Select
        label={t('people.table.sheet.month')}
        bind:value={month}
        options={Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: monthName(i + 1) }))}
      />
    {:else if kind === 'city' || kind === 'last_name' || kind === 'name'}
      <Input label={t('people.table.sheet.value')} bind:value />
    {/if}

    {#if filter && onremove}
      <div class="danger">
        <Button
          variant="ghost"
          icon={Trash}
          onclick={() => {
            onremove();
            open = false;
          }}
        >
          {t('people.table.sheet.remove')}
        </Button>
      </div>
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="overview-filter-form" disabled={!result}>
      {filter ? t('people.table.sheet.apply') : t('common.add')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--s3);
  }

  .chosen {
    display: flex;
  }

  .group {
    display: grid;
  }

  .path,
  .none {
    color: var(--text-2);
    font-size: var(--t-xs);
  }

  .danger {
    display: flex;
  }
</style>
