<!--
  A few on/off choices side by side, each its own toggle: how a notification reaches you
  (in the app, push, e-mail). Looks like Segmented, but any number can be on at once.
-->
<script lang="ts" generics="V extends string">
  import type { Component } from 'svelte';

  let {
    options,
    label,
    onchange
  }: {
    options: { value: V; label: string; icon?: Component; on: boolean }[];
    /** What the group is about, for screen readers. */
    label: string;
    onchange: (value: V, on: boolean) => void;
  } = $props();
</script>

<div class="group" role="group" aria-label={label}>
  {#each options as option (option.value)}
    <button
      type="button"
      aria-pressed={option.on}
      onclick={() => onchange(option.value, !option.on)}
    >
      {#if option.icon}<option.icon />{/if}
      {option.label}
    </button>
  {/each}
</div>

<style>
  .group {
    display: inline-flex;
    flex-wrap: wrap;
    width: max-content;
    max-width: 100%;
    gap: 2px;
    padding: 3px;
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  button {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    min-height: 26px;
    padding: 0 var(--s2);
    border-radius: calc(var(--radius-md) - 3px);
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 550;
    white-space: nowrap;
  }

  button :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  button:hover {
    color: var(--text);
  }

  [aria-pressed='true'] {
    background: var(--surface);
    color: var(--primary);
    box-shadow: var(--shadow-sm);
  }
</style>
