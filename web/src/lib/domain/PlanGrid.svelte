<!--
  The gift plan as a spreadsheet (draft 03c: A's grid under C, and the owner's note of 8 Dec:
  «nederst, ikke midt på siden»). Closed it is a slim bar fixed to the bottom of the window,
  inside the content area: «Rutenett · 12 mottakere ⌃». Opened it is a panel from the bottom;
  drag its top edge (or arrow keys on it) for the height, and the table fills exactly that
  with its own scroll. Full screen covers the whole window (Esc leaves). Open or not, and the
  height, are kept on this device. The page gets room at the bottom so nothing hides behind
  it. Lean tools: search, status chips, «Kolonner», ⋯ («Rediger i tabellen» is in ⋯). Not on
  a phone: the list is the plan there.
-->
<script lang="ts">
  import { untrack } from 'svelte';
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
  import { giftVeil } from '#lib/ui/secret.svelte.ts';
  import { STEPS, formatNumber, giftTitle, kroner, recipientName, stepLabel } from './gift-plan.ts';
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

  // ── Open or not, and the height: kept on this device ──
  const KEY = 'way2-gift-grid';
  const BAR = 40;
  const MIN = 180;
  const saved = untrack(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? '{}') as { open?: boolean; h?: number };
    } catch {
      return {};
    }
  });
  let dock = $state<'bar' | 'open' | 'full'>(saved.open ? 'open' : 'bar');
  let height = $state(saved.h ?? Math.round(window.innerHeight * 0.45));
  const maxHeight = () => window.innerHeight - 96;
  const clamp = (h: number) => Math.round(Math.max(MIN, Math.min(maxHeight(), h)));
  $effect(() => {
    localStorage.setItem(KEY, JSON.stringify({ open: dock !== 'bar', h: height }));
  });

  let drag: { y: number; h: number } | null = null;
  let dragging = $state(false);
  function ondown(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { y: e.clientY, h: height };
    dragging = true;
  }
  function onmove(e: PointerEvent) {
    if (drag) height = clamp(drag.h + drag.y - e.clientY);
  }
  function onup() {
    drag = null;
    dragging = false;
  }
  function onhandlekey(e: KeyboardEvent) {
    const step = e.shiftKey ? 120 : 40;
    if (e.key === 'ArrowUp') height = clamp(height + step);
    else if (e.key === 'ArrowDown') height = clamp(height - step);
    else return;
    e.preventDefault();
  }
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

  // The eye by ⋯ (secret.svelte.ts) holds here too: blurred gifts (until «Vis» in their row
  // above) are «Skjult» in the table, and at «Skjul gavene» every gift cell is, with or without
  // something in it. The search does not find what is hidden.
  const veilOf = (r: PlanRecipient) => giftVeil(r.key, Boolean(r.hidden_from));
  /** The household's row while blurred: its cost and step are «Skjult» too (PlanRow blurs them). */
  const homeMasked = (r: PlanRecipient) =>
    Boolean(r.hidden_from) && veilOf(r) !== 'none' && r.gifts.length > 0;
  const masked = (r: PlanRecipient, text: string) => {
    const veil = veilOf(r);
    return veil === 'hide' || (veil === 'blur' && text) ? t('gifts.planner.secretCell') : text;
  };

  const rows = $derived.by(() => {
    const q = fold(query.trim());
    return recipients.filter(
      (r) =>
        inChip(r, chip) &&
        (!q ||
          [
            recipientName(r),
            ...(veilOf(r) === 'none'
              ? [r.comment ?? '', lastGot(r), ...r.gifts.map((g) => g.title)]
              : [])
          ].some((v) => fold(v).includes(q)))
    );
  });

  const chosenTitles = (r: PlanRecipient) =>
    r.gifts
      .filter((g) => g.chosen)
      .map(giftTitle)
      .join(', ');
  const lastGot = (r: PlanRecipient) =>
    r.past
      .find((o) => o.got.length)
      ?.got.map((g) => g.title)
      .join(', ') ?? '';
  const cost = (r: PlanRecipient) =>
    r.spent
      ? formatNumber(r.spent)
      : r.planned
        ? t('gifts.planner.about', { amount: formatNumber(r.planned) })
        : '';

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
    {
      key: 'gift',
      label: t('gifts.planner.colGift'),
      text: (r) => masked(r, chosenTitles(r)),
      width: 240
    },
    {
      key: 'cost',
      label: t('gifts.planner.gridCost'),
      numeric: true,
      width: 110,
      missing: false,
      // Hidden only at «Skjul», as in the row's budget (one gift's sum is its price).
      text: (r) =>
        veilOf(r) === 'hide' || homeMasked(r) ? t('gifts.planner.secretCell') : cost(r),
      sortValue: (r) => (veilOf(r) === 'hide' || homeMasked(r) ? null : r.spent + r.planned || null)
    },
    {
      key: 'status',
      label: t('gifts.planner.colStatus'),
      width: 120,
      missing: false,
      text: (r) => (homeMasked(r) ? t('gifts.planner.secretCell') : stepLabel(r.status)),
      sortValue: (r) => (homeMasked(r) ? -1 : ORDER.indexOf(r.status))
    },
    {
      key: 'last',
      label: t('gifts.planner.gridLast'),
      text: (r) => masked(r, lastGot(r)),
      width: 200
    },
    {
      key: 'comment',
      label: t('gifts.planner.comment'),
      width: 240,
      text: (r) => masked(r, r.comment ?? ''),
      locked: (r) =>
        veilOf(r) !== 'none'
          ? t('gifts.planner.secret', { name: recipientName(r) })
          : r.uuid
            ? null
            : t('gifts.planner.setBudget'),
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
  <!-- Room at the bottom of the page, so the last row is not hidden behind the dock. -->
  <div class="room" style:height="{dock === 'open' ? height : BAR}px"></div>
  <section
    class="dock"
    class:dragging
    data-state={dock}
    style:height={dock === 'open' ? `${height}px` : undefined}
    aria-label={t('gifts.planner.grid')}
  >
    {#if dock === 'open'}
      <!-- A focusable separator is a splitter: it takes the arrow keys (ARIA window splitter). -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div
        class="handle"
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('gifts.planner.gridResize')}
        aria-valuenow={height}
        aria-valuemin={MIN}
        tabindex="0"
        onpointerdown={ondown}
        onpointermove={onmove}
        onpointerup={onup}
        onpointercancel={onup}
        onkeydown={onhandlekey}
      ></div>
    {/if}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="bar" onclick={() => (dock = dock === 'bar' ? 'open' : 'bar')}>
      <Sheet />
      <b>{t('gifts.planner.grid')}</b>
      <span class="note">· {t('gifts.planner.gridCount', { count: recipients.length })}</span>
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
          lean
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
  .room {
    flex-shrink: 0;
  }

  /* Fixed to the bottom of the window, inside the content area (right of the menu). */
  .dock {
    position: fixed;
    z-index: 5;
    right: 0;
    bottom: 0;
    left: var(--side-w);
    display: flex;
    flex-direction: column;
    border-top: var(--hairline) solid var(--border-strong);
    background: var(--surface);
  }

  .dock[data-state='full'] {
    z-index: calc(var(--z-bar) + 20);
    inset: 0;
    border-top: 0;
  }

  .dock.dragging {
    user-select: none;
  }

  .handle {
    position: absolute;
    z-index: 1;
    top: calc(var(--s1) * -1);
    right: 0;
    left: 0;
    height: var(--s2);
    cursor: ns-resize;
    touch-action: none;
  }

  .handle::after {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 36px;
    height: 3px;
    border-radius: var(--radius-full);
    background: var(--border-strong);
    content: '';
    transform: translate(-50%, -50%);
  }

  .handle:hover::after,
  .handle:focus-visible::after,
  .dragging .handle::after {
    background: var(--primary);
  }

  .handle:focus-visible {
    outline: none;
  }

  .bar {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--s2);
    height: 40px;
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

  /* The table fills the panel's height exactly, with its own scroll. */
  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    border-top: var(--hairline) solid var(--border);
  }

  .search {
    width: 14rem;
  }

  @media (width <= 1099px) {
    .dock:not([data-state='full']) {
      left: var(--rail-w);
    }
  }

  .none {
    padding: var(--s6);
    color: var(--text-3);
    text-align: center;
  }
</style>
