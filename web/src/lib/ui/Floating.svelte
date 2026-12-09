<!--
  A box that floats next to a place on the screen: the «@» list at the caret in the composer.
  In the top layer, so a Sheet never clips it, and inside what can be seen: above a phone's
  keyboard (visualViewport), and over the place when there is not room enough under it. Its
  height is capped and the rest scrolls. It follows the place while things move (a scroll, the
  keyboard opening, the content changing). It never takes focus; opening and closing are the
  caller's (`element` is there to tell a press inside from one outside).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { placeInView, visibleArea, type Box } from './position.ts';

  let {
    open,
    anchor,
    width,
    maxHeight = 264,
    element = $bindable(),
    children
  }: {
    open: boolean;
    /** Where it belongs, in client coordinates; asked again whenever something moves. */
    anchor: () => Box | null;
    /** Width in px, at most what can be seen. */
    width: number;
    maxHeight?: number;
    element?: HTMLDivElement;
    children: Snippet;
  } = $props();

  let style = $state('');

  function place() {
    const at = anchor();
    if (!element || !at) return;
    const w = Math.min(width, visibleArea().width - 16);
    const spot = placeInView(at, { width: w, height: Math.min(element.scrollHeight, maxHeight) });
    style = `top:${spot.top}px;left:${spot.left}px;width:${w}px;max-height:${Math.min(maxHeight, spot.maxHeight)}px`;
  }

  $effect(() => {
    const box = element;
    if (!box) return;
    if (!open) {
      if (box.matches(':popover-open')) box.hidePopover();
      return;
    }
    if (!box.matches(':popover-open')) box.showPopover();
    place();
    // Frame by frame while the place moves (a Sheet sliding in, the keyboard opening), until
    // it has stood still for a few frames
    let raf = 0;
    let still = 0;
    let last = '';
    const tick = () => {
      const at = anchor();
      const view = visibleArea();
      const now = at ? `${at.top},${at.left},${view.top},${view.height},${box.scrollHeight}` : '';
      if (now !== last) {
        last = now;
        still = 0;
        place();
      } else still++;
      raf = still < 10 ? requestAnimationFrame(tick) : 0;
    };
    const follow = () => {
      still = 0;
      if (!raf) raf = requestAnimationFrame(tick);
    };
    follow();
    const view = window.visualViewport;
    const resized = new ResizeObserver(follow);
    resized.observe(box);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    view?.addEventListener('resize', follow);
    view?.addEventListener('scroll', follow);
    return () => {
      cancelAnimationFrame(raf);
      resized.disconnect();
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
      view?.removeEventListener('resize', follow);
      view?.removeEventListener('scroll', follow);
    };
  });
</script>

<div bind:this={element} class="floating" popover="manual" {style}>
  {@render children()}
</div>

<style>
  .floating {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 4px;
    overflow: auto;
    overscroll-behavior: contain;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-lg);
  }
</style>
