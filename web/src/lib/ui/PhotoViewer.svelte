<!--
  Photos shown large, one at a time, in the Sheet: arrows (and the arrow keys) move between
  them, small pictures below jump to one, and `actions` puts buttons for the photo shown in the
  footer («Bruk som profilbilde»). With no photos, `empty` fills the space (an upload button).
  A person's profile pictures and the photos from their timeline use it.
  Design: v1's photo viewer (frontend/js/components/photo-viewer.js), in the look of the Sheet.
-->
<script lang="ts" module>
  export type ViewerPhoto = {
    /** Missing means a photo. For a video, `src` is the video file and `thumb` its poster, if any. */
    kind?: 'image' | 'video';
    src: string | null;
    /** A smaller picture for the strip below; `src` when missing. */
    thumb?: string | null;
    alt?: string;
    /** A line under the photo. */
    caption?: string;
  };
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Play from '@lucide/svelte/icons/play';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import IconButton from './IconButton.svelte';
  import Sheet from './Sheet.svelte';

  let {
    open = $bindable(false),
    title,
    photos,
    index = $bindable(0),
    actions,
    empty
  }: {
    open: boolean;
    title: string;
    photos: readonly ViewerPhoto[];
    /** The photo shown. */
    index?: number;
    /** Buttons for the photo shown, in the footer. */
    actions?: Snippet<[number]>;
    /** Instead of the photo when there are none. */
    empty?: Snippet;
  } = $props();

  const count = $derived(photos.length);
  const at = $derived(count ? Math.min(Math.max(index, 0), count - 1) : 0);
  const photo = $derived(photos[at]);

  function go(step: number) {
    if (count > 1) index = (at + step + count) % count;
  }

  function onkeydown(event: KeyboardEvent) {
    if (!open || event.defaultPrevented) return;
    if (event.key === 'ArrowLeft') go(-1);
    else if (event.key === 'ArrowRight') go(1);
    else return;
    event.preventDefault();
  }
</script>

<svelte:window {onkeydown} />

{#snippet foot()}{@render actions?.(at)}{/snippet}

<Sheet bind:open {title} size="lg" footer={actions ? foot : undefined}>
  {#if photo}
    <figure class="stage">
      <div class="frame">
        {#if photo.kind === 'video' && photo.src}
          {#key photo.src}
            <!-- svelte-ignore a11y_media_has_caption -->
            <video
              src={photo.src}
              poster={photo.thumb ?? undefined}
              aria-label={photo.alt || undefined}
              controls
              autoplay
              playsinline
            ></video>
          {/key}
        {:else if photo.src}
          <img src={photo.src} alt={photo.alt ?? ''} />
        {/if}
        {#if count > 1}
          <span class="nav prev">
            <IconButton icon={ChevronLeft} label={t('ui.previous')} onclick={() => go(-1)} />
          </span>
          <span class="nav next">
            <IconButton icon={ChevronRight} label={t('ui.next')} onclick={() => go(1)} />
          </span>
        {/if}
      </div>
      {#if photo.caption || count > 1}
        <figcaption>
          {#if photo.caption}<span class="caption">{photo.caption}</span>{/if}
          {#if count > 1}
            <span class="n">{t('ui.photoOf', { n: at + 1, count })}</span>
          {/if}
        </figcaption>
      {/if}
    </figure>
    {#if count > 1}
      <ul class="strip">
        {#each photos as p, i (i)}
          <li>
            <button
              type="button"
              class:current={i === at}
              aria-current={i === at ? 'true' : undefined}
              aria-label={t('ui.photoOf', { n: i + 1, count })}
              onclick={() => (index = i)}
            >
              {#if p.kind === 'video' && !p.thumb && p.src}
                <video src="{p.src}#t=0.1" preload="metadata" muted playsinline></video>
              {:else if p.thumb ?? p.src}
                <img src={p.thumb ?? p.src} alt="" loading="lazy" />
              {/if}
              {#if p.kind === 'video'}<span class="mark" aria-hidden="true"><Play /></span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {:else}
    {@render empty?.()}
  {/if}
</Sheet>

<style>
  .stage {
    display: grid;
    gap: var(--s2);
    margin: 0;
  }

  .frame {
    position: relative;
    display: grid;
    place-items: center;
    min-height: 12rem;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .frame img,
  .frame video {
    display: block;
    max-width: 100%;
    max-height: min(65vh, 40rem);
    object-fit: contain;
  }

  .nav {
    position: absolute;
    top: 50%;
    translate: 0 -50%;
    border-radius: var(--radius-full);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }

  .prev {
    left: var(--s2);
  }

  .next {
    right: var(--s2);
  }

  figcaption {
    display: flex;
    gap: var(--s3);
    justify-content: space-between;
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .n {
    margin-left: auto;
    color: var(--text-3);
    font-variant-numeric: tabular-nums;
  }

  .strip {
    display: flex;
    gap: var(--s2);
    margin: var(--s2) 0 0;
    padding: 0 0 var(--s1);
    overflow-x: auto;
    list-style: none;
  }

  .strip button {
    position: relative;
    display: block;
    width: 56px;
    height: 56px;
    padding: 0;
    overflow: hidden;
    border: 2px solid transparent;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    cursor: pointer;
  }

  .strip button.current {
    border-color: var(--primary);
  }

  .strip img,
  .strip video {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .mark {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: var(--on-photo);
    pointer-events: none;
  }

  .mark :global(svg) {
    width: 18px;
    height: 18px;
    fill: currentColor;
    filter: drop-shadow(0 0 3px var(--photo-scrim));
  }
</style>
