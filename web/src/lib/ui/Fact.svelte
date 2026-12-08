<!--
  One fact about someone or something in a card: a quiet icon, a small label above («BOR»,
  «SKOLE») and the value under it, which can hold links, chips or a small map. `end` sits at
  the right of the label line (a button to add or show more). Several are stacked in a card.
  Design: _design/a-oversikt/02-person.html ".facts".
-->
<script lang="ts">
  import type { Component, Snippet } from 'svelte';

  let {
    icon: Icon,
    label,
    end,
    children
  }: {
    icon: Component;
    label: string;
    /** At the right of the label line. */
    end?: Snippet;
    children: Snippet;
  } = $props();
</script>

<div class="fact">
  <Icon />
  <div class="body">
    <div class="head">
      <span class="k">{label}</span>
      {#if end}<span class="end">{@render end()}</span>{/if}
    </div>
    <div class="v">{@render children()}</div>
  </div>
</div>

<style>
  .fact {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr);
    gap: var(--s3);
  }

  .fact > :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    margin-top: 2px;
    color: var(--text-3);
  }

  .body {
    min-width: 0;
  }

  .head {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: 18px;
  }

  .k {
    flex: 1;
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 550;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .end {
    display: flex;
    gap: var(--s1);
    margin: -6px -6px -6px 0;
  }

  .v {
    margin-top: 1px;
    overflow-wrap: anywhere;
  }

  .v :global(a:not([class])) {
    color: var(--primary);
    font-weight: 500;
  }
</style>
