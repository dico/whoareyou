<!--
  A box that opens under a button and stays open while you work in it: the filter in a table
  column, the column chooser. Unlike Menu it closes only on Escape, a press outside, or
  `close()` from its content. On a phone the same content shows in a Sheet.
-->
<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import type { PopoverTrigger } from './menu.ts';
  import Sheet from './Sheet.svelte';
  import { placeBelow } from './position.ts';

  let {
    label,
    align = 'start',
    open = $bindable(false),
    width,
    onclose,
    trigger,
    children
  }: {
    /** Accessible name, and the title of the sheet on a phone. */
    label: string;
    align?: 'start' | 'end';
    open?: boolean;
    /** Width of the box, e.g. '18rem'. */
    width?: string;
    onclose?: () => void;
    trigger: Snippet<[PopoverTrigger]>;
    children: Snippet<[{ close: () => void }]>;
  } = $props();

  const uid = $props.id();
  let box = $state<HTMLDivElement>();
  let anchor: HTMLElement | null = null;
  let floating = $state(false);
  let sheetOpen = $state(false);
  let style = $state('');
  const phone = () => matchMedia('(width <= 767px)').matches;

  function place() {
    if (!box || !anchor) return;
    const rect = box.getBoundingClientRect();
    const spot = placeBelow(
      anchor.getBoundingClientRect(),
      rect,
      { width: innerWidth, height: innerHeight },
      align
    );
    style = `top:${spot.top}px;left:${spot.left}px;max-height:${spot.maxHeight}px`;
  }

  async function show() {
    if (phone()) {
      sheetOpen = true;
      return;
    }
    floating = true;
    await tick();
    box?.showPopover();
    place();
    // The first field or button inside, so typing filters at once.
    box?.querySelector<HTMLElement>('input, button, [tabindex="0"]')?.focus();
  }

  function close(restoreFocus = true) {
    if (floating) box?.hidePopover();
    const was = floating || sheetOpen;
    floating = false;
    sheetOpen = false;
    open = false;
    if (was) onclose?.();
    if (restoreFocus) anchor?.focus();
  }

  // Opened from outside (bind:open)
  $effect(() => {
    if (open && !floating && !sheetOpen) void show();
    else if (!open && (floating || sheetOpen)) close(false);
  });

  function toggle(event: MouseEvent) {
    anchor = event.currentTarget as HTMLElement;
    if (floating || sheetOpen) close();
    else open = true;
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  // Close on a press outside and when the page or the table scrolls under it; follow the
  // content when it grows (a search narrows the list).
  $effect(() => {
    if (!floating || !box) return;
    const el = box;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!el.contains(target) && !anchor?.contains(target)) close(false);
    };
    const away = (event: Event) => {
      if (!el.contains(event.target as Node)) close(false);
    };
    const shut = () => close(false);
    // Escape also when what had focus inside went away (an item that moved)
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    const resize = new ResizeObserver(place);
    resize.observe(el);
    document.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', away, true);
    window.addEventListener('resize', shut);
    return () => {
      resize.disconnect();
      document.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', away, true);
      window.removeEventListener('resize', shut);
    };
  });
</script>

{@render trigger({
  'aria-haspopup': 'dialog',
  'aria-expanded': floating || sheetOpen,
  'aria-controls': `${uid}-pop`,
  onclick: toggle
})}

<div
  bind:this={box}
  id="{uid}-pop"
  class="popover"
  popover="manual"
  role="dialog"
  tabindex="-1"
  aria-label={label}
  style:width
  {style}
  {onkeydown}
>
  {#if floating}{@render children({ close })}{/if}
</div>

<Sheet bind:open={sheetOpen} title={label} onclose={() => close(false)}>
  {#if sheetOpen}{@render children({ close })}{/if}
</Sheet>

<style>
  .popover {
    position: fixed;
    inset: auto;
    min-width: var(--menu-w);
    max-width: calc(100vw - var(--s4));
    margin: 0;
    padding: var(--s3);
    overflow: auto;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-lg);
    font-size: var(--t-sm);
  }
</style>
