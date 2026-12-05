<!--
  Nothing here yet: an icon, a short title, one sentence on what to do, and the action.
  Replaces the many empty texts in v1. `compact` for use inside a Card.
-->
<script lang="ts">
  import type { Component, Snippet } from 'svelte';

  let {
    icon: Icon,
    title,
    text,
    compact = false,
    level,
    action
  }: {
    icon?: Component;
    title: string;
    text?: string;
    compact?: boolean;
    /** Make the title a heading when the empty state is the page's main content. */
    level?: 1 | 2 | 3;
    action?: Snippet;
  } = $props();
</script>

<div class="empty" class:compact>
  {#if Icon}<span class="icon"><Icon /></span>{/if}
  {#if level}
    <svelte:element this={`h${level}`} class="title">{title}</svelte:element>
  {:else}
    <p class="title">{title}</p>
  {/if}
  {#if text}<p class="text">{text}</p>{/if}
  {#if action}<div class="action">{@render action()}</div>{/if}
</div>

<style>
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--s2);
    padding: var(--s10) var(--s6);
    text-align: center;
  }

  .compact {
    padding: var(--s6) var(--s4);
  }

  .icon {
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    margin-bottom: var(--s1);
    border-radius: var(--radius-full);
    background: var(--surface-2);
    color: var(--text-3);
  }

  .icon :global(.lucide) {
    width: var(--icon-lg);
    height: var(--icon-lg);
  }

  .title {
    font-size: var(--t-md);
    font-weight: 600;
  }

  .text {
    max-width: 36ch;
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .action {
    margin-top: var(--s2);
  }
</style>
