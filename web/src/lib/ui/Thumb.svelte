<!--
  A small square picture of a thing (a product, a gift), or a quiet placeholder icon when
  there is none or it does not load. `xs` sits inside a line of text.
  Design: _design/a-oversikt/03-gaver.html ".thumb" and ".mini-thumb".
-->
<script lang="ts">
  import type { Component } from 'svelte';
  import Gift from '@lucide/svelte/icons/gift';

  let {
    src,
    alt = '',
    size = 'md',
    icon: Icon = Gift
  }: {
    src?: string | null;
    /** Leave empty when the name is already next to it. */
    alt?: string;
    size?: 'xs' | 'md' | 'lg';
    icon?: Component;
  } = $props();

  let failed = $state(false);
  $effect.pre(() => {
    void src;
    failed = false;
  });
</script>

<span class="thumb {size}">
  {#if src && !failed}
    <img {src} {alt} loading="lazy" onerror={() => (failed = true)} />
  {:else}
    <Icon aria-hidden="true" />
  {/if}
</span>

<style>
  .thumb {
    display: inline-grid;
    flex-shrink: 0;
    place-items: center;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--surface-2);
    box-shadow: inset 0 0 0 var(--hairline) var(--border);
    color: var(--text-3);
  }

  .xs {
    width: 18px;
    height: 18px;
    border-radius: 5px;
  }

  .md {
    width: 40px;
    height: 40px;
  }

  .lg {
    width: 72px;
    height: 72px;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .xs :global(svg) {
    width: 12px;
    height: 12px;
  }

  .md :global(svg) {
    width: 18px;
    height: 18px;
  }

  .lg :global(svg) {
    width: 28px;
    height: 28px;
  }
</style>
