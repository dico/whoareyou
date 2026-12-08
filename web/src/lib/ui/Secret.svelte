<!--
  Something kept from reading over your shoulder (a gift for a child in the household): the
  content is blurred, hidden from screen readers, and a small «Vis» shows it. `key` is what
  «Vis» shows together (one recipient's gifts); secret.svelte.ts keeps it for this page visit
  only, and hides it again when the tab is hidden or the screen is left alone. `label` says
  what is hidden («Skjult gave til Ailo»). `hidden={false}` shows it as usual. `compact` is
  an eye without the word, for the grid's cells.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Eye from '@lucide/svelte/icons/eye';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { isShown, reveal } from './secret.svelte.ts';

  let {
    key,
    label,
    hidden = true,
    block = false,
    compact = false,
    children
  }: {
    key: string;
    label: string;
    hidden?: boolean;
    /** A block (a list) instead of a line of text. */
    block?: boolean;
    compact?: boolean;
    children: Snippet;
  } = $props();

  const veiled = $derived(hidden && !isShown(key));
</script>

{#if veiled}
  <span class="secret" class:block>
    <span class="veil" aria-hidden="true" inert>{@render children()}</span>
    <button
      type="button"
      class="show"
      class:compact
      aria-label={`${label}. ${t('ui.show')}`}
      title={label}
      onclick={(e) => {
        // Inside a link or a row that opens: show it, and do nothing else.
        e.preventDefault();
        e.stopPropagation();
        reveal(key);
      }}
      onkeydown={(e) => e.stopPropagation()}
    >
      <Eye />
      {#if !compact}<span>{t('ui.show')}</span>{/if}
    </button>
  </span>
{:else}
  {@render children()}
{/if}

<style>
  .secret {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
  }

  .block {
    display: block;
  }

  .veil {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
    overflow: hidden;
    filter: blur(6px);
    user-select: none;
  }

  .block .veil {
    display: block;
  }

  .show {
    position: absolute;
    top: 50%;
    left: 50%;
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    padding: 2px var(--s2);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-full);
    background: var(--surface);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-weight: 600;
    white-space: nowrap;
    box-shadow: var(--shadow-sm);
    transform: translate(-50%, -50%);
  }

  .show:hover {
    border-color: var(--border-strong);
    color: var(--text);
  }

  .show.compact {
    padding: 2px;
  }

  .show :global(.lucide) {
    width: 14px;
    height: 14px;
  }

  @media (prefers-reduced-motion: no-preference) {
    .show {
      transition:
        border-color var(--fast),
        color var(--fast);
    }
  }
</style>
