<!--
  Gaver (draft 03): the plan for one occasion, with who still needs a gift, who has an idea
  and who is ready, what is spent, and what the family got. Picking someone (?person=) shows
  their history beside the plan: what they got and from whom, their wishlist and what the
  history noticed. The history has no scroll area of its own: it scrolls with the page. One
  that fits on the screen stays in view while the plan scrolls; a taller one scrolls along
  until its end is in view, and stays there. On smaller screens it is a sheet.
  Two pages show it: Planlegging (/gifts, the next occasion or ?event=) and an occasion
  opened from Hendelser (/gifts/events/<uuid>, with «Hendelser» as the current pill and a
  link back). Switching occasion stays on the same page. ?add=gift (the + sheet) opens the
  gift sheet.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import { MediaQuery } from 'svelte/reactivity';
  import { innerHeight } from 'svelte/reactivity/window';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Gift from '@lucide/svelte/icons/gift';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import PanelRightClose from '@lucide/svelte/icons/panel-right-close';
  import PanelRightOpen from '@lucide/svelte/icons/panel-right-open';
  import Repeat from '@lucide/svelte/icons/repeat';
  import type { GiftCard, GiftOccasion, PlanPerson, PlanState } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { planningQuery } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Progress from '#lib/ui/Progress.svelte';
  import ResizeHandle from '#lib/ui/ResizeHandle.svelte';
  import { PanelHidden } from '#lib/ui/panel-hidden.svelte.ts';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import EventSheet from './EventSheet.svelte';
  import GiftHistory from './GiftHistory.svelte';
  import GiftRow from './GiftRow.svelte';
  import GiftSheet from './GiftSheet.svelte';
  import GiftsNav from './GiftsNav.svelte';
  import {
    byState,
    fromText,
    nextChristmas,
    occasionIcon,
    occasionLabel,
    occasionLine
  } from './gifts.ts';
  import { fullName, type PickPerson } from './people.ts';
  import SwapProductSheet from './SwapProductSheet.svelte';

  let {
    event,
    section
  }: {
    /** The occasion; null: the next one. */
    event: string | null;
    /** The page it is on: Planlegging, or an occasion under Hendelser. */
    section: 'planning' | 'events';
  } = $props();

  const personParam = $derived(page.url.searchParams.get('person'));

  const plan = createQuery(() => planningQuery(event));
  const data = $derived(plan.data);
  const occasion = $derived(data?.occasion ?? null);
  const groups = $derived(byState(data?.people ?? []));
  /** What the family means to spend here, and what is left of it (below zero: over). */
  const budget = $derived(occasion?.budget ? Number(occasion.budget) : null);
  const budgetLeft = $derived(budget === null ? 0 : budget - (data?.totals.spent ?? 0));

  // The history sits beside the plan on a wide screen, in a sheet on smaller ones.
  const wide = new MediaQuery('(width >= 980px)');
  let panelWidth = $state(400);
  const folded = new PanelHidden('gifts-history');
  let panelHeight = $state(0);
  /** Space above and below the history when it stays in view: --s6. */
  const GAP = 24;
  /**
   * Where the history stops as the page scrolls: at the top when it fits on the screen, or,
   * when it is taller, once its end is in view (a negative top).
   */
  const panelTop = $derived(Math.min(GAP, (innerHeight.current ?? 0) - panelHeight - GAP));
  /** Whose history shows: the one picked, or on a wide screen the first on the plan. */
  const selected = $derived(
    personParam ?? (wide.current ? (data?.people[0]?.person.uuid ?? null) : null)
  );
  const selectedName = $derived.by(() => {
    const entry = data?.people.find((p) => p.person.uuid === selected);
    return entry ? fullName(entry.person) : '';
  });

  type Change = { event?: string | null; person?: string | null };
  function hrefWith(change: Change): string {
    // A one-off copy to build a link from, not state.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const next = new URLSearchParams(page.url.search);
    next.delete('add');
    if (change.person !== undefined) {
      if (change.person) next.set('person', change.person);
      else next.delete('person');
    }
    if (change.event !== undefined) next.delete('person');
    const target = change.event === undefined ? event : change.event;
    let path: string;
    if (section === 'events') {
      // The occasion is in the path; without one, back to the list.
      next.delete('event');
      path = target ? resolve('/gifts/events/[uuid]', { uuid: target }) : resolve('/gifts/events');
    } else {
      if (target) next.set('event', target);
      else next.delete('event');
      path = resolve('/gifts');
    }
    const query = next.toString();
    return path + (query ? `?${query}` : '');
  }
  function go(change: Change, replace = false) {
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- hrefWith resolves the path
    return goto(hrefWith(change), { replace, reset: false });
  }

  // ── Sheets (one at a time) ────────────────────────────────────────────────
  let giftOpen = $state(false);
  let giftEdit = $state<GiftCard | null>(null);
  let giftFor = $state<PickPerson | null>(null);
  let swapOpen = $state(false);
  let swapGift = $state<GiftCard | null>(null);
  let eventOpen = $state(false);
  let eventEdit = $state<GiftOccasion | null>(null);

  function addGift(entry?: PlanPerson) {
    giftEdit = null;
    giftFor = entry ? entry.person : null;
    giftOpen = true;
  }
  function editGift(gift: GiftCard) {
    giftEdit = gift;
    giftFor = null;
    giftOpen = true;
  }
  function swapProduct(gift: GiftCard) {
    swapGift = gift;
    swapOpen = true;
  }
  function newEvent() {
    eventEdit = null;
    eventOpen = true;
  }
  function editEvent(o: GiftOccasion) {
    eventEdit = o;
    eventOpen = true;
  }

  // The + sheet links here with ?add=gift: a new gift for the occasion shown, once it is known.
  $effect(() => {
    if (page.url.searchParams.get('add') !== 'gift' || !data) return;
    untrack(() => {
      addGift();
      void go({}, true);
    });
  });

  const occasionItems: MenuItem[] = $derived([
    ...(data?.occasions ?? []).slice(0, 12).map((o) => ({
      label: occasionLabel(o),
      icon: occasionIcon(o.event_type),
      selected: o.uuid === occasion?.uuid,
      onselect: () => void go({ event: o.uuid })
    })),
    { separator: true } as const,
    ...(occasion
      ? [
          {
            label: t('gifts.editEvent'),
            icon: Pencil,
            onselect: () => {
              eventEdit = occasion;
              eventOpen = true;
            }
          }
        ]
      : []),
    { label: t('gifts.newEvent'), icon: Plus, onselect: newEvent }
  ]);

  // ── The plan ─────────────────────────────────────────────────────────────
  const LIMIT = 6;
  let showAll = $state<Record<PlanState, boolean>>({ missing: false, idea: false, ready: false });
  const GROUPS: { state: PlanState; title: string }[] = $derived([
    { state: 'missing', title: t('gifts.plan.missing') },
    { state: 'idea', title: t('gifts.plan.idea') },
    { state: 'ready', title: t('gifts.plan.ready') }
  ]);

  const christmas = $derived(nextChristmas());
  const OccasionIcon = $derived(occasionIcon(occasion?.event_type ?? 'other'));
</script>

<PageHeader
  eyebrow={section === 'planning' ? t('gifts.title') : undefined}
  back={section === 'events'
    ? { href: resolve('/gifts/events'), label: t('gifts.events') }
    : undefined}
  title={occasion?.name ?? t('gifts.title')}
  phoneTitle={t('gifts.title')}
>
  {#snippet actions()}
    {#if data?.occasions.length}
      <Menu label={t('gifts.plan.pickOccasion')} items={occasionItems}>
        {#snippet trigger(props)}
          <Button {...props}>
            <span class="pick">
              <OccasionIcon />
              {occasion ? occasionLabel(occasion) : t('gifts.plan.pickOccasion')}
              <ChevronDown />
            </span>
          </Button>
        {/snippet}
      </Menu>
    {/if}
    <Button variant="primary" icon={Plus} onclick={() => addGift()}>{t('gifts.gift')}</Button>
  {/snippet}
</PageHeader>

{#if occasion}
  <div class="phone-event">
    <div>
      <b>{occasion.name}</b>
      <span>{occasionLine(occasion)}</span>
    </div>
    <div class="phone-actions">
      <Menu label={t('gifts.plan.pickOccasion')} items={occasionItems}>
        {#snippet trigger(props)}
          <Button size="sm" icon={Repeat} {...props}>{t('gifts.plan.switch')}</Button>
        {/snippet}
      </Menu>
      <Button size="sm" variant="primary" icon={Plus} onclick={() => addGift()}>
        {t('gifts.gift')}
      </Button>
    </div>
  </div>
{/if}

<GiftsNav current={section} />

{#if !data && plan.error}
  <Card>
    <EmptyState compact title={t('ui.failed', { message: plan.error.message })}>
      {#snippet action()}
        <Button onclick={() => plan.refetch()}>{t('ui.retry')}</Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else if !data}
  <div class="loading" aria-busy="true">
    <Skeleton lines={2} />
    <Skeleton lines={5} />
  </div>
{:else if !occasion && !data.people.length}
  <Card>
    <EmptyState icon={Gift} title={t('gifts.plan.noneTitle')} text={t('gifts.plan.noneText')}>
      {#snippet action()}
        <Button variant="primary" onclick={newEvent}>
          {t('gifts.plan.planChristmas', { name: christmas.name })}
        </Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else}
  <Card>
    <div class="summary">
      <div>
        <div class="k">{t('gifts.plan.readyLabel')}</div>
        <div class="v">
          {t('gifts.plan.readyOf', { ready: data.totals.ready, people: data.totals.people })}
          <small>{t('gifts.plan.readySmall')}</small>
        </div>
        <div class="bar">
          <Progress
            value={data.totals.ready}
            max={data.totals.people}
            label={t('gifts.plan.readyOf', {
              ready: data.totals.ready,
              people: data.totals.people
            })}
          />
        </div>
      </div>
      <div>
        <div class="k">{t('gifts.plan.spent')}</div>
        <div class="v">
          {formatKroner(data.totals.spent)}
          {#if budget !== null}
            <small>{t('gifts.plan.spentOf', { budget: formatKroner(budget) })}</small>
          {/if}
        </div>
        {#if budget !== null}
          <div class="money" class:over={budgetLeft < 0}>
            {budgetLeft < 0
              ? t('gifts.plan.budgetOver', { amount: formatKroner(-budgetLeft) })
              : t('gifts.plan.budgetLeft', { amount: formatKroner(budgetLeft) })}
          </div>
        {:else if occasion}
          <button type="button" class="money set" onclick={() => editEvent(occasion)}>
            {t('gifts.plan.setBudget')}
          </button>
        {/if}
      </div>
      <div>
        <div class="k">{t('gifts.plan.left')}</div>
        <div class="v">
          {data.totals.missing}
          <small>{t('gifts.plan.leftSmall', { ideas: data.totals.ideas })}</small>
        </div>
      </div>
    </div>
  </Card>

  <div class="plan">
    <div class="lists">
      {#if !data.people.length}
        <Card>
          <EmptyState compact title={t('gifts.plan.emptyTitle')} text={t('gifts.plan.emptyText')}>
            {#snippet action()}
              <Button icon={Plus} onclick={() => addGift()}>{t('gifts.gift')}</Button>
            {/snippet}
          </EmptyState>
        </Card>
      {/if}
      {#each GROUPS as group (group.state)}
        {@const list = groups[group.state]}
        {#if list.length}
          <section class="group">
            <div class="group-head">
              <h2>{group.title}</h2>
              <Tag>{list.length}</Tag>
              {#if list.length > LIMIT}
                <button
                  type="button"
                  class="more"
                  aria-expanded={showAll[group.state]}
                  onclick={() => (showAll[group.state] = !showAll[group.state])}
                >
                  {showAll[group.state] ? t('gifts.plan.showFewer') : t('gifts.plan.showAll')}
                  <ChevronRight />
                </button>
              {/if}
            </div>
            <Card flush>
              <ul class="rows">
                {#each showAll[group.state] ? list : list.slice(0, LIMIT) as entry (entry.person.uuid)}
                  <GiftRow
                    {entry}
                    {occasion}
                    href={hrefWith({ person: entry.person.uuid })}
                    selected={entry.person.uuid === selected}
                    onadd={addGift}
                  />
                {/each}
              </ul>
            </Card>
          </section>
        {/if}
      {/each}

      {#if data.received.length}
        <section class="group">
          <div class="group-head">
            <h2>{t('gifts.plan.received')}</h2>
            <Tag>{data.received.length}</Tag>
          </div>
          <Card flush>
            <ul class="rows">
              {#each data.received as gift (gift.uuid)}
                <li>
                  <button type="button" class="got" onclick={() => editGift(gift)}>
                    <Thumb src={mediaUrl(gift.image)} />
                    <span class="main">
                      <span class="title">{gift.title}</span>
                      <span class="from">{t('gifts.hist.from')} <b>{fromText(gift)}</b></span>
                    </span>
                    {#if gift.price}<span class="price">{formatKroner(gift.price)}</span>{/if}
                  </button>
                </li>
              {/each}
            </ul>
          </Card>
        </section>
      {/if}
    </div>

    {#if wide.current && selected}
      <aside
        class="history"
        class:folded={folded.hidden}
        aria-label={t('gifts.history')}
        style:width={folded.hidden ? undefined : `${panelWidth}px`}
        style:top="{panelTop}px"
        bind:offsetHeight={panelHeight}
      >
        {#if folded.hidden}
          <IconButton
            icon={PanelRightOpen}
            label={t('ui.showPanel')}
            size="sm"
            onclick={() => folded.set(false)}
          />
        {:else}
          <ResizeHandle
            bind:width={panelWidth}
            initial={400}
            min={320}
            max={640}
            edge="left"
            from="tablet"
            label={t('ui.resize')}
            storageKey="gifts-history"
          />
          <div class="fold">
            <IconButton
              icon={PanelRightClose}
              label={t('ui.hidePanel')}
              size="sm"
              onclick={() => folded.set(true)}
            />
          </div>
          <Card>
            {#key selected}
              <GiftHistory uuid={selected} {occasion} onedit={editGift} />
            {/key}
          </Card>
        {/if}
      </aside>
    {/if}
  </div>
{/if}

{#if !wide.current}
  <Sheet
    open={Boolean(personParam)}
    title={selectedName || t('gifts.history')}
    onclose={() => {
      if (personParam) void go({ person: null }, true);
    }}
  >
    {#if personParam}
      <GiftHistory uuid={personParam} {occasion} head={false} onedit={editGift} />
    {/if}
  </Sheet>
{/if}

<GiftSheet
  bind:open={giftOpen}
  gift={giftEdit}
  recipient={giftFor}
  occasion={occasion?.uuid ?? null}
  occasions={data?.occasions ?? []}
  onswap={swapProduct}
/>
<SwapProductSheet bind:open={swapOpen} gift={swapGift} />
<EventSheet
  bind:open={eventOpen}
  event={eventEdit}
  onsaved={(uuid: string) => void go({ event: uuid })}
  ondeleted={() => void go({ event: null })}
/>

<style>
  .pick {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
  }

  .pick :global(.lucide) {
    color: var(--text-3);
  }

  .phone-event {
    display: none;
  }

  .loading {
    display: grid;
    gap: var(--s6);
  }

  .summary {
    display: grid;
    grid-template-columns: 1.4fr 1fr 1fr;
    gap: var(--s5);
    align-items: center;
    padding: var(--s5) var(--card-pad) var(--s4);
  }

  .k {
    margin-bottom: var(--s1);
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 550;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .v {
    font-size: var(--t-xl);
    font-variant-numeric: tabular-nums;
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  .v small {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-weight: 500;
    letter-spacing: 0;
  }

  .bar {
    margin-top: var(--s2);
  }

  .money {
    margin-top: var(--s1);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .money.over {
    color: var(--bad);
    font-weight: 550;
  }

  .set {
    color: var(--primary);
    font-weight: 550;
  }

  .set:hover {
    text-decoration: underline;
  }

  .plan {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--s6);
    align-items: start;
    margin-top: var(--s6);
  }

  .lists {
    min-width: 0;
  }

  .group + .group {
    margin-top: var(--s6);
  }

  .group-head {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin-bottom: var(--s2);
  }

  .group-head h2 {
    font-size: var(--t-lg);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  .more {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    margin-left: auto;
    color: var(--primary);
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .more :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .rows > :global(li + li) {
    border-top: var(--hairline) solid var(--border);
  }

  .got {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: var(--tap);
    padding: var(--s3) var(--card-pad);
    text-align: left;
  }

  .got:hover {
    background: var(--surface-hover);
  }

  .main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .title {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .from {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .from b {
    color: var(--text);
    font-weight: 550;
  }

  .price {
    flex-shrink: 0;
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  .history {
    position: sticky;
    min-width: 0;
  }

  .fold {
    display: flex;
    justify-content: flex-end;
    margin-bottom: var(--s1);
  }

  @media (width <= 979px) {
    .plan {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (width <= 767px) {
    .phone-event {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--s3);
      margin: var(--s1) 0 var(--s3);
    }

    .phone-event > div:first-child {
      display: grid;
      min-width: 0;
    }

    .phone-actions {
      display: flex;
      flex-shrink: 0;
      gap: var(--s2);
    }

    .phone-event b {
      font-size: var(--t-2xl);
      font-weight: var(--display-weight);
      letter-spacing: var(--display-tracking);
      line-height: 1.1;
    }

    .phone-event span {
      color: var(--text-2);
      font-size: var(--t-sm);
    }

    .summary {
      grid-template-columns: 1fr 1fr;
      gap: var(--s4);
      padding: var(--s4);
    }

    .summary > :first-child {
      grid-column: 1 / -1;
    }

    .plan {
      margin-top: var(--s5);
    }
  }
</style>
