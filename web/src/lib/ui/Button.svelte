<!--
  Every button and button-looking link. Variants: primary, tinted, secondary (default), ghost, danger.
  `pressed` makes it a toggle (Følg / Følger). `href` renders a link with the same look.
  Design: _design/a-oversikt app.css ".btn".
-->
<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

  type Props = Omit<HTMLButtonAttributes, 'children'> & {
    variant?: 'primary' | 'tinted' | 'secondary' | 'ghost' | 'danger';
    size?: 'sm' | 'md';
    icon?: Component;
    /** Icon after the text (e.g. a chevron). */
    iconEnd?: Component;
    href?: string;
    pressed?: boolean;
    /** Busy: disabled, with a spinner in place of the icon. */
    loading?: boolean;
    /** Fills the width of its container. */
    full?: boolean;
    /** A count after the label, e.g. active filters. Hidden when 0. */
    badge?: number;
    children?: Snippet;
  };

  let {
    variant = 'secondary',
    size = 'md',
    icon: Icon,
    iconEnd: IconEnd,
    href,
    pressed,
    loading = false,
    full = false,
    badge,
    type = 'button',
    disabled,
    children,
    ...rest
  }: Props = $props();

  // The same extra attributes (aria-*, data-*, onclick) also fit a link.
  const linkRest = $derived(rest as HTMLAnchorAttributes);

  /**
   * A ghost button with only text would read as plain text (WCAG: what can be clicked must
   * show it, docs/v2-design.md §5), so it keeps a thin border: «quiet». With an icon it is
   * a real ghost.
   */
  const look = $derived(variant === 'ghost' && !Icon && !IconEnd ? 'ghost quiet' : variant);
</script>

{#snippet content()}
  {#if loading}
    <span class="spinner" aria-hidden="true"></span>
  {:else if Icon}
    <Icon />
  {/if}
  {#if children}<span class="label">{@render children()}</span>{/if}
  {#if badge}<span class="badge">{badge}</span>{/if}
  {#if IconEnd}<IconEnd />{/if}
{/snippet}

{#if href && !disabled}
  <a {href} class="btn {look} {size}" class:full {...linkRest}>
    {@render content()}
  </a>
{:else}
  <button
    {type}
    class="btn {look} {size}"
    class:full
    aria-pressed={pressed}
    aria-busy={loading || undefined}
    disabled={disabled || loading}
    {...rest}
  >
    {@render content()}
  </button>
{/if}

<style>
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--s2);
    min-height: var(--control-h);
    padding: 0 var(--s4);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-sm);
    font-size: var(--t-sm);
    font-weight: 550;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background var(--fast),
      border-color var(--fast),
      color var(--fast),
      transform var(--fast);
  }

  .btn:hover {
    background: var(--surface-hover);
    border-color: var(--border-strong);
  }

  .btn:active {
    transform: translateY(1px);
  }

  .btn:disabled {
    opacity: 0.55;
    cursor: default;
    transform: none;
  }

  .badge {
    display: inline-grid;
    place-items: center;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: var(--radius-full);
    background: var(--primary);
    color: var(--on-primary);
    font-size: 11px;
    font-weight: 650;
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sm {
    min-height: var(--control-h-sm);
    padding: 0 var(--s3);
    font-size: var(--t-xs);
  }

  .sm :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .full {
    display: flex;
    width: 100%;
  }

  .primary {
    background: var(--primary);
    border-color: var(--primary);
    color: var(--on-primary);
  }

  .primary:hover {
    background: var(--primary-hover);
    border-color: var(--primary-hover);
  }

  .tinted,
  .btn[aria-pressed='true'] {
    background: var(--primary-subtle);
    border-color: transparent;
    color: var(--primary);
    box-shadow: none;
  }

  .tinted:hover {
    background: var(--primary-subtle);
    border-color: var(--primary);
  }

  /* Pressed toggle: a star or heart icon fills in */
  .btn[aria-pressed='true'] :global(.lucide-star),
  .btn[aria-pressed='true'] :global(.lucide-heart) {
    fill: currentColor;
  }

  .ghost {
    background: transparent;
    border-color: transparent;
    color: var(--text-2);
    box-shadow: none;
  }

  .ghost:hover {
    background: var(--surface-2);
    border-color: transparent;
    color: var(--text);
  }

  .ghost.quiet {
    border-color: var(--border);
    color: var(--text);
  }

  .ghost.quiet:hover {
    border-color: var(--border-strong);
  }

  .danger {
    background: var(--bad);
    border-color: var(--bad);
    color: var(--on-bad);
  }

  .danger:hover {
    background: var(--bad-hover);
    border-color: var(--bad-hover);
  }

  .spinner {
    width: var(--icon-sm);
    height: var(--icon-sm);
    border: 2px solid currentColor;
    border-right-color: transparent;
    border-radius: var(--radius-full);
    animation: spin 0.7s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(1turn);
    }
  }
</style>
