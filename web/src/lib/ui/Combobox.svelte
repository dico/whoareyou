<!--
  Searchable picker: type, see matches, pick one with the mouse or the arrow keys and Enter.
  The base for PersonPicker, ProductPicker and GroupPicker (lib/domain). The caller owns the
  search: it reads `query` and passes the matching `items` (filtered locally or from the API).
  ARIA combobox pattern with a listbox in the top layer, so it is never clipped inside a Sheet.
-->
<script lang="ts" generics="T">
  import type { Component, Snippet } from 'svelte';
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
    empty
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
  } = $props();

  const uid = $props.id();
  let input = $state<HTMLInputElement>();
  let list: HTMLDivElement;
  let open = $state(false);
  let active = $state(-1);
  let style = $state('');

  const showList = $derived(open && query.trim() !== '');

  // Keep the active option inside the list as the results change.
  $effect(() => {
    if (active >= items.length) active = items.length - 1;
    if (active < 0 && items.length) active = 0;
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

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open = true;
      if (!items.length) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = (active + step + items.length) % items.length;
      document.getElementById(`${uid}-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && showList && items[active] !== undefined) {
      event.preventDefault();
      select(items[active]);
    } else if (event.key === 'Escape' && showList) {
      // Close the list, not the Sheet around it.
      event.preventDefault();
      event.stopPropagation();
      open = false;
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
    <div class="status" role="presentation">
      {loading ? t('ui.loading') : (empty ?? t('ui.noMatches'))}
    </div>
  {/each}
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

  .status {
    padding: var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
