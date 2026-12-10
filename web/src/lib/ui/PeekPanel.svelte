<!--
  A quick look at something without leaving the page (PersonPeek is the first). On a computer
  a panel at the right, over the page but leaving it usable beside it; on a phone a sheet from
  the bottom over the dimmed page. It lies in the top layer (a manual popover), so it is above
  the app's bars, while a Sheet opened from it (the photo viewer) comes above it. A bar on top
  has a way back (when there is one), what it is and ×. Escape closes it, unless a sheet or
  menu above it takes the key first; so does a press on the dimmed page (phone). Its left edge
  can be dragged wider or narrower (ResizeHandle, from tablet width), and the width is kept
  for every quick look alike.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import X from '@lucide/svelte/icons/x';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import IconButton from './IconButton.svelte';
  import ResizeHandle from './ResizeHandle.svelte';

  let {
    open,
    label,
    kicker,
    current = '',
    backLabel,
    onback,
    onclose,
    children
  }: {
    open: boolean;
    /** Accessible name of the panel. */
    label: string;
    /** Small text in the bar: what the panel is («Hurtigvisning»). */
    kicker: string;
    /** What is shown: each new one starts at the top, with focus in the panel. */
    current?: string;
    backLabel?: string;
    /** Shows the back arrow. */
    onback?: () => void;
    onclose: () => void;
    children: Snippet;
  } = $props();

  const WIDTH = 400;
  let width = $state(WIDTH);

  let root: HTMLDivElement;
  let panel: HTMLElement;
  let returnFocus: Element | null = null;

  $effect(() => {
    if (open && !root.matches(':popover-open')) {
      returnFocus = document.activeElement;
      root.showPopover();
    } else if (!open && root.matches(':popover-open')) {
      root.hidePopover();
      if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus();
      returnFocus = null;
    }
  });

  $effect(() => {
    if (!open || !current) return;
    panel.scrollTop = 0;
    panel.focus({ preventScroll: true });
  });

  function onkeydown(event: KeyboardEvent) {
    if (!open || event.key !== 'Escape' || event.defaultPrevented) return;
    if (document.querySelector('dialog:modal')) return;
    onclose();
  }

  function onclick(event: MouseEvent) {
    if (event.target === root) onclose();
  }
</script>

<svelte:window {onkeydown} />

<!-- The press outside is a touch shortcut; × and Escape do the same for everyone. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div bind:this={root} class="peek" popover="manual" style:--peek-w="{width}px" {onclick}>
  <ResizeHandle
    bind:width
    initial={WIDTH}
    min={320}
    max={720}
    edge="left"
    from="tablet"
    label={t('ui.resize')}
    storageKey="peek"
  />
  <section bind:this={panel} class="panel" tabindex="-1" aria-label={label}>
    <header class="bar">
      {#if onback}
        <IconButton icon={ArrowLeft} label={backLabel ?? t('ui.previous')} onclick={onback} />
      {/if}
      <span class="kicker">{kicker}</span>
      <IconButton icon={X} label={t('ui.close')} onclick={onclose} />
    </header>
    {@render children()}
  </section>
</div>

<style>
  .peek {
    inset: 0 0 0 auto;
    width: min(var(--peek-w), 100vw);
    height: 100dvh;
    max-height: none;
    margin: 0;
    padding: 0;
    overflow: visible;
    border: 0;
    background: transparent;
    color: var(--text);
  }

  .peek:popover-open {
    display: flex;
  }

  .panel {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s4);
    min-width: 0;
    padding: var(--s3) var(--s5) var(--s6);
    overflow: auto;
    overscroll-behavior: contain;
    border-left: var(--hairline) solid var(--border);
    background: var(--surface);
    box-shadow: var(--shadow-lg);
    outline: none;
    transition:
      opacity var(--base),
      transform var(--base);
  }

  @starting-style {
    .peek:popover-open .panel {
      opacity: 0;
      transform: translateX(16px);
    }
  }

  .bar {
    display: flex;
    align-items: center;
    gap: var(--s1);
    margin: 0 calc(-1 * var(--s2));
  }

  .kicker {
    flex: 1;
    padding-left: var(--s2);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  /* The title of what it shows (a person's name), in the display face */
  .panel :global(h2) {
    font-family: var(--font-display);
    font-size: var(--t-xl);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
    overflow-wrap: anywhere;
  }

  @media (width <= 767px) {
    .peek {
      inset: 0;
      width: 100%;
      height: 100%;
      background: var(--scrim);
    }

    .peek:popover-open {
      align-items: flex-end;
    }

    .panel {
      max-height: 88dvh;
      padding-bottom: calc(var(--s6) + env(safe-area-inset-bottom));
      border-left: 0;
      border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    }

    @starting-style {
      .peek:popover-open .panel {
        opacity: 1;
        transform: translateY(100%);
      }
    }
  }
</style>
