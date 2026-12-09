<!--
  Brukt av budsjett for one recipient (draft 03c): «449 av 500» over a bar. The bar is the
  budget; filled is ordered or bought («Brukt»), striped is picked but not ordered yet. Over
  the budget the number and the bar turn amber: visible, not an alarm. Click «av 500» to
  change the budget right there (Enter saves, Escape leaves it). «+ budsjett» is a small
  dashed pill, so it reads as something to click.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { formatNumber } from './gift-plan.ts';

  let {
    spent,
    planned,
    budget,
    name,
    hideSpent = false,
    onsave
  }: {
    spent: number;
    planned: number;
    budget: number | null;
    /** Whose budget, for the label. */
    name: string;
    /**
     * The gifts are hidden («Skjul gavene», secret.svelte.ts): what they cost is not shown (one
     * gift's sum is its price), only the budget.
     */
    hideSpent?: boolean;
    /** Saves a new budget (null: none). Left out: not editable. */
    onsave?: (budget: number | null) => Promise<unknown> | void;
  } = $props();

  let editing = $state(false);
  let draft = $state('');
  let input = $state<HTMLInputElement>();

  const max = $derived(Math.max(budget ?? 0, spent + planned, 1));
  const over = $derived(!hideSpent && budget !== null && spent > budget);
  const tip = $derived(
    hideSpent
      ? ''
      : over && budget !== null
        ? t('gifts.planner.overBy', { amount: formatNumber(spent - budget) })
        : planned
          ? t('gifts.planner.notOrdered', { amount: formatNumber(planned) })
          : ''
  );

  async function start(event: Event) {
    event.stopPropagation();
    draft = budget === null ? '' : String(budget);
    editing = true;
    await tick();
    input?.select();
  }

  async function finish(save: boolean) {
    if (!editing) return;
    editing = false;
    if (!save || !onsave) return;
    const n = Number(draft.replace(/\s/g, '').replace(',', '.'));
    const next = draft.trim() && Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    if (next !== budget) await onsave(next);
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="budget" class:over title={tip} onclick={(e) => e.stopPropagation()}>
  {#if editing}
    <input
      bind:this={input}
      bind:value={draft}
      class="edit"
      inputmode="numeric"
      aria-label={t('gifts.planner.editBudget', { name })}
      onkeydown={(e) => {
        if (e.key === 'Enter') void finish(true);
        if (e.key === 'Escape') void finish(false);
      }}
      onblur={() => void finish(true)}
    />
  {:else if budget === null && (hideSpent || (!spent && !planned))}
    {#if onsave}
      <button type="button" class="set" onclick={start}>{t('gifts.planner.setBudget')}</button>
    {/if}
  {:else}
    <div class="nums">
      <span class="spent" class:faint={hideSpent}>
        {hideSpent
          ? '–'
          : spent
            ? formatNumber(spent)
            : planned
              ? t('gifts.planner.about', { amount: formatNumber(planned) })
              : '0'}
      </span>
      {#if budget === null}
        {#if onsave}
          <button type="button" class="set" onclick={start}>{t('gifts.planner.setBudget')}</button>
        {/if}
      {:else if onsave}
        <button
          type="button"
          class="of"
          title={t('gifts.planner.editBudget', { name })}
          onclick={start}
        >
          {t('gifts.planner.budgetOf', { budget: formatNumber(budget) })}
        </button>
      {:else}
        <span class="of">{t('gifts.planner.budgetOf', { budget: formatNumber(budget) })}</span>
      {/if}
    </div>
  {/if}
  {#if !editing && budget !== null && hideSpent}
    <span class="bar" aria-hidden="true"></span>
  {:else if !editing && budget !== null}
    <span class="bar" class:over aria-hidden="true">
      <span class="fill" style:width="{(spent / max) * 100}%"></span>
      <span class="planned" style:width="{(planned / max) * 100}%"></span>
    </span>
  {/if}
</div>

<style>
  .budget {
    min-width: 0;
  }

  .nums {
    display: flex;
    justify-content: space-between;
    gap: var(--s2);
    align-items: center;
    margin-bottom: var(--s1);
    font-size: var(--t-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* Without a budget there is no bar under it, so the sum stays on the row's middle. */
  .nums:last-child {
    margin-bottom: 0;
  }

  .spent {
    color: var(--text);
    font-weight: 650;
  }

  .over .spent {
    color: var(--warn);
  }

  .spent.faint {
    color: var(--text-3);
    font-weight: 400;
  }

  .of {
    color: var(--text-3);
  }

  .set {
    padding: var(--hairline) var(--s2);
    border: var(--hairline) dashed var(--border-strong);
    border-radius: var(--radius-full);
    color: var(--text-2);
    font-size: var(--t-xs);
  }

  button.of {
    padding: 0 var(--s1);
    border-radius: var(--radius-sm);
    text-decoration: underline dotted var(--border-strong);
    text-underline-offset: 3px;
  }

  button.of:hover,
  .set:hover {
    background: var(--surface-2);
    color: var(--text);
  }

  .set:hover {
    border-color: var(--primary);
  }

  .bar {
    position: relative;
    display: flex;
    height: 6px;
    overflow: hidden;
    border-radius: var(--radius-full);
    background: var(--surface-2);
  }

  .fill {
    background: var(--primary);
  }

  .bar.over .fill {
    background: var(--warn);
  }

  .planned {
    background: repeating-linear-gradient(
      135deg,
      color-mix(in sRGB, var(--primary) 55%, transparent) 0 3px,
      transparent 3px 6px
    );
  }

  .edit {
    width: 100%;
    height: 28px;
    padding: 0 var(--s2);
    border: var(--hairline) solid var(--primary);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }
</style>
