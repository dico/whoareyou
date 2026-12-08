<!--
  The gift plan as a spreadsheet (draft 03c: A's grid under C): closed as a bar at the bottom
  of the page, opened to fill in budgets and comments for everyone at once, or full screen
  over the whole window (Esc leaves). Search, status chips and sorting by a header (DataTable).
  Not on a phone: the list is the plan there.
-->
<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ChevronUp from '@lucide/svelte/icons/chevron-up';
  import Maximize2 from '@lucide/svelte/icons/maximize-2';
  import Minimize2 from '@lucide/svelte/icons/minimize-2';
  import Search from '@lucide/svelte/icons/search';
  import Sheet from '@lucide/svelte/icons/sheet';
  import type { PlanRecipient, PlanStep } from '#contracts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Chip from '#lib/ui/Chip.svelte';
  import DataTable from '#lib/ui/DataTable.svelte';
  import type { Column, TableSort } from '#lib/ui/data-table.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import { STEPS, formatNumber, kroner, recipientName, stepLabel } from './gift-plan.ts';
  import { fold } from './people.ts';

  let {
    recipients,
    onbudget,
    oncomment
  }: {
    recipients: readonly PlanRecipient[];
    onbudget: (r: PlanRecipient, budget: number | null) => Promise<unknown>;
    oncomment: (r: PlanRecipient, comment: string | null) => Promise<unknown>;
  } = $props();

  const phone = new MediaQuery('(width <= 767px)');
  let dock = $state<'bar' | 'open' | 'full'>('bar');
  let query = $state('');
  let chip = $state<'all' | 'unset' | PlanStep>('all');
  let sort = $state<TableSort>(null);
  let visible = $state(['who', 'budget', 'gift', 'cost', 'status', 'last', 'comment']);

  const ORDER: readonly PlanStep[] = ['none', 'pick', ...STEPS];
  const inChip = (r: PlanRecipient, c: typeof chip) =>
    c === 'all' || (c === 'unset' ? r.status === 'none' || r.status === 'pick' : r.status === c);
  const CHIPS = $derived(
    (['all', 'unset', ...STEPS] as const)
      .map((c) => ({
        key: c,
        label:
          c === 'all'
            ? t('gifts.planner.gridAll')
            : c === 'unset'
              ? t('gifts.planner.gridUnset')
              : stepLabel(c),
        n: recipients.filter((r) => inChip(r, c)).length
      }))
      .filter((c) => c.key === 'all' || c.n)
  );

  const rows = $derived.by(() => {
    const q = fold(query.trim());
    return recipients.filter(
      (r) =>
        inChip(r, chip) &&
        (!q ||
          [recipientName(r), r.comment ?? '', ...r.gifts.map((g) => g.title)].some((v) =>
            fold(v).includes(q)
          ))
    );
  });

  const chosenTitles = (r: PlanRecipient) =>
    r.gifts
      .filter((g) => g.chosen)
      .map((g) => g.title)
      .join(', ');
  const lastGot = (r: PlanRecipient) =>
    r.past
      .find((o) => o.got.length)
      ?.got.map((g) => g.title)
      .join(', ') ?? '';

  const columns = $derived.by((): Column<PlanRecipient>[] => [
    { key: 'who', label: t('gifts.planner.colWho'), text: recipientName, fixed: true, width: 220 },
    {
      key: 'budget',
      label: t('gifts.planner.colBudget'),
      numeric: true,
      width: 110,
      text: (r) => (r.budget ? formatNumber(Number(r.budget)) : ''),
      sortValue: (r) => kroner(r.budget),
      edit: {
        parts: (r) => [
          { key: 'budget', value: r.budget ? String(Math.round(Number(r.budget))) : '' }
        ],
        save: async (r, changed) => {
          const n = Number((changed.budget ?? '').replace(/\s/g, '').replace(',', '.'));
          await onbudget(r, changed.budget && Number.isFinite(n) && n > 0 ? Math.round(n) : null);
        },
        check: (value) =>
          !value.trim() || Number.isFinite(Number(value.replace(/\s/g, '').replace(',', '.')))
            ? null
            : t('gifts.planner.colBudget')
      }
    },
    { key: 'gift', label: t('gifts.planner.colGift'), text: chosenTitles, width: 240 },
    {
      key: 'cost',
      label: t('gifts.planner.gridCost'),
      numeric: true,
      width: 110,
      missing: false,
      text: (r) =>
        r.spent
          ? formatNumber(r.spent)
          : r.planned
            ? t('gifts.planner.about', { amount: formatNumber(r.planned) })
            : '',
      sortValue: (r) => r.spent + r.planned || null
    },
    {
      key: 'status',
      label: t('gifts.planner.colStatus'),
      width: 120,
      missing: false,
      text: (r) => stepLabel(r.status),
      sortValue: (r) => ORDER.indexOf(r.status)
    },
    { key: 'last', label: t('gifts.planner.gridLast'), text: lastGot, width: 200 },
    {
      key: 'comment',
      label: t('gifts.planner.comment'),
      width: 240,
      text: (r) => r.comment ?? '',
      locked: (r) => (r.uuid ? null : t('gifts.planner.setBudget')),
      edit: {
        parts: (r) => [{ key: 'comment', value: r.comment ?? '' }],
        save: async (r, changed) => {
          await oncomment(r, changed.comment?.trim() || null);
        }
      }
    }
  ]);

  // Full screen covers the whole window; Esc leaves it.
  $effect(() => {
    if (dock !== 'full') return;
    const onkey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) dock = 'open';
    };
    document.documentElement.style.overflow = 'hidden';
    window.addEventListener('keydown', onkey);
    return () => {
      document.documentElement.style.overflow = '';
      window.removeEventListener('keydown', onkey);
    };
  });
</script>

{#if !phone.current}
  <section class="dock" data-state={dock} aria-label={t('gifts.planner.grid')}>
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="bar" onclick={() => (dock = dock === 'bar' ? 'open' : 'bar')}>
      <Sheet />
      <b>{t('gifts.planner.grid')}</b>
      <span class="note">{t('gifts.planner.gridCount', { count: recipients.length })}</span>
      <span class="spacer"></span>
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <span class="buttons" onclick={(e) => e.stopPropagation()}>
        <IconButton
          size="sm"
          icon={dock === 'full' ? Minimize2 : Maximize2}
          label={dock === 'full' ? t('gifts.planner.gridExitFull') : t('gifts.planner.gridFull')}
          onclick={() => (dock = dock === 'full' ? 'open' : 'full')}
        />
        <IconButton
          size="sm"
          icon={dock === 'bar' ? ChevronUp : ChevronDown}
          label={dock === 'bar' ? t('gifts.planner.gridOpen') : t('gifts.planner.gridClose')}
          onclick={() => (dock = dock === 'bar' ? 'open' : 'bar')}
        />
      </span>
    </div>
    {#if dock !== 'bar'}
      <div class="body">
        <DataTable
          label={t('gifts.planner.grid')}
          {rows}
          {columns}
          rowKey={(r: PlanRecipient) => r.key}
          bind:visible
          bind:sort
          editing
          storageKey="gift-plan"
          csvName={t('gifts.planner.gridFile')}
          countText={(shown: number, total: number) =>
            t('gifts.planner.gridShown', { shown, total })}
          onreset={() => {
            query = '';
            chip = 'all';
          }}
        >
          {#snippet toolbar()}
            <div class="search">
              <Input
                label={t('gifts.planner.gridSearch')}
                hideLabel
                type="search"
                icon={Search}
                placeholder={t('gifts.planner.gridSearch')}
                bind:value={query}
              />
            </div>
          {/snippet}
          {#snippet chips()}
            {#each CHIPS as c (c.key)}
              <Chip
                label={`${c.label} ${c.n}`}
                active={chip === c.key}
                onclick={() => (chip = chip === c.key ? 'all' : c.key)}
              />
            {/each}
          {/snippet}
          {#snippet empty()}
            <p class="none">{t('gifts.planner.gridNone')}</p>
          {/snippet}
        </DataTable>
      </div>
    {/if}
  </section>
{/if}

<style>
  .dock {
    position: sticky;
    z-index: 5;
    bottom: 0;
    display: flex;
    flex-direction: column;
    margin: var(--s8) calc(var(--s6) * -1) 0;
    border-top: var(--hairline) solid var(--border-strong);
    background: var(--surface);
  }

  .dock[data-state='full'] {
    position: fixed;
    z-index: calc(var(--z-bar) + 20);
    inset: 0;
    margin: 0;
    border-top: 0;
  }

  .bar {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--s2);
    height: 44px;
    padding: 0 var(--s2) 0 var(--s4);
    cursor: pointer;
    user-select: none;
  }

  .bar:hover {
    background: var(--surface-hover);
  }

  .bar > :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--primary);
  }

  .bar b {
    font-size: var(--t-sm);
    font-weight: 650;
  }

  .note {
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  .spacer {
    flex: 1;
  }

  .buttons {
    display: flex;
    gap: var(--s1);
  }

  .body {
    display: flex;
    flex-direction: column;
    height: 42vh;
    border-top: var(--hairline) solid var(--border);
  }

  .dock[data-state='full'] .body {
    flex: 1;
    height: auto;
    min-height: 0;
  }

  .search {
    width: 16rem;
  }

  .none {
    padding: var(--s6);
    color: var(--text-3);
    text-align: center;
  }
</style>
