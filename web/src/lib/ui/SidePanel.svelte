<!--
  A panel beside a work surface, such as the selected person next to the family tree: a head,
  a row of actions and sections below. On a computer it can be dragged wider or narrower
  (`resize`), and the sections can adapt to its width with `@container panel (…)`. On a phone
  it is a sheet that peeks from the bottom with the head and actions showing; the grabber (or
  a swipe up) opens the rest. `cover` says how much of the surface the folded sheet hides, so a
  map can keep its pins above it.
  Design: _design/a-oversikt/05-slektstre.html ".insp".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import PanelRightClose from '@lucide/svelte/icons/panel-right-close';
  import PanelRightOpen from '@lucide/svelte/icons/panel-right-open';
  import X from '@lucide/svelte/icons/x';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import IconButton from './IconButton.svelte';
  import { PanelHidden } from './panel-hidden.svelte.ts';
  import ResizeHandle from './ResizeHandle.svelte';

  let {
    label,
    expanded = $bindable(false),
    cover = $bindable(0),
    resize,
    hideKey,
    hidden = $bindable(false),
    onclose,
    head,
    actions,
    children
  }: {
    label: string;
    /** Phone only: the whole panel, not just the head. */
    expanded?: boolean;
    /** Out: on a phone, the height in px the folded panel covers at the bottom; else 0. */
    cover?: number;
    /** Width in px, and where it is kept when dragged. */
    resize?: { storageKey: string; initial: number; min: number; max: number };
    /**
     * Computer only: a button hides the panel and leaves a thin strip to show it again. The
     * choice is kept per page under this key. A phone's sheet ignores it.
     */
    hideKey?: string;
    /** Out and in: hidden by the button. Set it to false to show the panel (a new pick). */
    hidden?: boolean;
    /** Shows a close button (not on a phone). */
    onclose?: () => void;
    head: Snippet;
    actions?: Snippet;
    children?: Snippet;
  } = $props();

  // svelte-ignore state_referenced_locally (the starting width; the handle changes it after)
  let width = $state(resize?.initial ?? 0);

  // svelte-ignore state_referenced_locally (the key is fixed for the panel's life)
  const keeper = hideKey ? new PanelHidden(hideKey) : null;
  if (keeper) hidden = keeper.hidden;
  function setHidden(value: boolean) {
    hidden = value;
    keeper?.set(value);
  }

  let panel: HTMLElement;
  // Measured while folded: opened, it covers the surface on purpose.
  $effect(() => {
    const phone = matchMedia('(width <= 767px)');
    const measure = () => {
      if (!phone.matches) cover = 0;
      else if (!expanded) cover = panel.offsetHeight;
    };
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    phone.addEventListener('change', measure);
    return () => {
      observer.disconnect();
      phone.removeEventListener('change', measure);
    };
  });

  // A swipe on the grabber opens or closes the sheet.
  let startY: number | null = null;
  function onpointerdown(event: PointerEvent) {
    startY = event.clientY;
  }
  function onpointerup(event: PointerEvent) {
    if (startY === null) return;
    const dy = event.clientY - startY;
    startY = null;
    if (dy < -24) expanded = true;
    else if (dy > 24) expanded = false;
  }
</script>

<aside
  bind:this={panel}
  class="panel"
  class:expanded
  class:folded={hideKey && hidden}
  aria-label={label}
  style:--panel-w={resize ? `${width}px` : undefined}
>
  {#if hideKey}
    <span class="reveal">
      <IconButton
        icon={PanelRightOpen}
        label={t('ui.showPanel')}
        size="sm"
        onclick={() => setHidden(false)}
      />
    </span>
  {/if}
  {#if resize}
    <ResizeHandle
      bind:width
      initial={resize.initial}
      min={resize.min}
      max={resize.max}
      edge="left"
      from="tablet"
      label={t('ui.resize')}
      storageKey={resize.storageKey}
    />
  {/if}
  <div class="inner">
    <button
      type="button"
      class="grabber"
      aria-expanded={expanded}
      aria-label={expanded ? t('ui.collapse') : t('ui.expand')}
      onclick={() => (expanded = !expanded)}
      {onpointerdown}
      {onpointerup}
    ></button>
    <div class="head">
      <div class="who">{@render head()}</div>
      {#if hideKey}
        <span class="close hide">
          <IconButton
            icon={PanelRightClose}
            label={t('ui.hidePanel')}
            onclick={() => setHidden(true)}
          />
        </span>
      {/if}
      {#if onclose}
        <span class="close"><IconButton icon={X} label={t('ui.close')} onclick={onclose} /></span>
      {/if}
    </div>
    {#if actions}<div class="actions">{@render actions()}</div>{/if}
    {#if children}<div class="body">{@render children()}</div>{/if}
  </div>
</aside>

<style>
  .panel {
    position: relative;
    display: flex;
    width: var(--panel-w, auto);
    min-height: 0;
    border-left: var(--hairline) solid var(--border);
    background: var(--surface);
  }

  .inner {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--s5);
    min-width: 0;
    overflow: auto;
    padding: var(--s5);
  }

  .grabber {
    display: none;
  }

  .head {
    display: flex;
    align-items: flex-start;
    gap: var(--s2);
  }

  .who {
    flex: 1;
    min-width: 0;
  }

  .close {
    margin: -6px -8px 0 0;
  }

  .hide {
    margin-right: 0;
  }

  .reveal {
    display: none;
  }

  /* Hidden (computer): only a thin strip with the button to show it */
  @media (width >= 768px) {
    .folded {
      width: auto;
      align-items: flex-start;
      padding: var(--s2);
    }

    .folded .inner,
    .folded :global(.handle) {
      display: none;
    }

    .folded .reveal {
      display: block;
    }
  }

  .actions {
    display: flex;
    gap: var(--s2);
  }

  .actions > :global(*) {
    flex: 1;
    min-width: 0;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: var(--s5);
    container: panel / inline-size;
  }

  @media (width <= 767px) {
    .hide {
      display: none;
    }

    .panel {
      position: absolute;
      right: 0;
      bottom: 0;
      left: 0;
      z-index: 2;
      width: auto;
      max-height: 75%;
      border-left: 0;
      border-radius: var(--radius-xl) var(--radius-xl) 0 0;
      box-shadow: var(--shadow-lg);
    }

    .inner {
      gap: var(--s3);
      overflow: hidden;
      padding: var(--s1) var(--s4) var(--s4);
    }

    .expanded .inner {
      overflow: auto;
    }

    .grabber {
      display: block;
      flex-shrink: 0;
      align-self: center;
      width: 64px;
      height: 20px;
      touch-action: none;
    }

    .grabber::before {
      display: block;
      width: 40px;
      height: 5px;
      margin: 0 auto;
      border-radius: 3px;
      background: var(--border-strong);
      content: '';
    }

    .close {
      display: none;
    }

    .body {
      display: none;
    }

    .expanded .body {
      display: flex;
    }
  }
</style>
