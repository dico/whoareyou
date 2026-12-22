<!--
  The photos on a post: one large, two side by side, or one large and two small with «+N»
  for the rest. A photo with `href` (its full size) opens in PhotoViewer, with all the
  photos to page through, never in a new tab. `actions` are buttons for the photo shown in the
  viewer («Roter» on a post), and `overlay` lies over it (the photo's tags).
  Design: _design/a-oversikt 01-hjem ".photos".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Photo from './Photo.svelte';
  import PhotoViewer from './PhotoViewer.svelte';

  /** A video: `href` is the file, `src` its poster (null: its first frame is shown instead). */
  type Item = {
    src: string | null;
    href?: string | null;
    alt?: string;
    kind?: 'image' | 'video';
  };

  let {
    photos,
    label,
    title = t('ui.photos'),
    actions,
    overlay
  }: {
    photos: Item[];
    label?: (n: number, count: number) => string;
    /** The viewer's heading. */
    title?: string;
    /** Buttons in the viewer for the photo shown (by its place in `photos`). */
    actions?: Snippet<[number]>;
    /** Over the photo shown in the viewer (its tags). */
    overlay?: Snippet<[number]>;
  } = $props();

  const shown = $derived(photos.slice(0, 3));
  const rest = $derived(photos.length - shown.length);

  let open = $state(false);
  let at = $state(0);
  const large = $derived(
    photos.map((p) => ({ kind: p.kind, src: p.href ?? p.src, thumb: p.src, alt: p.alt }))
  );
</script>

<div class="grid n{shown.length}">
  {#each shown as photo, i (i)}
    {@const more = i === shown.length - 1 && rest > 0 ? rest : undefined}
    {#if photo.href}
      <button
        type="button"
        class="cell"
        aria-label={label?.(i + 1, photos.length)}
        onclick={() => {
          at = i;
          open = true;
        }}
      >
        <Photo
          src={photo.src}
          video={photo.kind === 'video' ? photo.href : null}
          play={photo.kind === 'video'}
          alt={photo.alt}
          {more}
        />
      </button>
    {:else}
      <div class="cell"><Photo src={photo.src} alt={photo.alt} {more} /></div>
    {/if}
  {/each}
</div>

{#if photos.some((p) => p.href)}
  <PhotoViewer bind:open bind:index={at} {title} photos={large} {actions} {overlay} />
{/if}

<style>
  .grid {
    display: grid;
    gap: 4px;
    overflow: hidden;
    border-radius: var(--radius-md);
  }

  .cell {
    display: block;
    min-width: 0;
    min-height: 0;
    padding: 0;
    cursor: zoom-in;
  }

  div.cell {
    cursor: default;
  }

  /* One photo fills the width; a very tall or wide one is cropped to a sensible height */
  .n1 {
    grid-template-columns: minmax(0, 1fr);
  }

  .n1 .cell {
    width: 100%;
    aspect-ratio: 4 / 3;
    max-height: 420px;
  }

  .n2 {
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 220px;
  }

  .n3 {
    grid-template-columns: 2fr 1fr;
    grid-template-rows: 150px 150px;
  }

  .n3 .cell:first-child {
    grid-row: span 2;
  }

  button.cell:focus-visible {
    outline-offset: -3px;
  }

  @media (width <= 767px) {
    .n2 {
      grid-template-rows: 160px;
    }

    .n3 {
      grid-template-rows: 110px 110px;
    }
  }
</style>
