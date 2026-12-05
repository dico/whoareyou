<!--
  Title row of a Card: optional icon, title, a quiet count, and an action at the end (usually a link).
  Card renders this itself when it gets a title; use it directly for custom headers.
-->
<script lang="ts">
  import type { Component, Snippet } from 'svelte';

  let {
    title,
    icon: Icon,
    count,
    level = 2,
    action
  }: {
    title: string;
    icon?: Component;
    count?: number | string;
    /** Heading level, so the page outline stays right. */
    level?: 2 | 3;
    action?: Snippet;
  } = $props();
</script>

<header class="card-head">
  {#if Icon}<Icon />{/if}
  <svelte:element this={`h${level}`} class="title">{title}</svelte:element>
  {#if count !== undefined}<span class="count">{count}</span>{/if}
  {#if action}<div class="action">{@render action()}</div>{/if}
</header>

<style>
  .card-head {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: var(--control-h);
    padding: var(--s3) var(--card-pad) 0;
  }

  .card-head > :global(.lucide) {
    color: var(--text-3);
  }

  .title {
    font-size: var(--t-md);
    font-weight: 600;
  }

  .count {
    color: var(--text-3);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  .action {
    display: flex;
    align-items: center;
    gap: var(--s1);
    margin-left: auto;
  }
</style>
