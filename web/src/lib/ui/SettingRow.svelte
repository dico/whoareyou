<!--
  One setting in a Card: what it is (and a line about it) on the left, the control on the
  right. Stacks with the control under the text when the card is narrow (a phone, a narrow
  column), like the label/value rows in the tree panel. `children` adds more under the text.
-->
<script lang="ts">
  import type { Component, Snippet } from 'svelte';

  let {
    label,
    hint,
    icon: Icon,
    control,
    children
  }: {
    label: string;
    hint?: string;
    /** A small tile before the text (notification types). */
    icon?: Component;
    control?: Snippet;
    children?: Snippet;
  } = $props();
</script>

<div class="wrap">
  <div class="setting">
    {#if Icon}<span class="tile"><Icon /></span>{/if}
    <div class="text">
      <div class="label">{label}</div>
      {#if hint}<div class="hint">{hint}</div>{/if}
      {#if children}<div class="more">{@render children()}</div>{/if}
    </div>
    {#if control}<div class="control">{@render control()}</div>{/if}
  </div>
</div>

<style>
  .wrap {
    container-type: inline-size;
  }

  .wrap + :global(.wrap) {
    border-top: var(--hairline) solid var(--border);
  }

  .setting {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--s2) var(--s3);
    padding: var(--s3) var(--card-pad);
  }

  .setting:not(:has(.tile)) {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .tile {
    display: grid;
    place-items: center;
    width: var(--control-h);
    height: var(--control-h);
    border-radius: var(--radius-md);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .label {
    color: var(--text);
    font-weight: 550;
  }

  .hint {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .more {
    margin-top: var(--s2);
  }

  .control {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--s2);
  }

  @container (width < 34rem) {
    .setting,
    .setting:not(:has(.tile)) {
      grid-template-columns: minmax(0, 1fr);
    }

    .setting:has(.tile) {
      grid-template-columns: auto minmax(0, 1fr);
    }

    .control {
      grid-column: 1 / -1;
      justify-content: flex-start;
    }
  }
</style>
