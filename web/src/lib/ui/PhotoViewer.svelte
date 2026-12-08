<!--
  Photos shown large, one at a time, over the whole screen on black (the Sheet's `photo` size):
  arrows (the arrow keys, or a swipe on a phone) move between them, small pictures below jump to
  one, a click beside the photo closes, and `actions` puts buttons for the photo shown in the
  footer («Bruk som profilbilde»). With no photos, `empty` fills the space (an upload button).
  A person's profile pictures and the photos from their timeline use it. A file dropped on it
  goes to `ondropfile`; with `fetchUrl` so does a picture dragged from a web page (Facebook),
  fetched first (lib/api/media.ts `remoteImage`), with «Henter bildet …» meanwhile.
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
  import { carriesPicture, droppedUrl } from './drop.ts';
  import IconButton from './IconButton.svelte';
  import Sheet from './Sheet.svelte';
  import { toast } from './toast.svelte.ts';

  let {
    open = $bindable(false),
    title,
    photos,
    index = $bindable(0),
    actions,
    empty,
    ondropfile,
    fetchUrl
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
    /** Lets a file be dropped on the viewer (a new logo or profile picture). */
    ondropfile?: (file: File) => void;
    /** Fetches a picture dragged from a web page as a file, for `ondropfile`. */
    fetchUrl?: (url: string) => Promise<File>;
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

  // A swipe sideways on a touch screen moves to the next or previous photo.
  let swipeFrom: { x: number; y: number } | null = null;
  function swipeStart(event: PointerEvent) {
    swipeFrom = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null;
  }
  function swipeEnd(event: PointerEvent) {
    if (!swipeFrom) return;
    const dx = event.clientX - swipeFrom.x;
    const dy = event.clientY - swipeFrom.y;
    swipeFrom = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  }

  // A click on the black around the photo closes, as in other photo viewers. Escape and ×
  // do the same from the keyboard.
  function besidePhoto(event: MouseEvent) {
    if (event.target === event.currentTarget) open = false;
  }

  // A picture dragged in from the desktop goes to `ondropfile` (a new logo or profile picture),
  // and one dragged from a web page too, once `fetchUrl` has fetched it.
  let over = $state(false);
  let fetching = $state(false);

  function dragging(event: DragEvent) {
    const types = [...(event.dataTransfer?.types ?? [])];
    if (!ondropfile || !event.dataTransfer || !carriesPicture(types, Boolean(fetchUrl))) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    over = true;
  }

  async function dropped(event: DragEvent) {
    if (!ondropfile) return;
    event.preventDefault();
    over = false;
    const file = event.dataTransfer?.files[0];
    if (file) return ondropfile(file);
    const url = fetchUrl ? droppedUrl(event.dataTransfer) : null;
    if (!url || !fetchUrl || fetching) return;
    fetching = true;
    try {
      ondropfile(await fetchUrl(url));
    } catch {
      toast(t('ui.dropFailed'), { tone: 'bad' });
    } finally {
      fetching = false;
    }
  }
</script>

<svelte:window {onkeydown} />

{#snippet foot()}{@render actions?.(at)}{/snippet}

<Sheet bind:open {title} size="photo" footer={actions ? foot : undefined}>
  <div
    class="drop"
    class:over
    role="presentation"
    ondragenter={dragging}
    ondragover={dragging}
    ondragleave={(e) => {
      if (!(e.currentTarget as Node).contains(e.relatedTarget as Node | null)) over = false;
    }}
    ondrop={dropped}
  >
    {#if photo}
      <figure class="stage">
        <!-- Clicking beside the photo and swiping are shortcuts; ×, Escape and the arrows
             do the same for everyone. -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div
          class="frame"
          onclick={besidePhoto}
          onpointerdown={swipeStart}
          onpointerup={swipeEnd}
          onpointercancel={() => (swipeFrom = null)}
        >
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
    {#if over}
      <div class="drop-hint" aria-hidden="true">{t('ui.dropPhoto')}</div>
    {:else if fetching}
      <div class="drop-hint" role="status">{t('ui.dropFetching')}</div>
    {/if}
  </div>
</Sheet>

<style>
  /* The viewer fills the screen: the photo takes all the height the caption and strip leave */
  .drop {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
    min-height: 0;
  }

  .drop-hint {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    border: 2px dashed var(--primary);
    border-radius: var(--radius-md);
    background: color-mix(in sRGB, var(--surface) 85%, transparent);
    color: var(--primary);
    font-weight: 600;
    pointer-events: none;
  }

  .stage {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s2);
    min-height: 0;
    margin: 0;
  }

  .frame {
    position: relative;
    flex: 1;
    min-height: 12rem;
    overflow: hidden;
    touch-action: pan-y pinch-zoom;
  }

  /* As large as the screen allows, never stretched past the photo's own size */
  .frame img {
    position: absolute;
    inset: 0;
    display: block;
    max-width: 100%;
    max-height: 100%;
    margin: auto;
    object-fit: contain;
  }

  .frame video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .nav {
    position: absolute;
    top: 50%;
    translate: 0 -50%;
    border-radius: var(--radius-full);
    background: var(--surface);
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
    padding: 0 var(--s2);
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
    flex-shrink: 0;
    gap: var(--s2);
    justify-content: safe center;
    margin: var(--s2) 0 0;
    padding: 0 var(--s2) var(--s1);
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
