<!--
  A work surface for a tree: nodes at given positions, lines between them, drag (or two
  fingers on a trackpad) to move, the mouse wheel or a pinch to zoom around the pointer,
  right-click or long press for a menu. Knows nothing about
  families; lib/domain/tree.ts places the nodes and the page draws each one (`node`, often a
  TreeNode). Around the drawing: hints and a minimap on desktop, zoom buttons on a phone,
  and an optional notice. The page can call fit(), focus(key) and zoomBy(factor) (bind:this).
  Lines are drawn by kind: `lineage` in the primary colour, `proposed` (a link not stored yet)
  dashed in the accent colour.
  Design: _design/a-oversikt/05-slektstre.html ".canvas".
-->
<script lang="ts" generics="T extends { key: string; x: number; y: number }">
  import type { Component, Snippet } from 'svelte';
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import Scan from '@lucide/svelte/icons/scan';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { SWIPE_MS, wheelIntent } from './wheel.ts';

  let {
    items,
    links,
    width,
    height,
    nodeWidth,
    nodeHeight,
    label,
    resetKey,
    focusKey,
    accentKey,
    zoom = $bindable(1),
    hints = [],
    minimap = true,
    node,
    onmenu,
    notice
  }: {
    items: readonly T[];
    links: readonly { d: string; kind: string }[];
    /** Size of the whole drawing before zoom. */
    width: number;
    height: number;
    nodeWidth: number;
    nodeHeight: number;
    label: string;
    /** When this changes (another person or view), the view is fitted again. */
    resetKey: string;
    /** Kept in view when the drawing is too big to fit: one node, or several (all of them,
     *  when the zoom allows). */
    focusKey?: string | readonly string[];
    /** Marked in the minimap (the person in the middle). */
    accentKey?: string;
    /** The zoom level, for a "95 %" label. */
    zoom?: number;
    /** How to use the canvas, along the bottom on desktop. */
    hints?: readonly { icon: Component; text: string }[];
    minimap?: boolean;
    node: Snippet<[T]>;
    /** Right-click, long press or the context-menu key on a node, at that point on screen. */
    onmenu?: (key: string, at: { x: number; y: number }) => void;
    /** A card in the top corner, e.g. «Ingen relasjoner ennå». */
    notice?: Snippet;
  } = $props();

  const MIN_ZOOM = 0.3;
  const MAX_ZOOM = 2;
  /** Zoom per pixel of wheel delta, and the most one event counts (a notch is about 100). */
  const WHEEL_ZOOM = 0.004;
  const WHEEL_CAP = 40;
  const LONG_PRESS_MS = 500;
  const MOVE_SLOP = 8;

  let canvas: HTMLDivElement;
  let cw = $state(0);
  let ch = $state(0);
  let x = $state(0);
  let y = $state(0);
  let panning = $state(false);

  const clamp = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

  /** Zoom by a factor around a point in the canvas (its middle by default). */
  export function zoomBy(factor: number, cx?: number, cy?: number) {
    const px = cx ?? canvas.clientWidth / 2;
    const py = cy ?? canvas.clientHeight / 2;
    const next = clamp(zoom * factor);
    x = px - (px - x) * (next / zoom);
    y = py - (py - y) * (next / zoom);
    zoom = next;
  }

  /** The whole drawing in view, at most at 100 %. */
  export function fit() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h || !width || !height) return;
    zoom = clamp(Math.min(1, (w / width) * 0.96, (h / height) * 0.96));
    x = (w - width * zoom) / 2;
    y = Math.max(0, (h - height * zoom) / 2);
  }

  /** The box around some nodes, in drawing pixels. */
  function boxOf(key: string | readonly string[]) {
    const keys = typeof key === 'string' ? [key] : key;
    const found = items.filter((i) => keys.includes(i.key));
    if (!found.length) return null;
    const left = Math.min(...found.map((i) => i.x));
    const top = Math.min(...found.map((i) => i.y));
    const right = Math.max(...found.map((i) => i.x)) + nodeWidth;
    const bottom = Math.max(...found.map((i) => i.y)) + nodeHeight;
    return { left, top, width: right - left, height: bottom - top };
  }

  /** Moves a node (or the middle of several) to the middle of the canvas, keeping the zoom. */
  export function focus(key: string | readonly string[]) {
    const box = boxOf(key);
    if (!box) return;
    x = canvas.clientWidth / 2 - (box.left + box.width / 2) * zoom;
    y = canvas.clientHeight / 2 - (box.top + box.height / 2) * zoom;
  }

  /**
   * Fits when that is readable; otherwise a comfortable zoom around the focused node, or a
   * little smaller when several focused nodes need it to be seen together.
   */
  function reset() {
    fit();
    const box = focusKey ? boxOf(focusKey) : null;
    if (zoom < 0.6 && focusKey && box) {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const together = Math.min((w / box.width) * 0.92, (h / box.height) * 0.92);
      zoom = Math.max(zoom, Math.min(w < 600 ? 0.7 : 0.8, together));
      focus(focusKey);
    }
  }

  // A new person, view or depth: start from a fresh view, once the drawing is there and the
  // canvas has a size (in a sheet that is opening, it has none at first).
  let lastReset = '';
  $effect(() => {
    if (!items.length || !cw || !ch || resetKey === lastReset) return;
    lastReset = resetKey;
    reset();
  });

  // Pointers: one drags the drawing, two pinch; a still press on a node opens the menu.
  // Bookkeeping for the gesture in progress, not state anything renders from.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const pointers = new Map<number, { x: number; y: number }>();
  let drag: { x: number; y: number } | null = null;
  let pinch: { distance: number; zoom: number } | null = null;
  let press: { timer: ReturnType<typeof setTimeout>; x: number; y: number } | null = null;
  let pressedAt = 0;

  const keyAt = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLElement>('[data-key]')?.dataset.key : undefined;

  function cancelPress() {
    if (press) clearTimeout(press.timer);
    press = null;
  }

  function distance() {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  // Hints, minimap and zoom buttons sit on the canvas but are not part of the drawing.
  const onChrome = (target: EventTarget | null) =>
    target instanceof Element && target.closest('.chrome') !== null;

  function onpointerdown(event: PointerEvent) {
    if (onChrome(event.target)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      cancelPress();
      drag = null;
      pinch = { distance: distance(), zoom };
      return;
    }
    const key = keyAt(event.target);
    if (key) {
      if (event.pointerType !== 'mouse' && onmenu) {
        const at = { x: event.clientX, y: event.clientY };
        press = {
          ...at,
          timer: setTimeout(() => {
            press = null;
            pressedAt = Date.now();
            onmenu(key, at);
          }, LONG_PRESS_MS)
        };
      }
      return;
    }
    if (event.button !== 0) return;
    drag = { x: event.clientX - x, y: event.clientY - y };
    panning = true;
    canvas.setPointerCapture(event.pointerId);
  }

  function onpointermove(event: PointerEvent) {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_SLOP) {
      cancelPress();
    }
    if (pinch && pointers.size === 2) {
      const rect = canvas.getBoundingClientRect();
      const [a, b] = [...pointers.values()];
      const factor = (pinch.zoom * (distance() / pinch.distance)) / zoom;
      zoomBy(factor, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
    } else if (drag) {
      x = event.clientX - drag.x;
      y = event.clientY - drag.y;
    }
  }

  function onpointerup(event: PointerEvent) {
    pointers.delete(event.pointerId);
    cancelPress();
    if (pointers.size < 2) pinch = null;
    if (!pointers.size) {
      drag = null;
      panning = false;
    }
  }

  // A long press is followed by a click (and on some phones a contextmenu): not twice.
  function onclickcapture(event: MouseEvent) {
    if (Date.now() - pressedAt < 700) {
      event.stopPropagation();
      event.preventDefault();
    }
  }

  function oncontextmenu(event: MouseEvent) {
    const key = keyAt(event.target);
    if (!key || !onmenu) return;
    event.preventDefault();
    if (Date.now() - pressedAt < 700) return;
    onmenu(key, { x: event.clientX, y: event.clientY });
  }

  function onkeydown(event: KeyboardEvent) {
    const key = keyAt(event.target);
    if (key && onmenu && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
      event.preventDefault();
      const rect = (event.target as HTMLElement).getBoundingClientRect();
      onmenu(key, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
      return;
    }
    if (event.target !== canvas) return;
    const step = 48;
    const moves: Record<string, () => void> = {
      '+': () => zoomBy(1.15),
      '=': () => zoomBy(1.15),
      '-': () => zoomBy(1 / 1.15),
      '0': fit,
      ArrowLeft: () => (x += step),
      ArrowRight: () => (x -= step),
      ArrowUp: () => (y += step),
      ArrowDown: () => (y -= step)
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      move();
    }
  }

  // The mouse wheel (and a trackpad pinch, or Ctrl + scroll) zooms around the pointer; two
  // fingers on a trackpad move the drawing (lib/ui/wheel.ts tells them apart). Not passive,
  // so the page itself does not scroll or zoom.
  let swipedAt = -Infinity;
  $effect(() => {
    const onwheel = (event: WheelEvent) => {
      event.preventDefault();
      // Lines and pages become pixels, so every device speaks the same unit.
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
      const swiping = event.timeStamp - swipedAt < SWIPE_MS;
      if (wheelIntent(event, swiping) === 'zoom') {
        // A pinch sends many small deltas, a wheel notch one big one (about 100): the zoom
        // follows the delta, and a notch is capped near one button step.
        const delta = Math.max(-WHEEL_CAP, Math.min(WHEEL_CAP, event.deltaY * unit));
        const rect = canvas.getBoundingClientRect();
        zoomBy(Math.exp(-delta * WHEEL_ZOOM), event.clientX - rect.left, event.clientY - rect.top);
      } else {
        swipedAt = event.timeStamp;
        // Shift + wheel: the wheel's turn moves sideways
        const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
        const dy = event.shiftKey && !event.deltaX ? 0 : event.deltaY;
        x -= dx * unit;
        y -= dy * unit;
      }
    };
    canvas.addEventListener('wheel', onwheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onwheel);
  });

  // Minimap: the whole drawing small, with the visible part outlined. Press or drag on it
  // to look there.
  let mini = $state<SVGSVGElement>();
  let miniDrag = false;
  function lookAt(event: PointerEvent) {
    const matrix = mini?.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    x = cw / 2 - point.x * zoom;
    y = ch / 2 - point.y * zoom;
  }
  function onminidown(event: PointerEvent) {
    miniDrag = true;
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    lookAt(event);
  }
  function onminimove(event: PointerEvent) {
    if (miniDrag) lookAt(event);
  }
  function onminiup() {
    miniDrag = false;
  }
</script>

<!-- The canvas is a widget of its own: arrow keys pan, + and - zoom, and nodes inside are buttons. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  bind:this={canvas}
  bind:clientWidth={cw}
  bind:clientHeight={ch}
  class="canvas"
  class:panning
  role="group"
  aria-label={label}
  tabindex="0"
  {onpointerdown}
  {onpointermove}
  {onpointerup}
  onpointercancel={onpointerup}
  {onclickcapture}
  {oncontextmenu}
  {onkeydown}
>
  <div
    class="stage"
    style:width="{width}px"
    style:height="{height}px"
    style:transform="translate({x}px, {y}px) scale({zoom})"
  >
    <svg class="links" {width} {height} viewBox="0 0 {width} {height}" aria-hidden="true">
      {#each links as link, i (i)}
        <path d={link.d} class={link.kind} />
      {/each}
    </svg>
    {#each items as item (item.key)}
      <div
        class="item"
        data-key={item.key}
        style:left="{item.x}px"
        style:top="{item.y}px"
        style:width="{nodeWidth}px"
        style:height="{nodeHeight}px"
      >
        {@render node(item)}
      </div>
    {/each}
  </div>
  {#if notice}<div class="chrome notice">{@render notice()}</div>{/if}
  {#if hints.length}
    <p class="chrome hints">
      {#each hints as hint (hint.text)}<span><hint.icon />{hint.text}</span>{/each}
    </p>
  {/if}
  {#if minimap && items.length > 1}
    <div class="chrome minimap">
      <svg
        bind:this={mini}
        viewBox="0 0 {width} {height}"
        role="img"
        aria-label={t('ui.overview')}
        onpointerdown={onminidown}
        onpointermove={onminimove}
        onpointerup={onminiup}
        onpointercancel={onminiup}
      >
        {#each items as item (item.key)}
          <rect
            class:accent={item.key === accentKey}
            x={item.x}
            y={item.y}
            width={nodeWidth}
            height={nodeHeight}
            rx="12"
          />
        {/each}
        <rect
          class="view"
          x={-x / zoom}
          y={-y / zoom}
          width={cw / zoom}
          height={ch / zoom}
          rx="16"
        />
      </svg>
    </div>
  {/if}
  <div class="chrome zoom">
    <button type="button" aria-label={t('ui.zoomIn')} onclick={() => zoomBy(1.15)}><Plus /></button>
    <button type="button" aria-label={t('ui.zoomOut')} onclick={() => zoomBy(1 / 1.15)}>
      <Minus />
    </button>
    <button type="button" aria-label={t('ui.fit')} onclick={fit}><Scan /></button>
  </div>
</div>

<style>
  .canvas {
    position: relative;
    overflow: hidden;
    min-height: 0;
    background-color: var(--bg);
    background-image: radial-gradient(
      color-mix(in sRGB, var(--text-3) 35%, transparent) 1px,
      transparent 1.2px
    );
    background-size: 22px 22px;
    cursor: grab;
    touch-action: none;
    user-select: none;
  }

  .canvas:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }

  .canvas.panning {
    cursor: grabbing;
  }

  .stage {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
  }

  .links {
    position: absolute;
    inset: 0;
    overflow: visible;
  }

  .links path {
    fill: none;
    stroke: var(--border-strong);
    stroke-width: 1.6;
  }

  .links .partner {
    stroke-width: 2.4;
  }

  .links .ghost {
    stroke-dasharray: 4 4;
  }

  .links .lineage {
    stroke: var(--primary);
    stroke-width: 2.6;
  }

  /* Whose children are whose: one person's lines up and down, over the shared row line */
  .links .family {
    stroke: var(--text);
    stroke-width: 2.2;
  }

  .links .proposed {
    stroke: var(--accent);
    stroke-width: 2.6;
    stroke-dasharray: 7 5;
    stroke-linecap: round;
  }

  .item {
    position: absolute;
  }

  .chrome {
    position: absolute;
    border: var(--hairline) solid var(--border);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
    cursor: auto;
  }

  .notice {
    top: var(--s4);
    left: var(--s4);
    max-width: 22rem;
    padding: var(--s3) var(--s4);
    border-radius: var(--radius-lg);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .hints {
    bottom: var(--s4);
    left: var(--s4);
    display: flex;
    gap: var(--s4);
    padding: 7px 12px;
    border-radius: var(--radius-full);
    color: var(--text-2);
    font-size: var(--t-xs);
  }

  .hints span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .hints :global(svg) {
    width: 14px;
    height: 14px;
    color: var(--text-3);
  }

  .minimap {
    right: var(--s4);
    bottom: var(--s4);
    width: 168px;
    height: 96px;
    padding: var(--s2);
    border-radius: var(--radius-md);
  }

  .minimap svg {
    width: 100%;
    height: 100%;
    cursor: pointer;
    touch-action: none;
  }

  .minimap rect {
    fill: var(--border-strong);
  }

  .minimap rect.accent {
    fill: var(--accent);
  }

  .minimap rect.view {
    fill: color-mix(in sRGB, var(--primary) 10%, transparent);
    stroke: var(--primary);
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
  }

  .zoom {
    display: none;
  }

  .zoom button {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    color: var(--text-2);
  }

  .zoom button + button {
    border-top: var(--hairline) solid var(--border);
  }

  .zoom :global(svg) {
    width: var(--icon);
    height: var(--icon);
  }

  @media (width <= 767px) {
    .hints,
    .minimap {
      display: none;
    }

    .zoom {
      top: var(--s3);
      right: var(--s3);
      display: flex;
      flex-direction: column;
      border-radius: var(--radius-md);
    }

    .notice {
      top: var(--s3);
      right: calc(40px + 2 * var(--s3));
      left: var(--s3);
    }
  }
</style>
