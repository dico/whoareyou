<!--
  An icon on a soft square: a group's kind (a school, a team), or its logo when it has one.
  Sizes: sm 30, md 40 (default), lg 48 (a Tile with an icon), xl 96 (80 on a phone) for a
  group page's hero. Tones: primary, grey, or one of the colours that tell sections apart.
  `solid` fills the square with the colour (the settings tiles), instead of the soft background.
  Design: _design/a-oversikt app.css ".icon-tile", 07-gruppe.html ".icon-tile.big".
-->
<script lang="ts">
  import type { Component } from 'svelte';
  import type { TileTone } from './tile.ts';

  let {
    icon: Icon,
    src,
    size = 'md',
    tone = 'primary',
    solid = false
  }: {
    icon: Component;
    /** A logo instead of the icon. Falls back to the icon if it fails to load. */
    src?: string | null;
    size?: 'sm' | 'md' | 'lg' | 'xl';
    tone?: TileTone;
    solid?: boolean;
  } = $props();

  let failed = $state(false);
  $effect.pre(() => {
    void src;
    failed = false;
  });
</script>

<span class="tile {size} {tone}" class:solid aria-hidden="true">
  {#if src && !failed}
    <img {src} alt="" loading="lazy" decoding="async" onerror={() => (failed = true)} />
  {:else}
    <Icon />
  {/if}
</span>

<style>
  .tile {
    --c: var(--primary);
    --c-subtle: var(--primary-subtle);

    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 40px;
    height: 40px;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--c-subtle);
    color: var(--c);
  }

  .tile :global(svg) {
    width: var(--icon);
    height: var(--icon);
  }

  .grey {
    --c: var(--text-2);
    --c-subtle: var(--surface-2);
  }

  .blue {
    --c: var(--tile-blue);
    --c-subtle: var(--tile-blue-subtle);
  }

  .green {
    --c: var(--tile-green);
    --c-subtle: var(--tile-green-subtle);
  }

  .purple {
    --c: var(--tile-purple);
    --c-subtle: var(--tile-purple-subtle);
  }

  .orange {
    --c: var(--tile-orange);
    --c-subtle: var(--tile-orange-subtle);
  }

  .pink {
    --c: var(--tile-pink);
    --c-subtle: var(--tile-pink-subtle);
  }

  .teal {
    --c: var(--tile-teal);
    --c-subtle: var(--tile-teal-subtle);
  }

  .solid {
    background: var(--c);
    color: var(--tile-solid-ink);
  }

  .sm {
    width: var(--control-h-sm);
    height: var(--control-h-sm);
  }

  .sm :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .lg {
    width: 48px;
    height: 48px;
    border-radius: var(--radius-lg);
  }

  .lg :global(svg) {
    width: var(--icon-lg);
    height: var(--icon-lg);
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
