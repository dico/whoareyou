<!--
  Searchable picker: type, see matches, pick one with the mouse or the arrow keys and Enter.
  The base for PersonPicker, ProductPicker and GroupPicker (lib/domain). The caller owns the
  search: it reads `query` and passes the matching `items` (filtered locally or from the API).
  ARIA combobox pattern with a listbox in the top layer, so it is never clipped inside a Sheet.
  `onadd` puts «Legg til «tekst»» last in the list: what was typed, as something new.
-->
<script lang="ts" generics="T">
  import type { Component, Snippet } from 'svelte';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import Field from './Field.svelte';
  import { placeBelow } from './position.ts';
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
    /** Keys the list does not use (Enter with the list closed, Backspace). */
    onkeydown?: (event: KeyboardEvent) => void;
    input?: HTMLInputElement;
  } = $props();

  const uid = $props.id();
  let list: HTMLDivElement;
  let open = $state(false);
  let active = $state(-1);
  let style = $state('');

  const showList = $derived(open && query.trim() !== '');
  /** The options and «Legg til» after them. */
  const count = $derived(items.length + (onadd && query.trim() ? 1 : 0));

  // Keep the active option inside the list as the results change.
  $effect(() => {
    if (active >= count) active = count - 1;
    if (active < 0 && count) active = 0;
  });

  function place() {
    if (!input) return;
    const frame = input.parentElement ?? input;
    const rect = frame.getBoundingClientRect();
    const height = Math.min(list.scrollHeight, 320);
    const at = placeBelow(
      rect,
      { width: rect.width, height },
      { width: innerWidth, height: innerHeight }
    );
    style = `top:${at.top}px;left:${rect.left}px;width:${rect.width}px;max-height:${Math.min(320, at.maxHeight)}px`;
  }

  $effect(() => {
    if (!showList) {
      if (list.matches(':popover-open')) list.hidePopover();
      return;
    }
    if (!list.matches(':popover-open')) list.showPopover();
    void items.length;
    void loading;
    place();
    const follow = () => place();
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    return () => {
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
    };
  });

  function select(choice: T) {
    onselect(choice);
    open = false;
  }

  function add() {
    const text = query.trim();
    if (!onadd || !text) return;
    onadd(text);
    open = false;
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open = true;
      if (!count) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = (active + step + count) % count;
      document.getElementById(`${uid}-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && showList && items[active] !== undefined) {
      event.preventDefault();
      select(items[active]);
    } else if (event.key === 'Enter' && showList && onadd && active === items.length) {
      event.preventDefault();
      add();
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

<Field {label} {hint} {error} {hideLabel} {icon}>
  {#snippet children(control)}
    <input
      bind:this={input}
      bind:value={query}
      type="text"
      role="combobox"
      autocomplete="off"
      aria-autocomplete="list"
      aria-expanded={showList}
      aria-controls="{uid}-list"
      aria-activedescendant={showList && active >= 0 ? `${uid}-opt-${active}` : undefined}
      {placeholder}
      {...control}
      oninput={() => (open = true)}
      onfocus={() => (open = true)}
      onblur={() => (open = false)}
      {onkeydown}
    />
  {/snippet}
</Field>

<div bind:this={list} id="{uid}-list" class="list" popover="manual" role="listbox" {style}>
  {#each items as option, i (key(option))}
    <!-- The input keeps focus and handles the keys (aria-activedescendant); options take pointers. -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div
      id="{uid}-opt-{i}"
      class="option"
      role="option"
      tabindex="-1"
      aria-selected={i === active}
      aria-label={text(option)}
      onpointerdown={(event) => event.preventDefault()}
      onpointermove={() => (active = i)}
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
  {#if onadd && query.trim()}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div
      id="{uid}-opt-{items.length}"
      class="option add"
      role="option"
      tabindex="-1"
      aria-selected={active === items.length}
      onpointerdown={(event) => event.preventDefault()}
      onpointermove={() => (active = items.length)}
      onclick={add}
    >
      <span class="plus"><Plus /></span>
      {addText(query.trim())}
    </div>
  {/if}
</div>

<style>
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
