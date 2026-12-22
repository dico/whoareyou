<!--
  Photos shown large, one at a time, over the whole screen on black (the Sheet's `photo` size):
  arrows (the arrow keys) move between them, small pictures below jump to one, a click beside
  the photo closes. On a touch screen it works as a phone's own gallery: the photo follows the
  finger sideways to the next one, down to close, and two fingers or a double tap zoom it. A
  video plays only once the viewer is open (never by itself in a post). `actions` puts buttons
  for the photo shown in the footer («Bruk som profilbilde»). With no photos, `empty` fills the
  space (an upload button). A person's profile pictures and the photos from their timeline use
  it. A file dropped on it goes to `ondropfile`; with `fetchUrl` so does a picture dragged from a
  web page (Facebook), fetched first (lib/api/media.ts `remoteImage`), with «Henter bildet …» meanwhile.
  `overlay` lies exactly over the photo shown (not a video), only while open, and zooms with it:
  the tags on a photo (lib/domain PhotoTagLayer). A click in it does not close the viewer.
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
    overlay,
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
    /** Over the photo shown, in its own size (tags). */
    overlay?: Snippet<[number]>;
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
    // The arrows in a text field (naming a tag) move the caret, not the photo
    const typing = (event.target as Element | null)?.closest?.(
      'input, textarea, [contenteditable]'
    );
    if (!open || event.defaultPrevented || typing) return;
    if (event.key === 'ArrowLeft') go(-1);
    else if (event.key === 'ArrowRight') go(1);
    else return;
    event.preventDefault();
  }

  // ── Touch, as in a phone's own photo gallery ──────────────────────────────────────────────
  // The photo follows the finger: sideways to the one before or after (they lie beside it),
  // down to close, two fingers to zoom, one to move a zoomed photo, and a double tap zooms in
  // and out. A mouse and the keyboard are left as they were.
  /** Between two photos lying side by side. */
  const GAP = 16;
  /** How long a photo takes to slide into place, in ms. */
  const SETTLE = 240;
  let frame = $state<HTMLDivElement>();
  /** The row of photos, moved sideways (swipe) or down (closing). */
  let slide = $state({ x: 0, y: 0 });
  /** The photo shown, zoomed and moved. */
  let zoom = $state({ scale: 1, x: 0, y: 0 });
  /** Gliding into place after the finger is lifted. */
  let settling = $state(false);
  const zoomed = $derived(zoom.scale > 1.01);
  const before = $derived(count > 1 ? photos[(at - 1 + count) % count] : undefined);
  const after = $derived(count > 1 ? photos[(at + 1) % count] : undefined);
  /** How far the photo is pulled down, 0–1: the black fades as it goes. */
  const pulled = $derived(Math.min(Math.max(slide.y, 0) / 400, 0.8));

  type Point = { x: number; y: number };
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping, not shown
  const fingers = new Map<number, Point>();
  type Gesture =
    | { kind: 'pending' | 'swipe' | 'drop'; from: Point; last: Point & { t: number }; v: Point }
    | { kind: 'pan'; from: Point; start: Point }
    | { kind: 'pinch'; distance: number; mid: Point; start: typeof zoom };
  let gesture: Gesture | null = null;
  /** A gesture just ended: the click that follows it is not a tap beside the photo. */
  let moved = false;
  let lastTap = { t: 0, x: 0, y: 0 };
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let settleDone: (() => void) | undefined;

  // A fresh start each time it opens (no finger left from before) ...
  $effect.pre(() => {
    if (!open) return;
    fingers.clear();
    gesture = null;
  });

  // ... and for each photo
  $effect.pre(() => {
    if (!open) return;
    void at;
    clearTimeout(settleTimer);
    settleDone = undefined;
    settling = false;
    slide = { x: 0, y: 0 };
    zoom = { scale: 1, x: 0, y: 0 };
  });

  // Pulled down, the black thins out over the page, as a sign that letting go closes it
  $effect(() => {
    const dialog = frame?.closest('dialog');
    if (!dialog) return;
    if (pulled > 0) {
      const left = Math.round((1 - pulled) * 100);
      dialog.style.background = `color-mix(in srgb, var(--screen-bg) ${left}%, transparent)`;
    } else dialog.style.removeProperty('background');
  });

  // iOS zooms the whole page on a pinch unless its own gesture events are refused too
  $effect(() => {
    const el = frame;
    if (!el) return;
    const refuse = (event: Event) => event.preventDefault();
    el.addEventListener('gesturestart', refuse);
    el.addEventListener('gesturechange', refuse);
    return () => {
      el.removeEventListener('gesturestart', refuse);
      el.removeEventListener('gesturechange', refuse);
    };
  });

  const centre = (): Point => {
    const box = frame?.getBoundingClientRect();
    return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: 0 };
  };
  const pair = () => [...fingers.values()].slice(0, 2) as [Point, Point];
  const between = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) || 1;

  /** Glides to where it is set in `change`, then runs `done` (all in one frame). */
  function settle(change: () => void, done?: () => void) {
    settled();
    settling = true;
    change();
    settleDone = done;
    settleTimer = setTimeout(settled, SETTLE);
  }

  /** The glide ends, at once when a finger comes down before it has. */
  function settled() {
    clearTimeout(settleTimer);
    const done = settleDone;
    settleDone = undefined;
    settling = false;
    done?.();
  }

  /** A zoomed photo is kept over the frame: no black beyond its edges. */
  function bounded(next: typeof zoom): typeof zoom {
    const picture = frame?.querySelector<HTMLElement>('.current img');
    if (!frame || !picture || next.scale <= 1) return { scale: 1, x: 0, y: 0 };
    const width = (picture.offsetWidth * next.scale - frame.clientWidth) / 2;
    const height = (picture.offsetHeight * next.scale - frame.clientHeight) / 2;
    const clamp = (v: number, room: number) =>
      Math.max(-Math.max(room, 0), Math.min(v, Math.max(room, 0)));
    return { scale: next.scale, x: clamp(next.x, width), y: clamp(next.y, height) };
  }

  /** Zoomed to `scale`, keeping the point `at` (client coordinates) under the fingers. */
  function zoomAround(at: Point, scale: number, from = zoom, to: Point = at): typeof zoom {
    const c = centre();
    const factor = scale / from.scale;
    return {
      scale,
      x: to.x - c.x - (at.x - c.x - from.x) * factor,
      y: to.y - c.y - (at.y - c.y - from.y) * factor
    };
  }

  function touchStart(event: PointerEvent) {
    if (fingers.size === 0) moved = false;
    if (event.pointerType !== 'touch' || !photo) return;
    if (settling) settled();
    // The video's own controls along its bottom are left to it
    const box = frame?.getBoundingClientRect();
    if (photo.kind === 'video' && box && event.clientY > box.bottom - 72) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const point = { x: event.clientX, y: event.clientY };
    if (fingers.size === 2 && photo.kind !== 'video') {
      const [a, b] = pair();
      gesture = { kind: 'pinch', distance: distance(a, b), mid: between(a, b), start: zoom };
      slide = { x: 0, y: 0 };
      moved = true;
    } else if (fingers.size === 1) {
      gesture = zoomed
        ? { kind: 'pan', from: point, start: { x: zoom.x, y: zoom.y } }
        : {
            kind: 'pending',
            from: point,
            last: { ...point, t: event.timeStamp },
            v: { x: 0, y: 0 }
          };
    }
  }

  function touchMove(event: PointerEvent) {
    if (!fingers.has(event.pointerId) || !gesture) return;
    const point = { x: event.clientX, y: event.clientY };
    fingers.set(event.pointerId, point);
    if (gesture.kind === 'pinch') {
      if (fingers.size < 2) return;
      const [a, b] = pair();
      const scale = Math.min(
        Math.max((gesture.start.scale * distance(a, b)) / gesture.distance, 0.8),
        5
      );
      zoom = zoomAround(gesture.mid, scale, gesture.start, between(a, b));
      return;
    }
    if (gesture.kind === 'pan') {
      const dx = point.x - gesture.from.x;
      const dy = point.y - gesture.from.y;
      if (Math.hypot(dx, dy) > 6) moved = true;
      zoom = { ...zoom, x: gesture.start.x + dx, y: gesture.start.y + dy };
      return;
    }
    const dx = point.x - gesture.from.x;
    const dy = point.y - gesture.from.y;
    const dt = Math.max(event.timeStamp - gesture.last.t, 1);
    gesture.v = {
      x: 0.6 * ((point.x - gesture.last.x) / dt) + 0.4 * gesture.v.x,
      y: 0.6 * ((point.y - gesture.last.y) / dt) + 0.4 * gesture.v.y
    };
    gesture.last = { ...point, t: event.timeStamp };
    if (gesture.kind === 'pending') {
      if (Math.hypot(dx, dy) < 10) return;
      gesture.kind = Math.abs(dx) > Math.abs(dy) ? 'swipe' : 'drop';
      moved = true;
    }
    // Past the only photo there is, it gives a little and comes back
    if (gesture.kind === 'swipe') slide = { x: count > 1 ? dx : dx * 0.3, y: 0 };
    else slide = { x: 0, y: dy > 0 ? dy : dy * 0.3 };
  }

  function touchEnd(event: PointerEvent) {
    if (!fingers.has(event.pointerId)) return;
    const lifted = fingers.get(event.pointerId);
    fingers.delete(event.pointerId);
    const done = gesture;
    if (done?.kind === 'pinch') {
      // One finger left on a zoomed photo goes on moving it
      const rest = [...fingers.values()][0];
      gesture =
        rest && zoom.scale > 1.01
          ? { kind: 'pan', from: rest, start: { x: zoom.x, y: zoom.y } }
          : null;
      if (!gesture) settle(() => (zoom = bounded(zoom)));
      return;
    }
    if (fingers.size > 0) return;
    gesture = null;
    if (!done) return;
    if ((done.kind === 'pending' || done.kind === 'pan') && !moved) {
      if (lifted && photo?.kind !== 'video') tapped(event, lifted);
    } else if (done.kind === 'pan') {
      settle(() => (zoom = bounded(zoom)));
    } else if (done.kind === 'swipe') {
      const width = frame?.clientWidth ?? innerWidth;
      const far = Math.abs(slide.x) > width * 0.22 || Math.abs(done.v.x) > 0.35;
      const step = slide.x < 0 ? 1 : -1;
      if (count > 1 && far && Math.sign(done.v.x || slide.x) === -step) {
        settle(
          () => (slide = { x: -step * (width + GAP), y: 0 }),
          () => {
            slide = { x: 0, y: 0 };
            go(step);
          }
        );
      } else settle(() => (slide = { x: 0, y: 0 }));
    } else if (done.kind === 'drop') {
      if (slide.y > 110 || done.v.y > 0.5) open = false;
      else settle(() => (slide = { x: 0, y: 0 }));
    }
  }

  /** A tap: two quick ones on the photo zoom in there, or back out. */
  function tapped(event: PointerEvent, at: Point) {
    const now = event.timeStamp;
    const onPhoto = (event.target as Element).closest('.current img');
    if (onPhoto && now - lastTap.t < 300 && Math.hypot(at.x - lastTap.x, at.y - lastTap.y) < 40) {
      lastTap = { t: 0, x: 0, y: 0 };
      // Not a tap beside the photo either
      moved = true;
      const next = zoomed ? { scale: 1, x: 0, y: 0 } : bounded(zoomAround(at, 2.5));
      settle(() => (zoom = next));
    } else lastTap = { t: now, x: at.x, y: at.y };
  }

  function touchCancel(event: PointerEvent) {
    fingers.delete(event.pointerId);
    if (fingers.size > 0) return;
    gesture = null;
    settle(() => {
      slide = { x: 0, y: 0 };
      zoom = bounded(zoom);
    });
  }

  // A click on the black around the photo closes, as in other photo viewers. Escape and ×
  // do the same from the keyboard.
  function besidePhoto(event: MouseEvent) {
    if (moved) {
      moved = false;
      return;
    }
    const target = event.target as Element;
    if (!target.closest('img, video, button, .overlay')) open = false;
  }

  // Where the photo shown lies in the frame, for `overlay`: the picture is fitted (contain),
  // so its box is the photo itself. Measured again when the frame or the picture changes size.
  let picture = $state<HTMLImageElement>();
  let placed = $state<{ x: number; y: number; w: number; h: number } | null>(null);

  function measure() {
    placed = picture?.offsetWidth
      ? {
          x: picture.offsetLeft,
          y: picture.offsetTop,
          w: picture.offsetWidth,
          h: picture.offsetHeight
        }
      : null;
  }

  $effect(() => {
    if (!overlay || !open || !picture || !frame) return;
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(picture);
    return () => observer.disconnect();
  });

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

<!-- A photo beside the one shown: a video as its poster, or black with the play mark -->
{#snippet still(p: ViewerPhoto)}
  {#if p.kind === 'video'}
    {#if p.thumb}<img src={p.thumb} alt="" />{/if}
    <span class="mark" aria-hidden="true"><Play /></span>
  {:else if p.src}
    <img src={p.src} alt="" />
  {/if}
{/snippet}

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
          class:settling
          bind:this={frame}
          onclick={besidePhoto}
          onpointerdown={touchStart}
          onpointermove={touchMove}
          onpointerup={touchEnd}
          onpointercancel={touchCancel}
        >
          <div
            class="track"
            style:transform={slide.x || slide.y
              ? `translate(${slide.x}px, ${slide.y}px) scale(${1 - pulled * 0.25})`
              : undefined}
          >
            <!-- The photos before and after lie beside it, for the swipe (only while open:
                 closed, the viewer is on every post, and would load them all) -->
            {#if open && before && after}
              <div class="slide before" aria-hidden="true">{@render still(before)}</div>
              <div class="slide after" aria-hidden="true">{@render still(after)}</div>
            {/if}
            <div
              class="slide current"
              style:transform={zoomed || zoom.scale < 1
                ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`
                : undefined}
            >
              {#if photo.kind === 'video' && photo.src}
                <!-- Only while the viewer is open: it is there, closed, on every post with a
                     video, and a video with autoplay in it started with sound on its own (iOS
                     lets it after any tap, such as «Del»). Opening it is the tap that plays it. -->
                {#key photo.src}
                  {#if open}
                    <!-- svelte-ignore a11y_media_has_caption -->
                    <video
                      src={photo.src}
                      poster={photo.thumb ?? undefined}
                      aria-label={photo.alt || undefined}
                      controls
                      autoplay
                      playsinline
                    ></video>
                  {/if}
                {/key}
              {:else if photo.src}
                <img bind:this={picture} src={photo.src} alt={photo.alt ?? ''} onload={measure} />
                {#if overlay && open && placed}
                  <div
                    class="overlay"
                    style:left="{placed.x}px"
                    style:top="{placed.y}px"
                    style:width="{placed.w}px"
                    style:height="{placed.h}px"
                  >
                    {@render overlay(at)}
                  </div>
                {/if}
              {/if}
            </div>
          </div>
          {#if count > 1 && !zoomed}
            <span class="nav prev">
              <IconButton icon={ChevronLeft} label={t('ui.previous')} onclick={() => go(-1)} />
            </span>
            <span class="nav next">
              <IconButton icon={ChevronRight} label={t('ui.next')} onclick={() => go(1)} />
            </span>
          {/if}
        </div>
        {#if photo.caption || count > 1}
          <figcaption style:opacity={pulled ? 1 - pulled : undefined}>
            {#if photo.caption}<span class="caption">{photo.caption}</span>{/if}
            {#if count > 1}
              <span class="n">{t('ui.photoOf', { n: at + 1, count })}</span>
            {/if}
          </figcaption>
        {/if}
      </figure>
      {#if count > 1}
        <ul class="strip" style:opacity={pulled ? 1 - pulled : undefined}>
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

  /* Every touch here is the viewer's (swipe, pull down, pinch): the page neither scrolls nor
     zooms under it */
  .frame {
    position: relative;
    flex: 1;
    min-height: 12rem;
    overflow: hidden;
    touch-action: none;
  }

  .track,
  .slide {
    position: absolute;
    inset: 0;
  }

  .slide.current {
    will-change: transform;
  }

  .before {
    translate: calc(-100% - 16px) 0;
  }

  .after {
    translate: calc(100% + 16px) 0;
  }

  .settling .track,
  .settling .slide {
    transition: transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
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

  .overlay {
    position: absolute;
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

  .slide .mark :global(svg) {
    width: 40px;
    height: 40px;
  }
</style>
