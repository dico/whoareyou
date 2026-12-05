<!--
  A handle on the edge of a sidebar or panel: drag it to make the panel wider or narrower.
  Double-click goes back to the default width, and with focus the arrow keys move it.
  The width is kept in localStorage per `storageKey` ('way2-width:<key>'). Shown from
  tablet or desktop width only (`from`). The parent must be positioned.
-->
<script lang="ts">
  import { untrack } from 'svelte';

  let {
    width = $bindable(),
    initial,
    min,
    max,
    edge = 'right',
    from = 'desktop',
    label,
    storageKey
  }: {
    width: number;
    /** The default width, for double-click. */
    initial: number;
    min: number;
    max: number;
    /** Which edge of the panel the handle sits on: a menu on the left has it on the right. */
    edge?: 'left' | 'right';
    from?: 'tablet' | 'desktop';
    label: string;
    storageKey: string;
  } = $props();

  const key = $derived(`way2-width:${storageKey}`);
  const STEP = 16;
  const clamp = (w: number) => Math.round(Math.min(max, Math.max(min, w)));

  // The saved width, once.
  untrack(() => {
    const saved = Number(localStorage.getItem(key));
    if (saved) width = clamp(saved);
  });

  function save(w: number) {
    width = clamp(w);
    if (width === initial) localStorage.removeItem(key);
    else localStorage.setItem(key, String(width));
  }

  let drag: { x: number; width: number } | null = null;
  let dragging = $state(false);
  const direction = $derived(edge === 'right' ? 1 : -1);

  function onpointerdown(event: PointerEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag = { x: event.clientX, width };
    dragging = true;
  }

  function onpointermove(event: PointerEvent) {
    if (drag) width = clamp(drag.width + (event.clientX - drag.x) * direction);
  }

  function onpointerup() {
    if (!drag) return;
    drag = null;
    dragging = false;
    save(width);
  }

  // While dragging, the whole page shows the resize cursor and no text gets selected.
  $effect(() => {
    document.body.classList.toggle('resizing', dragging);
    return () => document.body.classList.remove('resizing');
  });

  function onkeydown(event: KeyboardEvent) {
    const moves: Record<string, number> = {
      ArrowLeft: width - STEP * direction,
      ArrowRight: width + STEP * direction,
      Home: min,
      End: max,
      Enter: initial
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    save(next);
  }
</script>

<!-- A focusable separator is a splitter widget (WAI-ARIA), which Svelte does not know. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="handle {edge} {from}"
  class:dragging
  role="separator"
  aria-orientation="vertical"
  aria-label={label}
  aria-valuenow={width}
  aria-valuemin={min}
  aria-valuemax={max}
  tabindex="0"
  title={label}
  {onpointerdown}
  {onpointermove}
  {onpointerup}
  onpointercancel={onpointerup}
  ondblclick={() => save(initial)}
  {onkeydown}
></div>

<style>
  .handle {
    position: absolute;
    top: 0;
    bottom: 0;
    z-index: 3;
    width: 8px;
    cursor: col-resize;
    touch-action: none;
  }

  .handle.right {
    right: 0;
  }

  .handle.left {
    left: 0;
  }

  .handle::after {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: transparent;
    content: '';
    transition: background var(--fast) var(--ease);
  }

  .right::after {
    right: 0;
  }

  .left::after {
    left: 0;
  }

  .handle:hover::after,
  .handle:focus-visible::after,
  .handle.dragging::after {
    background: var(--primary);
  }

  .handle:focus-visible {
    outline: none;
  }

  :global(body.resizing) {
    cursor: col-resize;
    user-select: none;
  }

  @media (width <= 1099px) {
    .desktop {
      display: none;
    }
  }

  @media (width <= 767px) {
    .tablet {
      display: none;
    }
  }
</style>
