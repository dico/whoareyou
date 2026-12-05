<!--
  A card that is one link: a photo on top (with how many there are) and a few lines under
  it, or only text. Lifts a little on hover. Used for memories and other small collections;
  `roomy` gives more air around the text (the «Snart» cards on Hjem). With `onclick`, a plain
  click is handled on the page (a memory opens in a sheet); a new tab still follows `href`.
  Design: _design/a-oversikt 04-minner ".tile".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Photo from './Photo.svelte';

  let {
    href,
    onclick,
    label,
    image,
    hasImage,
    count,
    roomy = false,
    children
  }: {
    href: string;
    /** Takes a plain click (not one meant for a new tab), instead of following the link. */
    onclick?: () => void;
    /** Accessible name, when the text inside is not enough. */
    label?: string;
    image?: string | null;
    /** Keeps the photo's place while it loads (src still missing). */
    hasImage?: boolean;
    count?: number;
    /** More padding and space between the parts, at every width. */
    roomy?: boolean;
    children: Snippet;
  } = $props();

  const withImage = $derived(hasImage ?? image !== undefined);

  function click(event: MouseEvent) {
    if (!onclick || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    onclick();
  }
</script>

<a class="tile" {href} aria-label={label} onclick={click}>
  {#if withImage}
    <div class="img"><Photo src={image} {count} /></div>
  {/if}
  <div class="body" class:text={!withImage} class:roomy>{@render children()}</div>
</a>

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

  @media (width <= 767px) {
    .img {
      height: 104px;
    }

    .body:not(.roomy) {
      padding: var(--s2) var(--s3) var(--s3);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tile:hover {
      transform: none;
    }
  }
</style>
