<!--
  Fields side by side in a form: first and last name, day, month and year. They share the row
  by `columns` (weights, like fr) and shrink with it. When the row is narrower than
  `stackBelow` they stack, all at once, one under the other: stack when space is tight, never
  squeeze or overflow. With `legend` the row is a fieldset, for fields that make one value.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    columns = [],
    stackBelow = '22rem',
    legend,
    children
  }: {
    /** How the row is shared, one weight per field (like fr); equal when left out. */
    columns?: number[];
    /** The row stacks when it is narrower than this. */
    stackBelow?: string;
    legend?: string;
    children: Snippet;
  } = $props();

  const vars = $derived(
    [`--stack: ${stackBelow}`, ...columns.map((c, i) => `--g${i + 1}: ${c}`)].join('; ')
  );
</script>

{#if legend}
  <fieldset>
    <legend>{legend}</legend>
    <div class="row" style={vars}>{@render children()}</div>
  </fieldset>
{:else}
  <div class="row" style={vars}>{@render children()}</div>
{/if}

<style>
  fieldset {
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: var(--s2);
    padding: 0;
    color: var(--text);
    font-size: var(--t-sm);
    font-weight: 600;
  }

  /* Each field's basis is far below zero while the row is wider than --stack (so they share
     it by their weights) and far above the row's width when it is narrower (so each takes a
     line of its own). flex-start: a field with a hint or an error doesn't stretch the others. */
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--s4) var(--s3);
  }

  .row > :global(*) {
    flex-grow: 1;
    flex-basis: calc((var(--stack) - 100%) * 999);
    min-width: 0;
  }

  .row > :global(:nth-child(1)) {
    flex-grow: var(--g1, 1);
  }

  .row > :global(:nth-child(2)) {
    flex-grow: var(--g2, 1);
  }

  .row > :global(:nth-child(3)) {
    flex-grow: var(--g3, 1);
  }

  .row > :global(:nth-child(4)) {
    flex-grow: var(--g4, 1);
  }
</style>
