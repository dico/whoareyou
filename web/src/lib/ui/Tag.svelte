<!--
  Small label: a group, a label, "Familie", "Følger". Not interactive; use Chip for that.
  Design: _design/a-oversikt app.css ".tag".
-->
<script lang="ts">
  import type { Component, Snippet } from 'svelte';

  let {
    tone = 'neutral',
    icon: Icon,
    children
  }: {
    tone?: 'neutral' | 'primary' | 'accent';
    icon?: Component;
    children: Snippet;
  } = $props();
</script>

<span class="tag {tone}">
  {#if Icon}<Icon />{/if}
  {@render children()}
</span>

<style>
  .tag {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    padding: 2px var(--s2);
    border-radius: var(--radius-full);
    background: var(--surface-2);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-weight: 550;
    white-space: nowrap;
  }

  .tag :global(.lucide) {
    width: 13px;
    height: 13px;
  }

  .primary {
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .accent {
    background: var(--accent-subtle);
    color: var(--accent);
  }
</style>
