<!--
  A photo that fills its box, cropped to fit. Optional labels on the picture: `badge` top
  left («For 4 år siden»), `count` bottom right (how many photos), `more` over all of it
  («+5»). Without `src` the box keeps its place in a quiet colour.
  Design: _design/a-oversikt 01-hjem ".mem-ago", 04-minner ".hl-photo .count", ".photos .more".
-->
<script lang="ts">
  import Images from '@lucide/svelte/icons/images';
  import Play from '@lucide/svelte/icons/play';

  let {
    src,
    video,
    play = false,
    alt = '',
    badge,
    count,
    more,
    ratio,
    height
  }: {
    src: string | null | undefined;
    /** A video without a poster: its first frame is shown (with a play icon) when `src` is missing. */
    video?: string | null;
    /** A play icon over the picture (a video's poster). */
    play?: boolean;
    alt?: string;
    badge?: string;
    /** Shown with an icon when above 1. */
    count?: number;
    /** «+5»: how many are not shown. */
    more?: number;
    /** CSS aspect-ratio, e.g. '4 / 3'. */
    ratio?: string;
    /** CSS height; otherwise the box fills its parent. */
    height?: string;
  } = $props();
</script>

<div class="photo" style:aspect-ratio={ratio} style:height>
  {#if src}
    <img {src} {alt} loading="lazy" decoding="async" />
  {:else if video}
    <!-- #t=0.1 makes the browser paint a frame instead of a black box -->
    <video src="{video}#t=0.1" preload="metadata" muted playsinline aria-label={alt || undefined}
    ></video>
  {/if}
  {#if play || (!src && video)}<span class="play" aria-hidden="true"><Play /></span>{/if}
  {#if badge}<span class="label badge">{badge}</span>{/if}
  {#if count && count > 1}<span class="label count"><Images />{count}</span>{/if}
  {#if more}<span class="more">+{more}</span>{/if}
</div>

<style>
  .photo {
    position: relative;
    container-type: inline-size;
    overflow: hidden;
    width: 100%;
    height: 100%;
    min-height: 0;
    background: var(--surface-2);
  }

  img,
  video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }

  .play {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    pointer-events: none;
  }

  .play :global(svg) {
    box-sizing: content-box;
    width: 20px;
    height: 20px;
    padding: 12px;
    border-radius: var(--radius-full);
    background: var(--photo-scrim);
    color: var(--on-photo);
    fill: currentColor;
    backdrop-filter: blur(6px);
  }

  .label {
    position: absolute;
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    padding: 3px 9px;
    border-radius: var(--radius-full);
    background: var(--photo-scrim);
    color: var(--on-photo);
    font-size: var(--t-xs);
    font-weight: 600;
    line-height: 1.4;
    white-space: nowrap;
    backdrop-filter: blur(6px);
  }

  .badge {
    top: var(--s2);
    left: var(--s2);
  }

  .count {
    right: var(--s2);
    bottom: var(--s2);
  }

  .count :global(svg) {
    width: 14px;
    height: 14px;
  }

  /* A small photo (the memory on Hjem on a phone): smaller labels */
  @container (width < 140px) {
    .label {
      padding: 2px 6px;
      font-size: 10px;
    }

    .badge {
      top: 4px;
      left: 4px;
    }
  }

  .more {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: var(--photo-scrim);
    color: var(--on-photo);
    font-size: var(--t-lg);
    font-weight: 650;
  }
</style>
