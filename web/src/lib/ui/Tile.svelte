<!--
  A card that is one link: a photo on top (with how many there are) and a few lines under
  it, or only text. Lifts a little on hover. Used for memories and other small collections;
  `roomy` gives more air around the text (the «Snart» cards on Hjem). With `onclick`, a plain
  click is handled on the page (a memory opens in a sheet); a new tab still follows `href`.
  With `icon` it is a row instead: a coloured IconTile, `title` and `sub` on one line each
  (ellipsis, the whole `sub` as tooltip), and a chevron (or the external-link icon), like the
  sections on the settings hub. Keep `sub` short: about 40 characters.
  Design: _design/a-oversikt 04-minner ".tile".
-->
<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import IconTile from './IconTile.svelte';
  import Photo from './Photo.svelte';
  import type { TileTone } from './tile.ts';

  let {
    href,
    onclick,
    label,
    image,
    video,
    hasImage,
    count,
    roomy = false,
    icon,
    tone = 'primary',
    title,
    sub,
    external = false,
    children
  }: {
    href: string;
    /** Takes a plain click (not one meant for a new tab), instead of following the link. */
    onclick?: () => void;
    /** Accessible name, when the text inside is not enough. */
    label?: string;
    image?: string | null;
    /** A video (no poster) shown as its first frame when there is no `image`. */
    video?: string | null;
    /** Keeps the photo's place while it loads (src still missing). */
    hasImage?: boolean;
    count?: number;
    /** More padding and space between the parts, at every width. */
    roomy?: boolean;
    /** Makes it a row: this icon on a coloured tile, the text, and a chevron. */
    icon?: Component;
    tone?: TileTone;
    title?: string;
    sub?: string;
    /** Leads out of the app (v1): the external-link icon instead of the chevron. */
    external?: boolean;
    children?: Snippet;
  } = $props();

  const withImage = $derived(hasImage ?? (image !== undefined || !!video));

  function click(event: MouseEvent) {
    if (!onclick || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    onclick();
  }
</script>

{#snippet text()}
  {#if title}<span class="title">{title}</span>{/if}
  {#if sub}<span class="sub">{sub}</span>{/if}
  {@render children?.()}
{/snippet}

{#if icon}
  <a class="tile row" {href} aria-label={label} onclick={click}>
    <IconTile {icon} {tone} size="lg" solid />
    <div class="body" title={sub}>{@render text()}</div>
    <span class="end" aria-hidden="true">
      {#if external}<ExternalLink />{:else}<ChevronRight />{/if}
    </span>
  </a>
{:else}
  <a class="tile" {href} aria-label={label} onclick={click}>
    {#if withImage}
      <div class="img"><Photo src={image} {video} {count} /></div>
    {/if}
    <div class="body" class:text={!withImage} class:roomy>{@render text()}</div>
  </a>
{/if}

<style>
  .tile {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    min-width: 0;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
    color: inherit;
    transition:
      transform var(--fast),
      box-shadow var(--fast);
  }

  .tile:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
  }

  .img {
    height: 130px;
  }

  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s1);
    padding: var(--s3) var(--s4) var(--s4);
  }

  .body.text {
    padding-top: var(--s4);
  }

  .body.roomy {
    gap: var(--s3);
    padding: var(--s4);
  }

  .title {
    font-weight: 650;
  }

  .sub {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .row {
    flex-direction: row;
    align-items: center;
    gap: var(--s4);
    padding: var(--s5);
  }

  .row .body {
    gap: 2px;
    min-width: 0;
    padding: 0;
  }

  /* One line each, so all the rows on a hub are the same height; the full text is the
     tooltip and is still read out. */
  .row .title,
  .row .sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .end {
    display: flex;
    flex-shrink: 0;
    margin-left: auto;
    color: var(--text-3);
  }

  .row:hover .end {
    color: var(--text-2);
  }

  @media (width <= 767px) {
    .img {
      height: 104px;
    }

    .body:not(.roomy) {
      padding: var(--s2) var(--s3) var(--s3);
    }

    .row {
      gap: var(--s3);
      padding: var(--s4);
    }

    .row .body {
      padding: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tile:hover {
      transform: none;
    }
  }
</style>
