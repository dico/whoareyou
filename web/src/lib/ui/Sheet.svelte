<!--
  The one sheet for every dialog (docs/conventions.md, Frontend): slides up from the bottom on a phone, a centred
  dialog on larger screens. Built on <dialog>, so focus stays inside, Escape closes, and the
  page behind is inert. Only one sheet is open at a time: opening one closes the one before,
  except a sheet inside the open one (the photo viewer of a post shown in a sheet), which
  stacks on it until it closes.
  On a phone it can be dragged down to close, or it fills the screen (`full`, for writing).
  `remove` is an edit sheet's «Slett …»: one red button at the left of the footer, with
  Avbryt/Lagre on the right (docs/design.md §5); on a phone it gets a row of its own.
  Design: _design/a-oversikt app.css ".sheet".
-->
<script lang="ts" module>
  /** The sheet on top, and the one it was opened inside (a photo in a post in a sheet). */
  type Open = { shut: () => void; dialog: HTMLDialogElement; under: Open | null };
  let active: Open | null = null;
</script>

<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import Trash from '@lucide/svelte/icons/trash-2';
  import X from '@lucide/svelte/icons/x';
  import Button from './Button.svelte';
  import IconButton from './IconButton.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let {
    open = $bindable(false),
    title,
    description,
    size = 'md',
    full = false,
    onclose,
    beforeClose,
    action,
    footer,
    remove,
    children
  }: {
    open: boolean;
    title: string;
    description?: string;
    /** `photo`: the whole screen, black in both themes (PhotoViewer). */
    size?: 'md' | 'lg' | 'photo';
    /** On a phone: the whole screen instead of a sheet from the bottom (room to write). */
    full?: boolean;
    onclose?: () => void;
    /** Asked when someone closes it (×, Escape, backdrop, dragging); false keeps it open. */
    beforeClose?: () => boolean | Promise<boolean>;
    /** In the header, before ×: where the phone's keyboard cannot cover the main button. */
    action?: Snippet;
    /** Buttons at the bottom, kept in view while the content scrolls. */
    footer?: Snippet;
    /** «Slett …» at the left of the footer, red. Left out for something new. */
    remove?: {
      label: string;
      onclick: () => void;
      loading?: boolean;
      disabled?: boolean;
      /** Another icon than the bin (Unlink for «Stopp deling»). */
      icon?: Component;
    };
    children: Snippet;
  } = $props();

  const uid = $props.id();
  let dialog: HTMLDialogElement;
  let panel: HTMLDivElement;
  let returnFocus: Element | null = null;
  let drag = $state(0);

  // Another sheet opening closes this one without asking.
  function shut() {
    open = false;
  }

  let asking = false;
  async function close() {
    if (beforeClose) {
      if (asking) return;
      asking = true;
      try {
        if (!(await beforeClose())) return;
      } finally {
        asking = false;
      }
    }
    open = false;
  }

  // Escape: ask first, when there is something to ask
  function oncancel(event: Event) {
    if (!beforeClose) return;
    event.preventDefault();
    void close();
  }

  $effect(() => {
    if (open && !dialog.open) {
      // A sheet inside the open one stacks on it (closing the outer one would hide this one);
      // any other closes all that are open.
      const nested = active !== null && active.dialog.contains(dialog);
      if (!nested) {
        for (let s = active; s; s = s.under) if (s.shut !== shut) s.shut();
      }
      returnFocus = document.activeElement;
      dialog.showModal();
      active = { shut, dialog, under: nested ? active : null };
      // Focus the panel, not the close button, unless the content asks for a field.
      if (!panel.querySelector('[autofocus]')) panel.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  });

  // A full-screen sheet on a phone fits the part of the screen that can be seen: with the
  // keyboard up that is only what is above it (visualViewport), and iOS pushes the page up to
  // show the caret. Sized to the whole screen, the top of the sheet then went up under the
  // status bar, and the top of a long text could not be reached.
  $effect(() => {
    const view = window.visualViewport;
    if (!open || !full || !view) return;
    const fit = () => {
      dialog.style.setProperty('--seen-top', `${view.offsetTop}px`);
      dialog.style.setProperty('--seen-height', `${view.height}px`);
      // The keyboard is up: the room kept for the home bar is under it
      dialog.toggleAttribute('data-keyboard', view.height < innerHeight * 0.85);
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => {
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
      dialog.style.removeProperty('--seen-top');
      dialog.style.removeProperty('--seen-height');
      dialog.removeAttribute('data-keyboard');
    };
  });

  function onDialogClose() {
    if (active?.shut === shut) active = active.under;
    open = false;
    drag = 0;
    onclose?.();
    if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus();
    returnFocus = null;
  }

  // A click on the backdrop closes. Both ends of the click must be outside the panel,
  // so selecting text and releasing outside does not.
  let downOnBackdrop = false;
  function onpointerdown(event: PointerEvent) {
    downOnBackdrop = event.target === dialog;
  }
  function onclick(event: MouseEvent) {
    if (downOnBackdrop && event.target === dialog) void close();
  }

  // Drag down on the top of the sheet (phone) to close it. Not a full-screen one.
  let dragStart = $state<number | null>(null);
  function startDrag(event: PointerEvent) {
    if (event.pointerType !== 'touch' || full || size === 'photo') return;
    dragStart = event.clientY;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  function moveDrag(event: PointerEvent) {
    if (dragStart !== null) drag = Math.max(0, event.clientY - dragStart);
  }
  function endDrag() {
    if (dragStart === null) return;
    dragStart = null;
    if (drag > 90) void close().then(() => (drag = 0));
    else drag = 0;
  }
</script>

<dialog
  bind:this={dialog}
  class="sheet {size}"
  class:full
  aria-labelledby="{uid}-title"
  aria-describedby={description ? `${uid}-desc` : undefined}
  onclose={onDialogClose}
  {oncancel}
  {onpointerdown}
  {onclick}
>
  <div
    class="panel"
    class:dragging={dragStart !== null}
    bind:this={panel}
    tabindex="-1"
    style:translate={drag ? `0 ${drag}px` : undefined}
  >
    <!-- Dragging is a touch shortcut; the close button and Escape do the same for everyone. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <header
      class="head"
      onpointerdown={startDrag}
      onpointermove={moveDrag}
      onpointerup={endDrag}
      onpointercancel={endDrag}
    >
      <span class="grabber" aria-hidden="true"></span>
      <h2 id="{uid}-title">{title}</h2>
      {#if action}{@render action()}{/if}
      <IconButton icon={X} label={t('ui.close')} onclick={() => void close()} />
    </header>
    {#if description}<p class="desc" id="{uid}-desc">{description}</p>{/if}
    <div class="content">{@render children()}</div>
    {#if footer || remove}
      <footer class="foot">
        {#if remove}
          <span class="remove">
            <Button
              variant="danger"
              icon={remove.icon ?? Trash}
              loading={remove.loading}
              disabled={remove.disabled}
              onclick={remove.onclick}
            >
              {remove.label}
            </Button>
          </span>
        {/if}
        {@render footer?.()}
      </footer>
    {/if}
  </div>
</dialog>

<style>
  .sheet {
    width: min(var(--sheet-w), calc(100vw - var(--s8)));
    max-width: none;
    max-height: min(86dvh, 760px);
    padding: 0;
    overflow: hidden;
    border: 0;
    border-radius: var(--radius-xl);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-lg);
    opacity: 0;
    transform: translateY(8px) scale(0.98);
    transition:
      opacity var(--base),
      transform var(--base),
      overlay var(--base) allow-discrete,
      display var(--base) allow-discrete;
  }

  .lg {
    width: min(var(--sheet-w-lg), calc(100vw - var(--s8)));
  }

  .sheet[open] {
    opacity: 1;
    transform: none;
  }

  @starting-style {
    .sheet[open] {
      opacity: 0;
      transform: translateY(8px) scale(0.98);
    }
  }

  .sheet::backdrop {
    background: transparent;
    transition:
      background var(--base),
      overlay var(--base) allow-discrete,
      display var(--base) allow-discrete;
  }

  .sheet[open]::backdrop {
    background: var(--scrim);
  }

  @starting-style {
    .sheet[open]::backdrop {
      background: transparent;
    }
  }

  .panel {
    display: flex;
    flex-direction: column;
    max-height: inherit;
    outline: none;
  }

  .head {
    display: flex;
    align-items: center;
    gap: var(--s2);
    padding: var(--s4) var(--s3) var(--s2) var(--s5);
  }

  .grabber {
    display: none;
  }

  h2 {
    flex: 1;
    min-width: 0;
    font-family: var(--font-display);
    font-size: var(--t-xl);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  .desc {
    padding: 0 var(--s5) var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  /* Positioned, so what is placed absolutely inside it (a label for screen readers) stays in
     its scrolling: otherwise it reached past the sheet, and showing the caret could scroll the
     whole sheet, with its header, up out of sight */
  .content {
    position: relative;
    flex: 1;
    min-height: 0;
    padding: var(--s2) var(--s5) var(--s5);
    overflow: auto;
    overscroll-behavior: contain;
  }

  .foot {
    display: flex;
    justify-content: flex-end;
    gap: var(--s2);
    padding: var(--s3) var(--s5) var(--s4);
    border-top: var(--hairline) solid var(--border);
  }

  .remove {
    display: flex;
    margin-right: auto;
  }

  /* Photos: the whole screen, black like the infoskjerm in both themes. The colours inside
     follow, so buttons, captions and the empty state read on black. It fades in, no slide. */
  .sheet.photo {
    --bg: var(--screen-bg);
    --surface: var(--screen-card);
    --surface-2: var(--screen-button);
    --surface-hover: var(--screen-button);
    --text: var(--screen-text);
    --text-2: var(--screen-date);
    --text-3: var(--screen-date-quiet);
    --border: var(--screen-button);
    --border-strong: var(--screen-date-quiet);

    width: 100%;
    height: 100dvh;
    max-height: none;
    margin: 0;
    border-radius: 0;
    background: var(--screen-bg);
    box-shadow: none;
    color-scheme: dark;
    transform: none;
  }

  @starting-style {
    .sheet.photo[open] {
      transform: none;
    }
  }

  .photo .panel {
    height: 100%;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
      env(safe-area-inset-left);
  }

  .photo .head {
    padding: var(--s2) var(--s2) var(--s1) var(--s4);
  }

  .photo h2 {
    font-family: inherit;
    font-size: var(--t-md);
    font-weight: 600;
    letter-spacing: normal;
  }

  .photo .content {
    display: flex;
    flex-direction: column;
    padding: 0 var(--s2) var(--s2);
    overflow: hidden;
  }

  /* A photo's tools may take a row of their own (naming a tag) */
  .photo .foot {
    flex-wrap: wrap;
    padding: var(--s2) var(--s4) var(--s3);
  }

  @media (width <= 767px) {
    .sheet {
      width: 100%;
      max-height: 92dvh;
      margin: auto 0 0;
      border-radius: var(--radius-xl) var(--radius-xl) 0 0;
      transform: translateY(100%);
    }

    .sheet[open] {
      transform: none;
    }

    @starting-style {
      .sheet[open] {
        transform: translateY(100%);
      }
    }

    .panel {
      padding-bottom: env(safe-area-inset-bottom);
      transition: translate var(--base);
    }

    .panel.dragging {
      transition: none;
    }

    .head {
      position: relative;
      padding-top: var(--s5);
      touch-action: none;
    }

    .grabber {
      position: absolute;
      top: var(--s2);
      left: 50%;
      display: block;
      width: 40px;
      height: 5px;
      border-radius: var(--radius-full);
      background: var(--border-strong);
      transform: translateX(-50%);
    }

    .foot {
      flex-wrap: wrap;
    }

    .foot > :global(*) {
      flex: 1;
    }

    /* «Slett …» on a row of its own, under Avbryt/Lagre */
    .remove {
      order: 1;
      flex-basis: 100%;
      margin-right: 0;
    }

    .remove > :global(.btn) {
      flex: 1;
    }

    /* The whole screen, or what the keyboard leaves of it (--seen-*: the visible part): the
       header stays at the top under the status bar, and the content scrolls above the keyboard */
    .full {
      top: var(--seen-top, 0);
      height: var(--seen-height, 100dvh);
      max-height: var(--seen-height, 100dvh);
      margin: 0;
      border-radius: 0;
    }

    .full .panel {
      height: 100%;
      padding-top: env(safe-area-inset-top);
    }

    /* Set by the script while the keyboard is up */
    .full:global([data-keyboard]) .panel {
      padding-bottom: 0;
    }

    .full .head {
      padding-top: var(--s3);
      touch-action: auto;
    }

    .full .grabber {
      display: none;
    }

    /* Photos stay the whole screen on a phone too, without the grabber */
    .sheet.photo {
      height: 100dvh;
      max-height: none;
      margin: 0;
      border-radius: 0;
      transform: none;
    }

    @starting-style {
      .sheet.photo[open] {
        transform: none;
      }
    }

    .photo .head {
      padding-top: var(--s2);
      touch-action: auto;
    }

    .photo .grabber {
      display: none;
    }
  }
</style>
