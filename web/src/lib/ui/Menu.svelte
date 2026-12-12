<!--
  The ⋯ menu and the right-click menu. Open it from a trigger (a snippet that gets the button
  props) or at a point (`at`, for right-click and long press). On a phone the same items show
  in a Sheet instead (web/README.md, Catalogue). Arrow keys move, Enter picks, Escape closes.
  Design: _design/a-oversikt app.css ".menu".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Check from '@lucide/svelte/icons/check';
  import type { MenuAction, MenuItem, TriggerProps } from './menu.ts';
  import Sheet from './Sheet.svelte';
  import { placeBelow, pointBox, type Box } from './position.ts';

  let {
    items,
    label,
    align = 'end',
    at = $bindable(null),
    inSheet = false,
    trigger
  }: {
    items: MenuItem[];
    /** Accessible name, and the title of the sheet on a phone. */
    label: string;
    align?: 'start' | 'end';
    /** Open at this point (viewport coordinates); set back to null when the menu closes. */
    at?: { x: number; y: number } | null;
    /** Inside a Sheet: a popover on a phone too, since a second sheet would close the first. */
    inSheet?: boolean;
    trigger?: Snippet<[TriggerProps]>;
  } = $props();

  const uid = $props.id();
  let menu: HTMLDivElement;
  let anchor: HTMLElement | null = null;
  let open = $state(false);
  let sheetOpen = $state(false);
  let style = $state('');

  const isAction = (item: MenuItem): item is MenuAction => 'label' in item;
  const roleOf = (item: MenuAction) =>
    item.checked !== undefined
      ? 'menuitemcheckbox'
      : item.selected !== undefined
        ? 'menuitemradio'
        : 'menuitem';
  const phone = () => matchMedia('(width <= 767px)').matches;

  function show(box: Box) {
    if (phone() && !inSheet) {
      sheetOpen = true;
      return;
    }
    menu.showPopover();
    const rect = menu.getBoundingClientRect();
    const place = placeBelow(box, rect, { width: innerWidth, height: innerHeight }, align);
    style = `top:${place.top}px;left:${place.left}px;max-height:${place.maxHeight}px`;
    open = true;
    focusItem(0);
  }

  function hide(restoreFocus = true) {
    if (open) menu.hidePopover();
    open = false;
    sheetOpen = false;
    at = null;
    if (restoreFocus) anchor?.focus();
  }

  // Context menu: open when `at` is set
  $effect(() => {
    if (at && !open && !sheetOpen) {
      anchor = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      show(pointBox(at.x, at.y));
    }
  });

  function toggle(event: MouseEvent) {
    if (open || sheetOpen) return hide();
    anchor = event.currentTarget as HTMLElement;
    show(anchor.getBoundingClientRect());
  }

  function enabledItems(): HTMLElement[] {
    return [
      ...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])')
    ];
  }

  function focusItem(index: number) {
    const list = enabledItems();
    if (!list.length) return;
    list[(index + list.length) % list.length]?.focus();
  }

  function onkeydown(event: KeyboardEvent) {
    const list = enabledItems();
    const current = list.indexOf(document.activeElement as HTMLElement);
    const moves: Record<string, number> = {
      ArrowDown: current + 1,
      ArrowUp: current - 1,
      Home: 0,
      End: list.length - 1
    };
    if (event.key in moves) {
      event.preventDefault();
      focusItem(moves[event.key] ?? 0);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      hide();
    } else if (event.key === 'Tab') {
      hide(false);
    }
  }

  // Close on a press outside, on resize, and when the page scrolls under the menu.
  $effect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.contains(target) && !anchor?.contains(target)) hide(false);
    };
    const away = (event: Event) => {
      if (!menu.contains(event.target as Node)) hide(false);
    };
    const close = () => hide(false);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', away, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', away, true);
      window.removeEventListener('resize', close);
    };
  });

  function choose(item: MenuAction) {
    if (item.disabled) return;
    hide(!item.href);
    item.onselect?.();
  }
</script>

{#snippet text(item: MenuAction)}
  {#if item.icon}<item.icon />{/if}{#if item.hint}<span class="text">
      <span>{item.label}</span><small>{item.hint}</small>
    </span>{:else}<span>{item.label}</span>{/if}
{/snippet}

{#if trigger}
  {@render trigger({
    'aria-haspopup': 'menu',
    'aria-expanded': open || sheetOpen,
    'aria-controls': `${uid}-menu`,
    onclick: toggle
  })}
{/if}

<div
  bind:this={menu}
  id="{uid}-menu"
  class="menu"
  popover="manual"
  role="menu"
  aria-label={label}
  tabindex="-1"
  {style}
  {onkeydown}
>
  {#each items as item, i (i)}
    {#if 'separator' in item}
      <hr />
    {:else if 'heading' in item}
      <div class="heading" role="presentation">{item.heading}</div>
    {:else if item.href && !item.disabled}
      <a
        href={item.href}
        class="item"
        role="menuitem"
        tabindex="-1"
        class:danger={item.danger}
        onclick={() => choose(item)}
      >
        {@render text(item)}
        {#if item.kbd}<kbd>{item.kbd}</kbd>{/if}
      </a>
    {:else}
      <button
        type="button"
        class="item"
        role={roleOf(item)}
        aria-checked={item.checked ?? item.selected}
        tabindex="-1"
        class:danger={item.danger}
        aria-disabled={item.disabled}
        onclick={() => choose(item)}
      >
        {@render text(item)}
        {#if item.kbd}<kbd>{item.kbd}</kbd>{/if}
        {#if item.checked !== undefined}<span class="check" class:on={item.checked}>
            <Check />
          </span>{:else if item.selected}<span class="picked"><Check /></span>{/if}
      </button>
    {/if}
  {/each}
</div>

{#if !inSheet}
  <Sheet bind:open={sheetOpen} title={label} onclose={() => (at = null)}>
    <ul class="sheet-list">
      {#each items as item, i (i)}
        {#if isAction(item)}
          <li>
            {#if item.href && !item.disabled}
              <a
                href={item.href}
                class="sheet-item"
                class:danger={item.danger}
                onclick={() => choose(item)}
              >
                {@render text(item)}
              </a>
            {:else}
              <button
                type="button"
                class="sheet-item"
                class:danger={item.danger}
                disabled={item.disabled}
                role={item.checked === undefined && item.selected === undefined
                  ? undefined
                  : roleOf(item)}
                aria-checked={item.checked ?? item.selected}
                onclick={() => choose(item)}
              >
                {@render text(item)}
                {#if item.checked !== undefined}
                  <span class="check" class:on={item.checked}><Check /></span>
                {:else if item.selected}
                  <span class="picked"><Check /></span>
                {/if}
              </button>
            {/if}
          </li>
        {:else if 'separator' in item}
          <li class="sep" role="separator"></li>
        {/if}
      {/each}
    </ul>
  </Sheet>
{/if}

<style>
  .sheet-list {
    margin: 0 calc(-1 * var(--s2));
    padding: 0;
    list-style: none;
  }

  .sheet-item {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: var(--tap);
    padding: var(--s2);
    border-radius: var(--radius-md);
    font-weight: 500;
    text-align: left;
  }

  .sheet-item:active {
    background: var(--surface-2);
  }

  .sheet-list :global(.lucide) {
    color: var(--text-2);
  }

  .sheet-list .sep {
    height: var(--hairline);
    margin: var(--s2);
    background: var(--border);
  }

  .menu {
    position: fixed;
    inset: auto;
    width: max-content;
    min-width: var(--menu-w);
    max-width: calc(100vw - var(--s4));
    margin: 0;
    padding: 6px;
    overflow: auto;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-lg);
    font-size: var(--t-sm);
  }

  .item {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    padding: 7px 10px;
    border-radius: calc(var(--radius-lg) - 6px);
    text-align: left;
    outline: none;
  }

  .item:hover,
  .item:focus {
    background: var(--surface-2);
  }

  .item[aria-disabled='true'] {
    opacity: 0.5;
    cursor: default;
  }

  .menu :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
  }

  .item > span:not(.check, .picked) {
    flex: 1;
  }

  /* A label with a line under it (who sees a post: «Synlig for familie og portalgjester») */
  .text {
    display: grid;
  }

  .text small {
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  /* A menu that stays a popover on a phone (inSheet): fingers need room */
  @media (pointer: coarse) {
    .item {
      min-height: var(--tap);
    }
  }

  .check {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: 18px;
    height: 18px;
    margin-left: auto;
    border: var(--hairline) solid var(--border-strong);
    border-radius: var(--radius-sm);
    color: transparent;
  }

  .check.on {
    border-color: var(--primary);
    background: var(--primary);
    color: var(--on-primary);
  }

  .picked {
    display: inline-grid;
    flex: none;
    margin-left: auto;
    color: var(--primary);
  }

  .menu .picked :global(.lucide),
  .sheet-list .picked :global(.lucide) {
    color: var(--primary);
  }

  .check :global(svg) {
    width: 13px;
    height: 13px;
    stroke-width: 3;
  }

  kbd {
    margin-left: var(--s4);
    color: var(--text-3);
    font: 500 var(--t-2xs) var(--font-body);
  }

  hr {
    margin: 6px 4px;
    border: 0;
    border-top: var(--hairline) solid var(--border);
  }

  .heading {
    padding: 6px 10px 4px;
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 550;
  }

  .danger,
  .danger :global(.lucide) {
    color: var(--bad);
  }
</style>
