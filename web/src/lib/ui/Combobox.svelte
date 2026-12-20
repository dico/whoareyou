<!--
  Searchable picker: type, see matches, pick one with the mouse or the arrow keys and Enter.
  The base for PersonPicker, ProductPicker and GroupPicker (lib/domain). The caller owns the
  search: it reads `query` and passes the matching `items` (filtered locally or from the API).
  ARIA combobox pattern with a listbox in the top layer, so it is never clipped inside a Sheet.
  `onadd` puts «Legg til «tekst»» last in the list (or first, `addFirst`, where Enter should
  take what was typed: the gift field). `chips` makes it a multi-select: what is picked stands
  as chips inside the same frame, before the text, and Backspace in an empty field takes the
  last one away (WhoPicker: recipients and givers). `oneLine` keeps the chips on one line, as
  tall as the other fields in a row: they shrink, and the full name is in their `title`.
  On a phone the list stands in what can be seen, above the keyboard (placeInView), and a
  press in it keeps it open even when iOS takes the focus from the field first. It opens under
  the field, or over it when there is not room for a full list under; that side is kept while
  it is open, so it does not jump as the matches change (the owner's note, 20 Dec).
-->
<script lang="ts" generics="T">
  import type { Component, Snippet } from 'svelte';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import Chip from './Chip.svelte';
  import type { ComboChip } from './combobox.ts';
  import Field, { type ControlProps } from './Field.svelte';
  import { placeInView, visibleArea, type Side } from './position.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let {
    label,
    query = $bindable(''),
    items,
    key,
    text,
    onselect,
    item,
    loading = false,
    placeholder,
    hint,
    error,
    hideLabel = false,
    icon = Search,
    empty,
    onadd,
    addText = (q) => t('ui.addTyped', { text: q }),
    addFirst = false,
    addIcon: AddIcon = Plus,
    chips,
    onremove,
    oneLine = false,
    disabled = false,
    autofocus = false,
    onkeydown: keydown,
    input = $bindable()
  }: {
    label: string;
    query?: string;
    items: T[];
    key: (item: T) => string;
    /** Plain text for an item: read out when it is active. */
    text: (item: T) => string;
    onselect: (item: T) => void;
    /** How an option looks; defaults to its text. */
    item?: Snippet<[T]>;
    loading?: boolean;
    placeholder?: string;
    hint?: string;
    error?: string;
    hideLabel?: boolean;
    icon?: Component;
    /** Shown when the query gives nothing; defaults to "Ingen treff". */
    empty?: string;
    /** «Legg til «tekst»» as the last option: what was typed, as something new. */
    onadd?: (text: string) => void;
    addText?: (text: string) => string;
    /** «Legg til» first, so Enter takes what was typed and the arrows reach the matches. */
    addFirst?: boolean;
    addIcon?: Component;
    /** Multi-select: what is picked, as chips in the frame. */
    chips?: readonly ComboChip[];
    onremove?: (key: string) => void;
    /** The chips stay on one line (a field in a row of fields). */
    oneLine?: boolean;
    disabled?: boolean;
    /** The field a Sheet starts in: the cursor is there as it opens, to type at once. */
    autofocus?: boolean;
    /** Keys the list does not use (Enter with the list closed, Backspace). */
    onkeydown?: (event: KeyboardEvent) => void;
    input?: HTMLInputElement;
  } = $props();

  const uid = $props.id();
  let list: HTMLDivElement;
  let open = $state(false);
  let active = $state(-1);
  let style = $state('');
  const MAX_HEIGHT = 320;
  /** Over or under the field, chosen as the list opens (not state: only place() reads it). */
  let side: Side | null = null;

  const showList = $derived(open && query.trim() !== '');
  const adding = $derived(Boolean(onadd && query.trim()));
  /** The options and «Legg til» after them (or before, `addFirst`). */
  const count = $derived(items.length + (adding ? 1 : 0));
  /** Where «Legg til» and the first match stand in the list. */
  const addAt = $derived(addFirst ? 0 : items.length);
  const shift = $derived(addFirst && adding ? 1 : 0);

  // A Sheet keeps its fields while closed and focuses an [autofocus] field as it opens; Svelte
  // sets the attribute once, so it follows the prop here (pre: before the Sheet opens).
  $effect.pre(() => {
    if (input) input.autofocus = autofocus;
  });

  // Keep the active option inside the list as the results change.
  $effect(() => {
    if (active >= count) active = count - 1;
    if (active < 0 && count) active = 0;
  });

  function place() {
    if (!input) return;
    const frame = input.parentElement ?? input;
    const rect = frame.getBoundingClientRect();
    const height = Math.min(list.scrollHeight, MAX_HEIGHT);
    const area = visibleArea();
    // The side is chosen once as the list opens, for the tallest it gets, and kept while it is
    // open: it must not jump over and under the field as the matches change while typing.
    side ??=
      placeInView(rect, { width: rect.width, height: MAX_HEIGHT }, area).top < rect.top
        ? 'above'
        : 'below';
    // Inside what can be seen: on a phone with the keyboard up the list must stand above it
    // (innerHeight still counts what is behind the keyboard).
    const at = placeInView(rect, { width: rect.width, height }, area, side);
    style = `top:${at.top}px;left:${rect.left}px;width:${rect.width}px;max-height:${Math.min(MAX_HEIGHT, at.maxHeight)}px`;
  }

  $effect(() => {
    if (!showList) {
      if (list.matches(':popover-open')) list.hidePopover();
      side = null;
      return;
    }
    if (!list.matches(':popover-open')) list.showPopover();
    void items.length;
    void loading;
    place();
    // The list stands in the top layer, so it follows the input by hand: on a scroll or a
    // resize, and frame by frame while the input moves (a Sheet sliding in, the keyboard
    // opening), until it has stood still for a few frames.
    let raf = 0;
    let still = 0;
    let last = '';
    const tick = () => {
      const r = (input?.parentElement ?? input)?.getBoundingClientRect();
      const now = r ? `${r.top},${r.left},${r.width},${r.height}` : '';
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
    const moves = ['transitionrun', 'transitionend', 'animationstart', 'animationend'];
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    visualViewport?.addEventListener('resize', follow);
    visualViewport?.addEventListener('scroll', follow);
    for (const m of moves) document.addEventListener(m, follow, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
      visualViewport?.removeEventListener('resize', follow);
      visualViewport?.removeEventListener('scroll', follow);
      for (const m of moves) document.removeEventListener(m, follow, true);
    };
  });

  // A press in the list: iOS takes the focus from the input before the click (preventDefault on
  // pointerdown does not stop it there), and the list must not close under the finger.
  let pressing = false;
  function press() {
    pressing = true;
    const done = () => {
      removeEventListener('pointerup', done, true);
      removeEventListener('pointercancel', done, true);
      // After the click that follows the pointerup.
      setTimeout(() => {
        pressing = false;
        if (document.activeElement !== input) open = false;
      }, 0);
    };
    addEventListener('pointerup', done, true);
    addEventListener('pointercancel', done, true);
  }

  /** After a pick from the list, the cursor stays in the field (one more, with chips). */
  function picked() {
    open = false;
    const lost = !document.activeElement || document.activeElement === document.body;
    if (pressing && lost) input?.focus();
  }

  function select(choice: T) {
    onselect(choice);
    picked();
  }

  function add() {
    const text = query.trim();
    if (!onadd || !text) return;
    onadd(text);
    picked();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open = true;
      if (!count) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = (active + step + count) % count;
      document.getElementById(`${uid}-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && showList && adding && active === addAt) {
      event.preventDefault();
      add();
    } else if (event.key === 'Enter' && showList && items[active - shift] !== undefined) {
      event.preventDefault();
      select(items[active - shift]);
    } else if (event.key === 'Backspace' && chips?.length && onremove && !input?.value) {
      onremove(chips[chips.length - 1].key);
    } else if (event.key === 'Escape' && showList) {
      // Close the list, not the Sheet around it.
      event.preventDefault();
      event.stopPropagation();
      open = false;
    } else {
      keydown?.(event);
    }
  }
</script>

{#snippet control(props: ControlProps)}
  <!-- Only where a Sheet starts with this search (the prop): the cursor is where you type. -->
  <!-- svelte-ignore a11y_autofocus -->
  <input
    bind:this={input}
    bind:value={query}
    type="text"
    role="combobox"
    {autofocus}
    autocomplete="off"
    aria-autocomplete="list"
    aria-expanded={showList}
    aria-controls="{uid}-list"
    aria-activedescendant={showList && active >= 0 ? `${uid}-opt-${active}` : undefined}
    placeholder={chips?.length ? undefined : placeholder}
    {disabled}
    {...props}
    oninput={() => (open = true)}
    onfocus={() => (open = true)}
    onblur={() => {
      if (!pressing) open = false;
    }}
    {onkeydown}
  />
{/snippet}

<Field {label} {hint} {error} {hideLabel} icon={chips?.length ? undefined : icon}>
  {#snippet children(props)}
    {#if chips}
      <!-- The picked ones and the text share the frame, and wrap inside it. -->
      <span class="tokens" class:some={chips.length} class:one-line={oneLine}>
        {#each chips as c (c.key)}
          <Chip
            title={oneLine ? c.label : undefined}
            label={c.label}
            avatar={c.avatar}
            icon={c.icon}
            onremove={onremove ? () => onremove(c.key) : undefined}
          />
        {/each}
        {@render control(props)}
      </span>
    {:else}
      {@render control(props)}
    {/if}
  {/snippet}
</Field>

{#snippet addOption()}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div
    id="{uid}-opt-{addAt}"
    class="option add"
    role="option"
    tabindex="-1"
    aria-selected={active === addAt}
    onpointerdown={(event) => event.preventDefault()}
    onpointermove={() => (active = addAt)}
    onclick={add}
  >
    <span class="plus"><AddIcon /></span>
    <span class="add-text">{addText(query.trim())}</span>
  </div>
{/snippet}

<div
  bind:this={list}
  id="{uid}-list"
  class="list"
  popover="manual"
  role="listbox"
  tabindex="-1"
  {style}
  onpointerdown={press}
>
  {#if adding && addFirst}{@render addOption()}{/if}
  {#each items as option, i (key(option))}
    <!-- The input keeps focus and handles the keys (aria-activedescendant); options take pointers. -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div
      id="{uid}-opt-{i + shift}"
      class="option"
      role="option"
      tabindex="-1"
      aria-selected={i + shift === active}
      aria-label={text(option)}
      onpointerdown={(event) => event.preventDefault()}
      onpointermove={() => (active = i + shift)}
      onclick={() => select(option)}
    >
      {#if item}{@render item(option)}{:else}{text(option)}{/if}
    </div>
  {:else}
    {#if loading || !onadd}
      <div class="status" role="presentation">
        {loading ? t('ui.loading') : (empty ?? t('ui.noMatches'))}
      </div>
    {/if}
  {/each}
  {#if adding && !addFirst}{@render addOption()}{/if}
</div>

<style>
  .tokens {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s1);
    min-width: 0;
  }

  .tokens.some {
    margin-left: calc(-1 * var(--s2));
    padding: 5px 0;
  }

  /* The text keeps room for a name beside the chips, and is no taller than they are. */
  .tokens.some > :global(input) {
    flex: 1 1 6rem;
    min-height: 28px;
  }

  /* One line: the chips shrink (their names end in «…») and the text keeps room to type. */
  .tokens.one-line {
    flex-wrap: nowrap;
    overflow: hidden;
  }

  .tokens.one-line > :global(.chip) {
    flex: 0 1 auto;
    min-width: 3.5rem;
  }

  .tokens.one-line.some > :global(input) {
    flex: 1 0 3rem;
    min-width: 3rem;
  }

  .add-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .list {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 4px;
    overflow: auto;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-lg);
  }

  .option {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s1) var(--s3);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .option[aria-selected='true'] {
    background: var(--surface-2);
  }

  .add {
    color: var(--primary);
    font-weight: 550;
  }

  .plus {
    display: grid;
    place-items: center;
    width: var(--control-h-sm);
    height: var(--control-h-sm);
    border-radius: var(--radius-full);
    background: var(--primary-subtle);
  }

  .plus :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .status {
    padding: var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
