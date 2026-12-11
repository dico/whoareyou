<!--
  One card in a tree: face, name and a line under it («Besteforelder · 75»). States: the
  person in the middle (`center`, accent), selected (primary, with + above and below when
  `above`/`below` are given), dead (greyed) and a dashed placeholder (`ghost`) that adds
  someone. TreeCanvas places it; the page decides what it says.
  Design: _design/a-oversikt/05-slektstre.html ".node".
-->
<script lang="ts">
  import Plus from '@lucide/svelte/icons/plus';
  import Avatar from './Avatar.svelte';

  type Add = { label: string; onclick: () => void };

  let {
    name,
    sub,
    src,
    flag,
    center = false,
    selected = false,
    dead = false,
    ghost = false,
    onclick,
    ondblclick,
    onhover,
    above,
    below
  }: {
    /** The person's name, or what a placeholder adds («Auds foreldre»). */
    name: string;
    sub?: string;
    src?: string | null;
    /** A small label on the corner: «Du», «Midten». */
    flag?: string;
    center?: boolean;
    selected?: boolean;
    dead?: boolean;
    ghost?: boolean;
    onclick?: () => void;
    ondblclick?: () => void;
    /** Pointed at or focused (true), and left again (false). */
    onhover?: (on: boolean) => void;
    above?: Add;
    below?: Add;
  } = $props();
</script>

<div
  class="wrap"
  role="presentation"
  onpointerenter={() => onhover?.(true)}
  onpointerleave={() => onhover?.(false)}
  onfocusin={() => onhover?.(true)}
  onfocusout={() => onhover?.(false)}
>
  {#if ghost}
    <button type="button" class="node ghost" {onclick}><Plus />{name}</button>
  {:else}
    <button
      type="button"
      class="node"
      class:center
      class:sel={selected}
      class:dead
      aria-pressed={selected}
      {onclick}
      {ondblclick}
    >
      {#if flag}<span class="flag">{flag}</span>{/if}
      <Avatar {name} {src} />
      <b>{name}</b>
      {#if sub}<small>{sub}</small>{/if}
    </button>
    {#if selected && above}
      <button
        type="button"
        class="handle up"
        aria-label={above.label}
        title={above.label}
        onclick={above.onclick}
      >
        <Plus />
      </button>
    {/if}
    {#if selected && below}
      <button
        type="button"
        class="handle down"
        aria-label={below.label}
        title={below.label}
        onclick={below.onclick}
      >
        <Plus />
      </button>
    {/if}
  {/if}
</div>

<style>
  .wrap {
    position: relative;
    width: 100%;
    height: 100%;
  }

  .node {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    width: 100%;
    height: 100%;
    padding: var(--s2) 6px;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
    text-align: center;
    cursor: pointer;
  }

  .node:hover {
    border-color: var(--border-strong);
  }

  .node :global(.avatar) {
    margin-bottom: var(--s1);
  }

  .node b,
  .node small {
    max-width: 100%;
    overflow: hidden;
    line-height: 1.25;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .node b {
    font-size: 12.5px;
    font-weight: 600;
  }

  .node small {
    color: var(--text-3);
    font-size: 11px;
  }

  .node.center {
    border-color: var(--accent);
    box-shadow:
      0 0 0 3px var(--accent-subtle),
      var(--shadow-sm);
  }

  .node.sel {
    border-color: var(--primary);
    box-shadow:
      0 0 0 3px var(--primary-subtle),
      var(--shadow-md);
  }

  .node.dead {
    background: var(--surface-2);
    box-shadow: none;
  }

  .node.dead b {
    color: var(--text-2);
  }

  .node.dead :global(.avatar) {
    opacity: 0.65;
    filter: grayscale(1);
  }

  .node.ghost {
    gap: 6px;
    border: 1.5px dashed var(--border-strong);
    background: transparent;
    box-shadow: none;
    color: var(--text-2);
    font-size: 12px;
    font-weight: 550;
  }

  .node.ghost:hover {
    border-color: var(--primary);
    color: var(--primary);
  }

  .node.ghost :global(svg) {
    width: 18px;
    height: 18px;
  }

  .flag {
    position: absolute;
    top: -9px;
    right: 6px;
    padding: 1px 7px;
    border-radius: var(--radius-full);
    background: var(--primary);
    color: var(--on-primary);
    font-size: 10px;
    font-weight: 650;
  }

  .center .flag {
    background: var(--accent);
  }

  .handle {
    position: absolute;
    left: calc(50% - 10px);
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: var(--radius-full);
    background: var(--primary);
    color: var(--on-primary);
    box-shadow: 0 0 0 3px var(--bg);
  }

  .handle::after {
    position: absolute;
    inset: -10px;
    content: '';
  }

  .handle :global(svg) {
    width: 12px;
    height: 12px;
    stroke-width: 2.6;
  }

  .handle.up {
    top: -12px;
  }

  .handle.down {
    bottom: -12px;
  }
</style>
