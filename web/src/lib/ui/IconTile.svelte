<!--
  An icon on a soft square: a group's kind (a school, a team), or its logo when it has one.
  Sizes: sm 30, md 40 (default), xl 96 (80 on a phone) for a group page's hero.
  Design: _design/a-oversikt app.css ".icon-tile", 07-gruppe.html ".icon-tile.big".
-->
<script lang="ts">
  import type { Component } from 'svelte';

  let {
    icon: Icon,
    src,
    size = 'md',
    tone = 'primary'
  }: {
    icon: Component;
    /** A logo instead of the icon. Falls back to the icon if it fails to load. */
    src?: string | null;
    size?: 'sm' | 'md' | 'xl';
    tone?: 'primary' | 'grey';
  } = $props();

  let failed = $state(false);
  $effect.pre(() => {
    void src;
    failed = false;
  });
</script>

<span class="tile {size} {tone}" aria-hidden="true">
  {#if src && !failed}
    <img {src} alt="" loading="lazy" decoding="async" onerror={() => (failed = true)} />
  {:else}
    <Icon />
  {/if}
</span>

<style>
  .tile {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 40px;
    height: 40px;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .tile :global(svg) {
    width: var(--icon);
    height: var(--icon);
  }

  .grey {
    background: var(--surface-2);
    color: var(--text-2);
  }

  .sm {
    width: var(--control-h-sm);
    height: var(--control-h-sm);
  }

  .sm :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .xl {
    width: 96px;
    height: 96px;
    border-radius: 26px;
  }

  .xl :global(svg) {
    width: 44px;
    height: 44px;
    stroke-width: 1.5;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  @media (width <= 767px) {
    .xl {
      width: 80px;
      height: 80px;
      border-radius: 22px;
    }

    .xl :global(svg) {
      width: 36px;
      height: 36px;
    }
  }
</style>
