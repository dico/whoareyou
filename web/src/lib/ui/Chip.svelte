<!--
  A person or thing as a pill: optional avatar or icon, a label, a link, and an optional
  remove button (chosen people in a picker). PersonChip in lib/domain builds on this.
  Design: _design/a-oversikt app.css ".chip".
-->
<script lang="ts">
  import type { Component } from 'svelte';
  import X from '@lucide/svelte/icons/x';
  import Avatar from './Avatar.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let {
    label,
    avatar,
    icon: Icon,
    href,
    onclick,
    onremove
  }: {
    label: string;
    avatar?: { name: string; src?: string | null };
    icon?: Component;
    href?: string;
    onclick?: () => void;
    onremove?: () => void;
  } = $props();
</script>

<span class="chip" class:lead={avatar || Icon} class:removable={onremove}>
  {#if avatar}
    <Avatar name={avatar.name} src={avatar.src} size="xs" />
  {:else if Icon}
    <span class="icon"><Icon /></span>
  {/if}
  {#if href}<a {href}>{label}</a>{:else if onclick}<button type="button" class="open" {onclick}>
      {label}
    </button>{:else}<span>{label}</span>{/if}
  {#if onremove}
    <button
      type="button"
      class="remove"
      aria-label={`${t('ui.clear')}: ${label}`}
      title={t('ui.clear')}
      onclick={onremove}
    >
      <X />
    </button>
  {/if}
</span>

<style>
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    min-height: 28px;
    padding: 3px 10px;
    border-radius: var(--radius-full);
    background: var(--surface-2);
    color: var(--text);
    font-size: var(--t-sm);
    font-weight: 500;
  }

  .chip > a,
  .chip > .open,
  .chip > span:not(.icon) {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chip > a:hover,
  .chip > .open:hover {
    color: var(--primary);
  }

  .open::after {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    content: '';
  }

  .chip:has(.open) {
    position: relative;
  }

  .lead {
    padding-left: 3px;
  }

  .removable {
    padding-right: 3px;
  }

  .icon {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    color: var(--text-2);
  }

  .icon :global(.lucide) {
    width: 15px;
    height: 15px;
  }

  .remove {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: var(--radius-full);
    color: var(--text-3);
  }

  .remove:hover {
    background: var(--border);
    color: var(--text);
  }

  .remove :global(.lucide) {
    width: 14px;
    height: 14px;
  }
</style>
