<!--
  One recipient on the gift plan (draft 03c, C): who, their gift («2 gaver: Bok, Sokker»), the
  budget bar (the budget is changed right here) and the status in five steps. A row without a
  gift says so in red («Ingen gave ennå») and has no status: a click opens it to add one. A click opens
  the row in place (PlanDetail); on a phone the page shows it in a sheet instead. With one
  gift, its name opens the gift in the panel on a large screen (peekGift: the product and the
  gift together); on a phone the card is one target, and the gift opens from the row's sheet.
  Rare actions are in ⋯: a name for the recipient, and taking them off the list.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Lock from '@lucide/svelte/icons/lock';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { GiftCard, GiftFamilyPerson, PlanRecipient } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { saveGift } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Secret from '#lib/ui/Secret.svelte';
  import { giftVeil } from '#lib/ui/secret.svelte.ts';
  import Thumb from '#lib/ui/Thumb.svelte';
  import PlanBudget from './PlanBudget.svelte';
  import PlanDetail from './PlanDetail.svelte';
  import PlanSteps from './PlanSteps.svelte';
  import { peekGift } from './product-peek.svelte.ts';
  import {
    giftSummary,
    kroner,
    recipientName,
    shortName,
    stepSaves,
    stepSummary,
    type Step
  } from './gift-plan.ts';
  import { contextText } from './people.ts';

  let {
    r,
    event,
    family = [],
    open,
    inline,
    highlight = false,
    ontoggle,
    onbudget,
    onrename,
    onremove,
    oncopy,
    onmerge
  }: {
    r: PlanRecipient;
    event: string;
    /** The household: who a new gift is from (PlanDetail). */
    family?: readonly GiftFamilyPerson[];
    open: boolean;
    /** Opens in place (large screens); otherwise the page shows a sheet. */
    inline: boolean;
    /** Just opened from a link (?person=): marked for a moment. */
    highlight?: boolean;
    ontoggle: () => void;
    onbudget: (r: PlanRecipient, budget: number | null) => Promise<unknown> | void;
    onrename: (r: PlanRecipient) => void;
    onremove: (r: PlanRecipient) => void;
    /** A gift's «Dupliser» and «Slå sammen …» (PlanDetail). */
    oncopy?: (gift: GiftCard) => void;
    onmerge?: (gift: GiftCard) => void;
  } = $props();

  const save = createMutation(() => saveGift);

  const name = $derived(recipientName(r));
  const short = $derived(shortName(r));
  /**
   * The eye by ⋯ (secret.svelte.ts): blurred until «Vis» (at «Vis» only for the household,
   * the lock), or not there at all at «Skjul».
   */
  const veil = $derived(giftVeil(r.key, Boolean(r.hidden_from)));

  const sub = $derived(contextText(r.context));
  const summary = $derived(giftSummary(r));
  const steps = $derived(stepSummary(r));
  /**
   * The household's own row while its gifts are blurred: what it costs and how far it has come
   * are blurred with them (the owner's notes, 9 and 10 Dec), also before there is a gift, until
   * «Vis» on the gift cell.
   */
  const homeVeiled = $derived(Boolean(r.hidden_from) && veil === 'blur');
  const avatars = $derived(r.members.slice(0, 2));

  /** A dot: every gift at this step. The word: those behind it move up to it. */
  function setStep(step: Step, onlyBehind: boolean) {
    for (const change of stepSaves(r, event, step, onlyBehind)) save.mutate(change);
  }

  /** A row with several gifts: a step opens it, where each gift's step is set by itself. */
  function openRow() {
    if (!open) ontoggle();
  }

  const menu: MenuItem[] = $derived([
    { label: t('gifts.planner.rename'), icon: PenLine, onselect: () => onrename(r) },
    ...(r.uuid
      ? [
          {
            label: t('gifts.planner.remove'),
            icon: Trash2,
            danger: true,
            onselect: () => onremove(r)
          }
        ]
      : [])
  ]);
</script>

<article id="plan-row-{r.key}" class="row" class:open={open && inline} class:highlight>
  <div
    class="line"
    role="button"
    tabindex="0"
    aria-expanded={open}
    aria-label={t('gifts.planner.open', { name })}
    onclick={ontoggle}
    onkeydown={(e) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        ontoggle();
      }
    }}
  >
    <span class="chev"><ChevronRight /></span>
    <span class="avatars" class:pair={avatars.length > 1}>
      {#if avatars.length}
        {#each avatars as m (m.uuid)}
          <Avatar
            name={m.type === 'contact' ? m.first_name : m.name}
            src={mediaUrl(m.avatar)}
            size={avatars.length > 1 ? 'xs' : 'sm'}
          />
        {/each}
      {:else}
        <Avatar {name} size="sm" />
      {/if}
    </span>
    <span class="who">
      <span class="name" title={name}>
        <span class="n">{short}</span>
        {#if r.hidden_from}
          <span class="lock" title={t('gifts.planner.hidden', { name: r.hidden_from })}>
            <Lock />
          </span>
        {/if}
      </span>
      {#if sub}<span class="sub">{sub}</span>{/if}
    </span>
    <span class="gift">
      {#if veil === 'hide'}
        <!-- Not even whether there is something: the same word on every row. -->
        <span class="t quiet hidden-gifts"><EyeOff />{t('gifts.planner.secretCell')}</span>
      {:else if summary.first}
        <Secret
          key={r.key}
          hidden={veil === 'blur'}
          start
          label={t('gifts.planner.secret', { name: short })}
        >
          <Thumb size="xs" src={mediaUrl(summary.first.image)} />
          {#if r.gifts.length === 1 && inline}
            {@const g = summary.first}
            <!-- One gift: its name opens it in the panel; the rest of the line opens the row. On
                 a phone the whole card opens the row's sheet, where the gift is one tap away. -->
            <button
              type="button"
              class="t open-gift"
              title={summary.text}
              onclick={(e) => {
                e.stopPropagation();
                peekGift(g, { plan: { event, row: r.uuid }, secret: r.key });
              }}
              onkeydown={(e) => e.stopPropagation()}
            >
              {summary.text}
            </button>
          {:else}
            <span class="t" title={summary.text}>{summary.text}</span>
          {/if}
        </Secret>
      {:else if homeVeiled}
        <!-- The household's row: not even whether there is a gift, until «Vis». -->
        <Secret key={r.key} start label={t('gifts.planner.secret', { name: short })}>
          <span class="t quiet">{t('gifts.planner.noGift')}</span>
        </Secret>
      {:else}
        <!-- Red, so the rows still without a gift stand out (the owner's note, 12 Dec). -->
        <span class="t missing">{t('gifts.planner.noGift')}</span>
      {/if}
    </span>
    <span class="budget" class:veiled={homeVeiled} inert={homeVeiled} aria-hidden={homeVeiled}>
      <PlanBudget
        spent={r.spent}
        planned={r.planned}
        budget={kroner(r.budget)}
        {name}
        hideSpent={veil === 'hide'}
        onsave={(b: number | null) => onbudget(r, b)}
      />
    </span>
    <span class="status" class:veiled={homeVeiled} inert={homeVeiled} aria-hidden={homeVeiled}>
      <!-- No gift yet: nothing here; the row itself opens to add one. -->
      {#if r.status !== 'none'}
        <PlanSteps
          step={r.status}
          {name}
          several={steps.several}
          label={steps.label}
          onset={(s: Step) => setStep(s, false)}
          onadvance={(s: Step) => setStep(s, true)}
          onopen={openRow}
        />
      {/if}
    </span>
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <span class="menu" onclick={(e) => e.stopPropagation()}>
      <Menu label={t('gifts.planner.more', { name })} items={menu}>
        {#snippet trigger(props)}
          <IconButton
            icon={Ellipsis}
            label={t('gifts.planner.more', { name })}
            size="sm"
            {...props}
          />
        {/snippet}
      </Menu>
    </span>
  </div>
  {#if open && inline}
    <PlanDetail {r} {event} {family} {oncopy} {onmerge} />
  {/if}
</article>

<style>
  .veiled {
    filter: blur(5px);
    opacity: 0.85;
    user-select: none;
  }

  .row {
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    transition: border-color var(--fast);
  }

  .row.open {
    margin: var(--s2) 0;
    border-color: var(--border-strong);
  }

  .row.highlight {
    border-color: var(--primary);
    outline: 3px solid var(--primary-subtle);
  }

  @media (prefers-reduced-motion: no-preference) {
    .row {
      transition:
        border-color var(--fast),
        outline-color 0.6s;
    }
  }

  .line {
    display: grid;
    grid-template-columns: 16px 40px minmax(130px, 1fr) minmax(0, 1.5fr) 124px 180px 30px;
    gap: var(--s3);
    align-items: center;
    padding: var(--s2) var(--s2) var(--s2) var(--card-pad);
    cursor: pointer;
  }

  .line:hover {
    background: var(--surface-hover);
  }

  .line:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }

  .chev {
    display: grid;
    color: var(--text-3);
    transition: transform var(--fast);
  }

  .chev :global(.lucide) {
    width: 16px;
    height: 16px;
  }

  .open .chev {
    color: var(--text);
    transform: rotate(90deg);
  }

  .avatars {
    position: relative;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
  }

  .avatars.pair > :global(:first-child) {
    position: absolute;
    inset: var(--s1) auto auto var(--s1);
  }

  .avatars.pair > :global(:last-child) {
    position: absolute;
    inset: auto var(--s1) var(--s1) auto;
    outline: 2px solid var(--surface);
  }

  .who {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .name {
    display: flex;
    align-items: center;
    gap: var(--s1);
    font-weight: 600;
    line-height: 1.3;
  }

  /* Long names wrap to two lines, then end in «…» (the whole name is in the title). */
  .n {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .lock {
    display: inline-grid;
    color: var(--text-3);
  }

  .lock :global(.lucide) {
    width: 13px;
    height: 13px;
  }

  .sub {
    overflow: hidden;
    color: var(--text-3);
    font-size: var(--t-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .gift {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .t {
    min-width: 0;
    overflow: hidden;
    color: var(--text);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .t.quiet {
    color: var(--text-2);
    font-weight: 400;
  }

  .t.missing {
    color: var(--bad);
    font-weight: 400;
  }

  /* The one gift's name: a link to its panel, only the text (the rest of the line opens the row). */
  .open-gift {
    padding: 0;
    font: inherit;
    font-weight: 500;
    text-align: left;
  }

  .open-gift:hover {
    color: var(--primary);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .hidden-gifts {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    color: var(--text-3);
  }

  .hidden-gifts :global(.lucide) {
    flex-shrink: 0;
    width: 14px;
    height: 14px;
  }

  .budget,
  .status {
    min-width: 0;
  }

  .menu {
    display: flex;
    justify-content: center;
  }

  @media (width <= 1100px) {
    .line {
      grid-template-columns: 16px 40px minmax(110px, 1fr) minmax(0, 1fr) 110px auto 30px;
    }
  }

  @media (width <= 767px) {
    .line {
      /* The status gets the width it needs beside the budget, never on top of it. */
      grid-template-columns: 40px minmax(0, 1fr) auto 30px;
      grid-template-areas:
        'av who who menu'
        'av gift gift gift'
        'av budget status status';
      row-gap: var(--s1);
      padding: var(--s3);
    }

    .chev {
      display: none;
    }

    .avatars {
      grid-area: av;
      align-self: start;
    }

    .who {
      grid-area: who;
    }

    .gift {
      grid-area: gift;
    }

    .budget {
      grid-area: budget;
    }

    .status {
      grid-area: status;
      justify-self: end;
    }

    .menu {
      grid-area: menu;
    }
  }
</style>
