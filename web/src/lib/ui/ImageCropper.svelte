<!--
  Fit a picture to a square: drag to move it, zoom with the slider, the mouse wheel or two
  fingers, or the arrow keys and + / −. `round` shows the frame as a circle (a profile
  picture; the result is still square). `fitWhole` lets it shrink until all of it shows (a
  logo), with a background of white, nothing (transparent) or a colour of one's own.
  `toBlob()` gives the finished picture: JPEG, or PNG when there is a background to keep.
  Canvas only; the sums are in crop.ts.
-->
<script lang="ts">
  import Maximize2 from '@lucide/svelte/icons/maximize-2';
  import Minimize2 from '@lucide/svelte/icons/minimize-2';
  import ZoomIn from '@lucide/svelte/icons/zoom-in';
  import ZoomOut from '@lucide/svelte/icons/zoom-out';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from './Button.svelte';
  import {
    clampCrop,
    MAX_ZOOM,
    minZoom,
    outputSide,
    placement,
    zoomCrop,
    type Crop
  } from './crop.ts';
  import Segmented from './Segmented.svelte';

  type Background = 'white' | 'transparent' | 'colour';

  let {
    src,
    round = false,
    fitWhole = false,
    max = 1024,
    label,
    onerror
  }: {
    /** A URL (a picture already stored) or a file just chosen. */
    src: string | Blob;
    round?: boolean;
    fitWhole?: boolean;
    /** The longest side of the finished picture, in pixels. */
    max?: number;
    /** What the picture is, for screen readers: «Profilbilde». */
    label?: string;
    /** The picture could not be read (a format the browser does not know, such as HEIC). */
    onerror?: () => void;
  } = $props();

  /** The frame's share of the stage; around it the rest of the picture shows, dimmed. */
  const FRAME = 0.8;

  let image = $state<HTMLImageElement>();
  let natural = $state({ w: 0, h: 0 });
  let crop = $state<Crop>({ zoom: 1, x: 0, y: 0 });
  let stage = $state(0);
  let background = $state<Background>('white');
  let colour = $state('#1f3a5f');
  let failed = $state(false);
  let area: HTMLDivElement;

  const url = $derived(typeof src === 'string' ? src : URL.createObjectURL(src));
  $effect(() => {
    const made = url;
    const own = typeof src !== 'string';
    return () => {
      if (own) URL.revokeObjectURL(made);
    };
  });

  // A picture already in the cache may be loaded before onload is listened for.
  $effect(() => {
    void url;
    if (image?.complete && image.naturalWidth && !ready) loaded();
  });

  const ready = $derived(natural.w > 0 && natural.h > 0);
  const frame = $derived(stage * FRAME);
  const low = $derived(ready ? minZoom(natural.w, natural.h, fitWhole) : 1);
  const at = $derived(
    ready ? placement(crop, natural.w, natural.h, frame) : { left: 0, top: 0, width: 0, height: 0 }
  );
  const fill = $derived(
    background === 'white' ? '#ffffff' : background === 'colour' ? colour : 'transparent'
  );

  function loaded() {
    if (!image) return;
    failed = false;
    natural = { w: image.naturalWidth, h: image.naturalHeight };
    // A logo starts whole, a photo covering the frame
    crop = clampCrop(
      { zoom: fitWhole ? minZoom(natural.w, natural.h, true) : 1, x: 0, y: 0 },
      natural.w,
      natural.h,
      fitWhole
    );
  }

  function broken() {
    failed = true;
    onerror?.();
  }

  function set(next: Crop) {
    if (ready) crop = clampCrop(next, natural.w, natural.h, fitWhole);
  }

  function zoom(to: number, point = { x: 0, y: 0 }) {
    if (ready) crop = zoomCrop(crop, to, natural.w, natural.h, fitWhole, point);
  }

  /** A point on the stage in frame units from the frame's middle. */
  function frameXY(clientX: number, clientY: number) {
    const box = area.getBoundingClientRect();
    return {
      x: (clientX - box.left - box.width / 2) / frame,
      y: (clientY - box.top - box.height / 2) / frame
    };
  }

  // Dragging with one pointer, pinching with two
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping, not shown
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { distance: number; zoom: number } | null = null;

  const spread = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  function down(event: PointerEvent) {
    if (!ready) return;
    area.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) pinch = { distance: spread(), zoom: crop.zoom };
  }

  function move(event: PointerEvent) {
    const last = pointers.get(event.pointerId);
    if (!last || !frame) return;
    const now = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, now);
    if (pointers.size === 1) {
      set({ ...crop, x: crop.x + (now.x - last.x) / frame, y: crop.y + (now.y - last.y) / frame });
    } else if (pinch && pinch.distance > 0) {
      const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      zoom(pinch.zoom * (spread() / pinch.distance), frameXY((a.x + b.x) / 2, (a.y + b.y) / 2));
    }
  }

  function up(event: PointerEvent) {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
  }

  // The wheel zooms at the pointer; it must not scroll the sheet, so it is not passive.
  $effect(() => {
    const wheel = (event: WheelEvent) => {
      if (!ready) return;
      event.preventDefault();
      zoom(crop.zoom * Math.exp(-event.deltaY * 0.0015), frameXY(event.clientX, event.clientY));
    };
    area.addEventListener('wheel', wheel, { passive: false });
    return () => area.removeEventListener('wheel', wheel);
  });

  function onkeydown(event: KeyboardEvent) {
    const step = event.shiftKey ? 0.1 : 0.02;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step]
    };
    const by = moves[event.key];
    if (by) set({ ...crop, x: crop.x + by[0], y: crop.y + by[1] });
    else if (event.key === '+' || event.key === '=') zoom(crop.zoom * 1.1);
    else if (event.key === '-') zoom(crop.zoom / 1.1);
    else return;
    event.preventDefault();
  }

  const fitsWhole = $derived(ready && Math.abs(crop.zoom - low) < 0.001);

  /** The finished picture. */
  export async function toBlob(): Promise<Blob> {
    if (!image || !ready) throw new Error('The picture is not loaded');
    const side = outputSide(crop, natural.w, natural.h, max);
    const canvas = document.createElement('canvas');
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas');
    // A photo always covers the frame; a logo may not, and then the background shows.
    const png = fitWhole;
    if (!png || fill !== 'transparent') {
      ctx.fillStyle = png ? fill : '#ffffff';
      ctx.fillRect(0, 0, side, side);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const place = placement(crop, natural.w, natural.h, side);
    ctx.drawImage(image, place.left, place.top, place.width, place.height);
    return new Promise((done, fail) =>
      canvas.toBlob(
        (blob) => (blob ? done(blob) : fail(new Error('Could not make the picture'))),
        png ? 'image/png' : 'image/jpeg',
        0.92
      )
    );
  }
</script>

<div class="cropper">
  <!-- The picture moves with the arrow keys and zooms with + and −, so the stage takes focus -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="stage"
    class:ready
    bind:this={area}
    bind:clientWidth={stage}
    role="application"
    tabindex="0"
    aria-label={`${label ?? t('ui.crop.title')}. ${t('ui.crop.hint')}`}
    aria-roledescription={t('ui.crop.title')}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    {onkeydown}
  >
    <div
      class="back"
      class:checker={fitWhole && background === 'transparent'}
      style:width="{frame}px"
      style:height="{frame}px"
      style:background={fitWhole && background !== 'transparent' ? fill : undefined}
    ></div>
    <div class="layer" style:width="{frame}px" style:height="{frame}px">
      <img
        bind:this={image}
        src={url}
        alt=""
        draggable="false"
        onload={loaded}
        onerror={broken}
        style:left="{at.left}px"
        style:top="{at.top}px"
        style:width="{at.width}px"
        style:height="{at.height}px"
      />
    </div>
    <div class="frame" class:round style:width="{frame}px" style:height="{frame}px"></div>
    {#if failed}<p class="failed">{t('ui.crop.failed')}</p>{/if}
  </div>

  <div class="zoom">
    <button
      type="button"
      class="step"
      aria-label={t('ui.zoomOut')}
      onclick={() => zoom(crop.zoom / 1.2)}
      disabled={!ready}
    >
      <ZoomOut />
    </button>
    <input
      type="range"
      aria-label={t('ui.crop.zoom')}
      min={low}
      max={MAX_ZOOM}
      step="0.01"
      value={crop.zoom}
      oninput={(event) => zoom(Number(event.currentTarget.value))}
      disabled={!ready}
    />
    <button
      type="button"
      class="step"
      aria-label={t('ui.zoomIn')}
      onclick={() => zoom(crop.zoom * 1.2)}
      disabled={!ready}
    >
      <ZoomIn />
    </button>
  </div>

  {#if fitWhole}
    <div class="options">
      {#if fitsWhole}
        <Button
          size="sm"
          variant="ghost"
          icon={Maximize2}
          onclick={() => set({ zoom: 1, x: 0, y: 0 })}
        >
          {t('ui.crop.cover')}
        </Button>
      {:else}
        <Button
          size="sm"
          variant="ghost"
          icon={Minimize2}
          onclick={() => set({ zoom: low, x: 0, y: 0 })}
        >
          {t('ui.crop.whole')}
        </Button>
      {/if}
      <span class="bg">
        <Segmented
          size="sm"
          label={t('ui.crop.background')}
          bind:value={background}
          options={[
            { value: 'white', label: t('ui.crop.white') },
            { value: 'transparent', label: t('ui.crop.transparent') },
            { value: 'colour', label: t('ui.crop.colour') }
          ]}
        />
        {#if background === 'colour'}
          <input type="color" class="swatch" aria-label={t('ui.crop.colour')} bind:value={colour} />
        {/if}
      </span>
    </div>
  {/if}
</div>

<style>
  .cropper {
    display: grid;
    gap: var(--s3);
    justify-items: center;
  }

  .stage {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    max-width: 22rem;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: var(--surface-2);
    cursor: grab;
    touch-action: none;
    user-select: none;
  }

  .stage:active {
    cursor: grabbing;
  }

  .stage:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .back,
  .layer,
  .frame {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
  }

  .checker {
    background: repeating-conic-gradient(var(--surface-2) 0 25%, var(--surface) 0 50%) 0 0 / 16px
      16px;
  }

  /* The picture is placed in frame coordinates; what spills over shows, dimmed below. */
  .layer {
    overflow: visible;
  }

  img {
    position: absolute;
    max-width: none;
    opacity: 0;
    pointer-events: none;
  }

  .ready img {
    opacity: 1;
  }

  .frame {
    border: 2px solid var(--screen-date);
    box-shadow: 0 0 0 100vmax var(--screen-scrim-mid);
    pointer-events: none;
  }

  .round {
    border-radius: 50%;
  }

  .failed {
    position: absolute;
    inset: auto var(--s4) var(--s4);
    padding: var(--s2) var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text-2);
    font-size: var(--t-sm);
    text-align: center;
  }

  .zoom {
    display: flex;
    align-items: center;
    gap: var(--s2);
    width: 100%;
    max-width: 22rem;
  }

  .zoom input {
    flex: 1;
    accent-color: var(--primary);
  }

  .step {
    display: grid;
    place-items: center;
    width: var(--control-h-sm);
    height: var(--control-h-sm);
    border-radius: var(--radius-md);
    color: var(--text-2);
  }

  .step:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--text);
  }

  .step :global(svg) {
    width: var(--icon);
    height: var(--icon);
  }

  .options {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: var(--s2) var(--s3);
  }

  .bg {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
  }

  .swatch {
    width: var(--control-h-sm);
    height: var(--control-h-sm);
    padding: 2px;
    border: var(--hairline) solid var(--border-strong);
    border-radius: var(--radius-md);
    background: var(--surface);
    cursor: pointer;
  }
</style>
