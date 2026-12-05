<!--
  Shows the toasts from ./toast.svelte.ts. Rendered once, in the layout. Lives in the top layer
  (a manual popover), so it shows and can be used above an open Sheet as well.
  Above the bottom bar on a phone, bottom right on larger screens. Hovering pauses the timer.
-->
<script lang="ts">
  import { flip } from 'svelte/animate';
  import { fly } from 'svelte/transition';
  import X from '@lucide/svelte/icons/x';
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import CircleAlert from '@lucide/svelte/icons/circle-alert';
  import { dismissToast, toasts, type Toast } from './toast.svelte.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let region: HTMLDivElement;
  let paused = $state(false);

  // Re-show the popover for each new toast, so it sits above whatever opened last (a Sheet).
  // Hidden again once the last toast has faded out.
  let shown = 0;
  $effect(() => {
    const count = toasts.list.length;
    const open = region.matches(':popover-open');
    if (count > shown) {
      if (open) region.hidePopover();
      region.showPopover();
    }
    shown = count;
    if (count > 0 || !open) return;
    const later = setTimeout(() => {
      if (toasts.list.length === 0 && region.matches(':popover-open')) region.hidePopover();
    }, 250);
    return () => clearTimeout(later);
  });

  // One timer per toast; paused while the pointer or focus is on the region.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- timer bookkeeping, not shown state
  const timers = new Map<number, { left: number; started: number; handle?: number }>();

  function schedule(item: Toast) {
    const timer = timers.get(item.id) ?? { left: item.duration, started: 0 };
    timer.started = Date.now();
    timer.handle = window.setTimeout(() => {
      timers.delete(item.id);
      dismissToast(item.id);
    }, timer.left);
    timers.set(item.id, timer);
  }

  $effect(() => {
    const ids = new Set(toasts.list.map((item) => item.id));
    for (const [id, timer] of timers) {
      if (!ids.has(id)) {
        clearTimeout(timer.handle);
        timers.delete(id);
      }
    }
    if (paused) return;
    for (const item of toasts.list) if (!timers.get(item.id)?.handle) schedule(item);
  });

  function pause() {
    paused = true;
    for (const timer of timers.values()) {
      clearTimeout(timer.handle);
      timer.left -= Date.now() - timer.started;
      timer.handle = undefined;
    }
  }

  function resume() {
    paused = false;
  }

  function run(item: Toast) {
    item.action?.run();
    dismissToast(item.id);
  }
</script>

<div
  class="toaster"
  popover="manual"
  bind:this={region}
  role="region"
  aria-label={t('ui.notifications')}
  onpointerenter={pause}
  onpointerleave={resume}
  onfocusin={pause}
  onfocusout={resume}
>
  {#each toasts.list as item (item.id)}
    <div
      class="toast {item.tone}"
      role={item.tone === 'bad' ? 'alert' : 'status'}
      animate:flip={{ duration: 180 }}
      transition:fly={{ y: 12, duration: 180 }}
    >
      {#if item.tone === 'ok'}<CircleCheck />{:else if item.tone === 'bad'}<CircleAlert />{/if}
      <p>{item.message}</p>
      {#if item.action}
        <button type="button" class="action" onclick={() => run(item)}>{item.action.label}</button>
      {/if}
      <button
        type="button"
        class="close"
        aria-label={t('ui.close')}
        onclick={() => dismissToast(item.id)}
      >
        <X />
      </button>
    </div>
  {/each}
</div>

<style>
  .toaster {
    position: fixed;
    inset: auto var(--s6) var(--s6) auto;
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    width: min(var(--toast-w), calc(100vw - var(--s8)));
    margin: 0;
    padding: 0;
    overflow: visible;
    border: 0;
    background: transparent;
    color: inherit;
  }

  .toast {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--s2) var(--s2) var(--s4);
    border-radius: var(--radius-lg);
    background: var(--text);
    color: var(--bg);
    box-shadow: var(--shadow-lg);
    font-size: var(--t-sm);
  }

  .toast.ok > :global(.lucide) {
    color: var(--ok-subtle);
  }

  .toast.bad {
    background: var(--bad);
    color: var(--on-bad);
  }

  p {
    flex: 1;
    min-width: 0;
    padding: var(--s1) 0;
  }

  .action {
    min-height: var(--control-h-sm);
    padding: 0 var(--s2);
    border-radius: var(--radius-sm);
    font-weight: 650;
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .close {
    display: grid;
    place-items: center;
    width: var(--control-h-sm);
    height: var(--control-h-sm);
    border-radius: var(--radius-sm);
    opacity: 0.7;
  }

  .close:hover,
  .action:hover {
    opacity: 1;
    background: color-mix(in sRGB, currentColor 14%, transparent);
  }

  @media (width <= 767px) {
    .toaster {
      inset: auto var(--s3) calc(var(--bottomnav-h) + env(safe-area-inset-bottom) + var(--s3));
      width: auto;
    }
  }
</style>
