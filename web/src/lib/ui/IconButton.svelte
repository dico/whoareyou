<!--
  A button that is only an icon. `label` is required: it is the accessible name and the tooltip.
  `badge` shows a dot, or a number when it is one (unread notifications). `aria-pressed` tints it.
  Design: _design/a-oversikt app.css ".icon-btn".
-->
<script lang="ts">
  import type { Component } from 'svelte';
  import Badge from './Badge.svelte';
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
  const badgeCount = $derived(typeof badge === 'number' ? badge : 0);
  const showBadge = $derived(badge === true || (typeof badge === 'number' && badge > 0));
</script>

{#snippet content()}
  <Icon />
  {#if showBadge}
    <span class="badge" class:count={badgeCount > 0} aria-hidden="true">
      {#if badgeCount > 0}<Badge count={badgeCount} />{/if}
    </span>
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

  /* A dot, or the number as a filled Badge on the corner */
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
    top: 0;
    right: -2px;
    width: auto;
    height: auto;
    background: none;
    box-shadow: none;
  }
</style>
