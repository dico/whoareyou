<!--
  Something kept from reading over your shoulder (a gift for a child in the household): the
  content is blurred, hidden from screen readers, and a small «Vis» shows it. `key` is what
  «Vis» shows together (one recipient's gifts); secret.svelte.ts keeps it for this page visit
  only, and hides it again when the tab is hidden or the screen is left alone. `label` says
  what is hidden («Skjult gave til Ailo»). `hidden={false}` shows it as usual. `compact` is
  an eye without the word, for the grid's cells. «Vis» stands in the middle. `fill`: the
  secret fills its cell, so «Vis» is in the same place on every row (the gift plan).
  `veilOnly`: the blur without a «Vis», when one with the same `key` is right above it (an
  open row in the gift plan), so one secret has one button.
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
    fill = false,
    veilOnly = false,
    children
  }: {
    key: string;
    label: string;
    hidden?: boolean;
    /** A block (a list) instead of a line of text. */
    block?: boolean;
    compact?: boolean;
    fill?: boolean;
    veilOnly?: boolean;
    children: Snippet;
  } = $props();

  const veiled = $derived(hidden && !isShown(key));
</script>

{#if veiled}
  <span class="secret" class:block class:fill>
    <span class="veil" aria-hidden="true" inert>{@render children()}</span>
    {#if !veilOnly}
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
    {/if}
  </span>
{:else}
  {@render children()}
{/if}

<style>
  /* The veil and «Vis» share one cell: the secret is never narrower than its button, so a
     short title does not leave the pill hanging over a sliver of blur. */
  .secret {
    display: inline-grid;
    grid-template-columns: minmax(0, auto);
    place-items: center;
    min-width: 0;
    max-width: 100%;
  }

  .secret > * {
    grid-area: 1 / 1;
  }

  .fill {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    flex: 1;
    width: 100%;
  }

  .block {
    display: grid;
    justify-items: stretch;
  }

  .veil {
    display: inline-flex;
    align-items: center;
    justify-self: stretch;
    gap: var(--s2);
    min-width: 0;
    min-height: 24px;
    overflow: hidden;
    filter: blur(5px);
    opacity: 0.85;
    user-select: none;
  }

  .block .veil {
    display: block;
  }

  .show {
    z-index: 1;
    justify-self: center;
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    min-height: 24px;
    padding: 2px var(--s3) 2px var(--s2);
    border: var(--hairline) solid var(--border-strong);
    border-radius: var(--radius-full);
    background: var(--surface);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-weight: 600;
    white-space: nowrap;
    box-shadow: var(--shadow-sm);
  }

  .show:hover {
    border-color: var(--border-strong);
    color: var(--text);
  }

  .show.compact {
    min-height: 0;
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
