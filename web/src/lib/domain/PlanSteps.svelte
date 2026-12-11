<!--
  The recipient's gift in five steps (draft 03c): Idé → Bestilt → Kjøpt → Pakket → Gitt.
  A dot sets that step; the word moves one step on («Idé ›»: a click, and it is «Bestilt»).
  Without a gift it is «+ Legg til produkt», which opens the row with the cursor in its field.
  With more than one gift (`several`), each has its own status: the dots show the
  lowest, the word says how far they are («1 av 2 bestilt»), and a click opens the row,
  where each gift's step is changed by itself.
-->
<script lang="ts">
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Plus from '@lucide/svelte/icons/plus';
  import type { PlanStep } from '#contracts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { STEPS, nextStep, stepLabel, stepTone, type Step } from './gift-plan.ts';

  let {
    step,
    name,
    several = false,
    label = null,
    onset,
    onadvance,
    onopen
  }: {
    step: PlanStep;
    /** Whose gift, for the label. */
    name: string;
    /** More than one gift: a click opens the row instead of changing them all. */
    several?: boolean;
    /** The word, when the gifts are at different steps («1 av 2 bestilt»). */
    label?: string | null;
    /** A dot: this step for every gift. */
    onset: (step: Step) => void;
    /** The word: one step on. */
    onadvance: (step: Step) => void;
    /** No gift yet («Legg til produkt»), or several: open the row. */
    onopen: () => void;
  } = $props();

  const at = $derived((STEPS as readonly string[]).indexOf(step));
  const next = $derived(nextStep(step));
</script>

{#if step === 'none'}
  <span class="add">
    <Button
      size="sm"
      variant="ghost"
      icon={Plus}
      onclick={(e: MouseEvent) => {
        e.stopPropagation();
        onopen();
      }}
    >
      {t('gifts.planner.addProduct')}
    </Button>
  </span>
{:else}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <div
    class="steps {stepTone(step)}"
    class:several
    role="group"
    aria-label={t('gifts.planner.stepGroup', { name })}
    onclick={(e) => e.stopPropagation()}
  >
    {#each STEPS as s, i (s)}
      {#if i}<span class="line" class:on={i <= at}></span>{/if}
      <button
        type="button"
        class="dot"
        class:on={i <= at}
        title={several ? t('gifts.planner.stepsSeveral') : stepLabel(s)}
        aria-label={stepLabel(s)}
        aria-pressed={i === at}
        onclick={() => (several ? onopen() : onset(s))}
      ></button>
    {/each}
    <button
      type="button"
      class="word"
      title={several
        ? t('gifts.planner.stepsSeveral')
        : next
          ? t('gifts.planner.stepNext', { step: stepLabel(next) })
          : stepLabel(step)}
      disabled={!next && !several}
      onclick={() => (several ? onopen() : next && onadvance(next))}
    >
      {label ?? stepLabel(step)}{#if next || several}<ChevronRight />{/if}
    </button>
  </div>
{/if}

<style>
  .add {
    display: inline-flex;
  }

  .steps {
    --c: var(--primary);

    display: flex;
    align-items: center;
  }

  .steps.warn {
    --c: var(--warn);
  }

  .steps.ok {
    --c: var(--ok);
  }

  .dot {
    display: grid;
    place-items: center;
    width: 18px;
    height: 22px;
  }

  .dot::before {
    content: '';
    width: 10px;
    height: 10px;
    border: 2px solid var(--border-strong);
    border-radius: 50%;
    background: var(--surface);
    transition:
      transform var(--fast),
      background var(--fast),
      border-color var(--fast);
  }

  .dot.on::before {
    border-color: var(--c);
    background: var(--c);
  }

  .dot:hover::before {
    border-color: var(--c);
    transform: scale(1.3);
  }

  .line {
    width: 8px;
    height: 2px;
    margin: 0 calc(var(--s1) * -0.75);
    background: var(--border-strong);
  }

  .line.on {
    background: var(--c);
  }

  /* The word and a quiet › : it moves on. */
  .word {
    display: inline-flex;
    align-items: center;
    margin-left: var(--s1);
    padding: var(--s1) var(--s2);
    border-radius: var(--radius-sm);
    color: var(--c);
    font-size: var(--t-xs);
    font-weight: 650;
    white-space: nowrap;
  }

  .word :global(.lucide) {
    width: 13px;
    height: 13px;
    opacity: 0.55;
  }

  .word:hover :global(.lucide) {
    opacity: 1;
  }

  .word:disabled {
    cursor: default;
  }

  .word:hover:not(:disabled) {
    background: color-mix(in sRGB, var(--c) 14%, transparent);
  }

  /* A phone has no room for the dots beside «1 av 2 bestilt»: the words say it. */
  @media (width <= 767px) {
    .several .dot,
    .several .line {
      display: none;
    }
  }
</style>
