<!--
  Status as a dot plus words, never colour alone (docs/conventions.md, Frontend). Tones: ok, warn, bad, idea, none.
  With `button` it is a button that looks the same, with a ⌄ (a Menu's trigger: a gift's
  step in the gift plan); the rest of the props go to the button.
  Design: _design/a-oversikt app.css ".status".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';

  let {
    tone = 'none',
    button = false,
    children,
    ...rest
  }: Omit<HTMLButtonAttributes, 'children'> & {
    tone?: 'ok' | 'warn' | 'bad' | 'idea' | 'none';
    /** A button (with ⌄) instead of a label. */
    button?: boolean;
    children: Snippet;
  } = $props();
</script>

{#if button}
  <button type="button" class="status {tone} btn" {...rest}>
    {@render children()}<ChevronDown />
  </button>
{:else}
  <span class="status {tone}">{@render children()}</span>
{/if}

<style>
  .status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 9px;
    border-radius: var(--radius-full);
    background: var(--surface-2);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-weight: 550;
    white-space: nowrap;
  }

  .status::before {
    content: '';
    flex-shrink: 0;
    width: 7px;
    height: 7px;
    border-radius: var(--radius-full);
    background: currentColor;
  }

  .btn {
    gap: 5px;
    padding-right: 6px;
    border: var(--hairline) solid color-mix(in sRGB, currentColor 30%, transparent);
    cursor: pointer;
    transition: border-color var(--fast);
  }

  .btn:hover {
    border-color: currentColor;
  }

  .btn :global(.lucide) {
    width: 13px;
    height: 13px;
    margin-left: -1px;
  }

  .ok {
    background: var(--ok-subtle);
    color: var(--ok);
  }

  .warn {
    background: var(--warn-subtle);
    color: var(--warn);
  }

  .bad {
    background: var(--bad-subtle);
    color: var(--bad);
  }

  .idea {
    background: var(--primary-subtle);
    color: var(--primary);
  }
</style>
