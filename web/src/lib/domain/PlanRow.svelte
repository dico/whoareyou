<!--
  One recipient on the gift plan (draft 03c, C): who, the picked gift (or the ideas), the
  budget bar (the budget is changed right here) and the status in five steps. A click opens
  the row in place (PlanDetail); on a phone the page shows it in a sheet instead. Rare
  actions are in ⋯: a name for the recipient, and taking them off the list.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Lightbulb from '@lucide/svelte/icons/lightbulb';
  import Lock from '@lucide/svelte/icons/lock';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { GiftCard, GiftFamilyPerson, PlanRecipient } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { saveGift, setGiftStatus } from '#lib/api/queries/gifts.ts';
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
  import {
    STEPS,
    giftSummary,
    giftTitle,
    kroner,
    recipientName,
    shortName,
    stepSummary,
    type Step
  } from './gift-plan.ts';
  import { contextText } from './people.ts';

  let {
    r,
    event,
    shared,
    family = [],
    open,
    inline,
    highlight = false,
    ontoggle,
    onbudget,
    onrename,
    onremove,
    onedit,
    oncopy,
    onmerge
  }: {
    r: PlanRecipient;
    event: string;
    shared: readonly GiftCard[];
    /** The household: who a new idea is from (PlanDetail). */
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
    /** An idea's «Endre gaven», «Dupliser» and «Slå sammen …» (PlanDetail). */
    onedit?: (gift: GiftCard) => void;
    oncopy?: (gift: GiftCard) => void;
    onmerge?: (gift: GiftCard) => void;
  } = $props();

  const status = createMutation(() => setGiftStatus);
  const save = createMutation(() => saveGift);

  const name = $derived(recipientName(r));
  const short = $derived(shortName(r));
  /**
   * The eye by ⋯ (secret.svelte.ts): blurred until «Vis» (at «Vis» only for the household,
   * the lock), or not there at all at «Skjul».
   */
  const veil = $derived(giftVeil(r.key, Boolean(r.hidden_from)));

  /** «+ Gave/idé»: open the row and go to its field for a new idea. */
  function addGift(e: MouseEvent) {
    e.stopPropagation();
    if (!open) ontoggle();
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document.getElementById(`new-idea-${r.key}`)?.querySelector('input')?.focus()
      )
    );
  }
  const sub = $derived(contextText(r.context));
  const summary = $derived(giftSummary(r));
  const steps = $derived(stepSummary(r));
  /**
   * The household's own row while its gifts are blurred: what it costs and how far it has come
   * are blurred with them (the owner's note, 9 Dec), until «Vis» on the gift.
   */
  const homeVeiled = $derived(
    Boolean(r.hidden_from) && veil === 'blur' && Boolean(summary.first || summary.ideas.length)
  );
  const avatars = $derived(r.members.slice(0, 2));
  const idx = (s: string) => (STEPS as readonly string[]).indexOf(s);

  /** A dot: every picked gift at this step. The word: those behind it move up to it. */
  function setStep(step: Step, onlyBehind: boolean) {
    for (const g of r.gifts.filter((x) => x.chosen)) {
      if (g.status === step || (onlyBehind && idx(g.status) >= idx(step))) continue;
      if (step === 'idea')
        save.mutate({ uuid: g.uuid, values: { status: 'idea', is_chosen: true } });
      else status.mutate({ uuid: g.uuid, status: step });
    }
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
          label={t('gifts.planner.secret', { name: short })}
        >
          <Thumb size="xs" src={mediaUrl(summary.first.image)} />
          <span class="t">{giftTitle(summary.first)}</span>
        </Secret>
        {#if summary.more}<span class="tag">+{summary.more}</span>{/if}
        {#if summary.ideas.length}
          <span class="more">{t('gifts.planner.moreIdeas', { count: summary.ideas.length })}</span>
        {/if}
      {:else if summary.ideas.length}
        <span class="idea-icon"><Lightbulb /></span>
        <Secret
          key={r.key}
          hidden={veil === 'blur'}
          label={t('gifts.planner.secret', { name: short })}
        >
          <span class="t quiet">
            {t(summary.ideas.length === 1 ? 'gifts.planner.ideaOne' : 'gifts.planner.ideaCount', {
              count: summary.ideas.length,
              titles: summary.ideas.map(giftTitle).join(', ')
            })}
          </span>
        </Secret>
      {:else}
        <span class="t quiet">{t('gifts.planner.noIdea')}</span>
      {/if}
      <button
        type="button"
        class="add-gift"
        title={t('gifts.planner.addGiftFor', { name: short })}
        aria-label={t('gifts.planner.addGiftFor', { name: short })}
        onclick={addGift}
      >
        <Plus /><span>{t('gifts.planner.addGift')}</span>
      </button>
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
      <PlanSteps
        step={r.status}
        {name}
        several={steps.several}
        label={steps.label}
        onset={(s: Step) => setStep(s, false)}
        onadvance={(s: Step) => setStep(s, true)}
        onpick={() => {
          if (!open) ontoggle();
        }}
      />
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
    <PlanDetail {r} {event} {shared} {family} {onedit} {oncopy} {onmerge} />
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

  .add-gift {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--s1);
    margin-left: auto;
    padding: var(--s1) var(--s2);
    border-radius: var(--radius-sm);
    color: var(--primary);
    font-size: var(--t-xs);
    font-weight: 600;
    white-space: nowrap;
  }

  .add-gift:hover {
    background: var(--primary-subtle);
  }

  .add-gift :global(.lucide) {
    width: 14px;
    height: 14px;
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

  .tag {
    flex-shrink: 0;
    padding: 0 var(--s1);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-size: var(--t-xs);
    font-weight: 600;
  }

  .more {
    flex-shrink: 0;
    color: var(--primary);
    font-size: var(--t-xs);
    font-weight: 600;
    white-space: nowrap;
  }

  .idea-icon {
    display: grid;
    color: var(--primary);
  }

  .idea-icon :global(.lucide) {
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
    .add-gift span {
      display: none;
    }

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
