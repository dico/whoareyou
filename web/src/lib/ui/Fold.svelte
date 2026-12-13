<!--
  A part of a panel that folds (the product's and the gift's panel: «Gaven», «Butikklenker»,
  «Historikk», «Ønsket av», «Lignende produkter»; the owner's note, 12 Dec): a header row with
  the title, a count «(4)» and a chevron that opens and closes it, and something at its right
  (`action`: + for a new shop, «Lagret»). The parts are stacked with a hairline between them,
  so the panel reads as a list of headers and the owner opens what matters. `key` remembers it
  open or closed on this device (localStorage 'way2-fold:<key>'); `open` is how it starts the
  first time. An action that puts something inside (the + for a new shop) calls `expand()`
  (bind:this), or what it opened would stay hidden in a closed part.
-->
<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';

  let {
    title,
    count,
    open = false,
    key,
    action,
    children
  }: {
    title: string;
    /** Shown after the title, «Historikk (4)». */
    count?: number;
    /** Open the first time (before it was opened or closed on this device). */
    open?: boolean;
    /** Remembers it open or closed. */
    key?: string;
    action?: Snippet;
    children: Snippet;
  } = $props();

  const storageKey = (k: string) => `way2-fold:${k}`;

  function read(k: string | undefined, fallback: boolean): boolean {
    if (!k || typeof localStorage === 'undefined') return fallback;
    try {
      const saved = localStorage.getItem(storageKey(k));
      return saved === null ? fallback : saved === '1';
    } catch {
      return fallback;
    }
  }

  let shown = $state(untrack(() => read(key, open)));
  const id = $props.id();

  function toggle() {
    shown = !shown;
    if (!key) return;
    try {
      localStorage.setItem(storageKey(key), shown ? '1' : '0');
    } catch {
      // Private mode or full: it holds for this visit.
    }
  }

  /** Opens it (and remembers that), for an action that adds something inside. */
  export function expand() {
    if (!shown) toggle();
  }
</script>

<section class="fold" aria-labelledby="{id}-title">
  <div class="head">
    <button
      type="button"
      class="toggle"
      aria-expanded={shown}
      aria-controls="{id}-body"
      onclick={toggle}
    >
      <span class="title" id="{id}-title">{count ? `${title} (${count})` : title}</span>
      <ChevronDown />
    </button>
    {#if action}{@render action()}{/if}
  </div>
  {#if shown}
    <div class="body" id="{id}-body">{@render children()}</div>
  {/if}
</section>

<style>
  .fold {
    display: grid;
    gap: var(--s3);
    padding-top: var(--s3);
    border-top: var(--hairline) solid var(--border);
  }

  .head {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: var(--control-h-sm);
  }

  /* The whole header row is the button: the title at the left, the chevron at the right. */
  .toggle {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    min-width: 0;
    min-height: var(--control-h-sm);
    color: var(--text-3);
    text-align: left;
  }

  .title {
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .toggle:hover {
    color: var(--text);
  }

  .toggle:focus-visible {
    border-radius: var(--radius-sm);
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .toggle :global(.lucide) {
    flex: none;
    width: var(--icon-sm);
    height: var(--icon-sm);
    transition: rotate var(--fast);
  }

  .toggle[aria-expanded='false'] :global(.lucide) {
    rotate: -90deg;
  }

  .body {
    display: grid;
    gap: var(--s3);
  }
</style>
