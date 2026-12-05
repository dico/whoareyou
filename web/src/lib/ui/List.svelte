<!--
  A list of Rows with hairlines between them. Put it in a Card, or use `inset` for a list
  that stands on its own with a border.
  Design: _design/a-oversikt app.css ".rows".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    label,
    inset = false,
    children
  }: {
    /** Accessible name when the list has no visible heading. */
    label?: string;
    inset?: boolean;
    children: Snippet;
  } = $props();
</script>

<ul class="list" class:inset aria-label={label}>
  {@render children()}
</ul>

<style>
  .list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .list > :global(li + li) {
    border-top: var(--hairline) solid var(--border);
  }

  .inset {
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }
</style>
