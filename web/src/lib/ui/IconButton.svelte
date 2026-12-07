<!--
  A button that is only an icon. `label` is required: it is the accessible name and the tooltip.
  `badge` shows a dot, or a number when it is one (unread notifications). `aria-pressed` tints it.
  Design: _design/a-oversikt app.css ".icon-btn".
-->
<script lang="ts">
  import type { Component } from 'svelte';
  import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

  type Props = Omit<HTMLButtonAttributes, 'children'> & {
    icon: Component;
    label: string;
    href?: string;
    variant?: 'ghost' | 'secondary' | 'primary';
    size?: 'sm' | 'md';
    badge?: boolean | number;
  };

  let {
    icon: Icon,
    label,
    href,
    variant = 'ghost',
    size = 'md',
    badge,
    type = 'button',
    ...rest
  }: Props = $props();

  // The same extra attributes (aria-*, data-*, onclick) also fit a link.
  const linkRest = $derived(rest as HTMLAnchorAttributes);
  const badgeText = $derived(typeof badge === 'number' && badge > 0 ? String(badge) : '');
  const showBadge = $derived(badge === true || (typeof badge === 'number' && badge > 0));
</script>

{#snippet content()}
  <Icon />
  {#if showBadge}
    <span class="badge" class:count={badgeText !== ''} aria-hidden="true">{badgeText}</span>
  {/if}
{/snippet}

{#if href}
  <a {href} class="icon-btn {variant} {size}" aria-label={label} title={label} {...linkRest}>
    {@render content()}
  </a>
{:else}
  <button {type} class="icon-btn {variant} {size}" aria-label={label} title={label} {...rest}>
    {@render content()}
  </button>
{/if}

<style>
  .icon-btn {
    position: relative;
    display: inline-grid;
    place-items: center;
    flex-shrink: 0;
    width: var(--control-h);
    height: var(--control-h);
    border-radius: var(--radius-md);
    color: var(--text-2);
    cursor: pointer;
    transition:
      background var(--fast),
      color var(--fast);
  }

  .icon-btn:hover {
    background: var(--surface-2);
    color: var(--text);
  }

  /* A tool that is on (aria-pressed), e.g. the composer's place */
  .icon-btn[aria-pressed='true'] {
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .icon-btn:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .sm {
    width: var(--control-h-sm);
    height: var(--control-h-sm);
  }

  .sm :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .secondary {
    border: var(--hairline) solid var(--border);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }

  .primary {
    background: var(--primary);
    color: var(--on-primary);
  }

  .primary:hover {
    background: var(--primary-hover);
    color: var(--on-primary);
  }

  /* Phones: the visible button stays small, the tap area is 44 px */
  @media (pointer: coarse) {
    .icon-btn::after {
      content: '';
      position: absolute;
      inset: 50% auto auto 50%;
      width: max(100%, var(--tap));
      height: max(100%, var(--tap));
      transform: translate(-50%, -50%);
    }
  }

  .badge {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 8px;
    height: 8px;
    border-radius: var(--radius-full);
    background: var(--accent);
    box-shadow: 0 0 0 2px var(--bg);
  }

  .badge.count {
    top: 2px;
    right: 1px;
    width: auto;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    color: var(--on-primary);
    font-size: var(--t-2xs);
    font-weight: 650;
    line-height: 17px;
    text-align: center;
  }
</style>
