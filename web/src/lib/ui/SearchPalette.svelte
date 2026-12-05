<!--
  Global search (Ctrl K, / or the search icon). Near the top of the screen on desktop, the full
  screen on a phone. Results come in groups (people, groups, posts); ↑↓ moves, Enter opens.
  Generic: the caller searches (lib/domain/GlobalSearch.svelte) and passes the groups in.
-->
<script lang="ts" module>
  import type { Component } from 'svelte';

  export type SearchResult = {
    key: string;
    href: string;
    title: string;
    sub?: string;
    avatar?: { name: string; src?: string | null };
    icon?: Component;
  };
  export type SearchGroup = { label: string; results: SearchResult[] };
  export type SearchStatus = 'idle' | 'short' | 'loading' | 'done' | 'error';
</script>

<script lang="ts">
  import Search from '@lucide/svelte/icons/search';
  import X from '@lucide/svelte/icons/x';
  import Avatar from './Avatar.svelte';
  import Skeleton from './Skeleton.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let {
    open = $bindable(false),
    query = $bindable(''),
    groups,
    status,
    placeholder,
    messages
  }: {
    open: boolean;
    query: string;
    groups: SearchGroup[];
    status: SearchStatus;
    placeholder: string;
    /** Texts for the states: too short, nothing found, failed, and the key hint. */
    messages: { short: string; none: string; failed: string; keys: string };
  } = $props();

  const uid = $props.id();
  let dialog: HTMLDialogElement;
  let input = $state<HTMLInputElement>();
  let active = $state(0);
  let returnFocus: Element | null = null;

  const flat = $derived(groups.flatMap((group) => group.results));

  $effect(() => {
    if (open && !dialog.open) {
      returnFocus = document.activeElement;
      dialog.showModal();
      input?.select();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  });

  // A new result list starts at its first result.
  $effect(() => {
    void flat;
    active = 0;
  });

  function onclose() {
    open = false;
    if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus();
  }

  function onkeydown(event: KeyboardEvent) {
    if (!flat.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length;
      dialog.querySelector(`#${uid}-r-${active}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      dialog.querySelector<HTMLAnchorElement>(`#${uid}-r-${active}`)?.click();
    }
  }

  function indexOf(result: SearchResult) {
    return flat.indexOf(result);
  }
</script>

<dialog
  bind:this={dialog}
  class="palette"
  aria-label={placeholder}
  {onclose}
  onclick={(event) => event.target === dialog && (open = false)}
>
  <div class="panel">
    <div class="bar">
      <Search />
      <input
        bind:this={input}
        bind:value={query}
        type="search"
        role="combobox"
        aria-expanded={flat.length > 0}
        aria-controls="{uid}-results"
        aria-activedescendant={flat.length ? `${uid}-r-${active}` : undefined}
        aria-label={placeholder}
        {placeholder}
        autocomplete="off"
        enterkeyhint="go"
        {onkeydown}
      />
      <button type="button" class="close" aria-label={t('ui.close')} onclick={() => (open = false)}>
        <X />
      </button>
    </div>

    <div class="results" id="{uid}-results" role="listbox" aria-label={placeholder}>
      {#if status === 'loading' && !flat.length}
        <div class="skeletons" aria-label={t('ui.loading')}>
          {#each { length: 4 }, i (i)}
            <div class="sk-row">
              <Skeleton shape="circle" size="32px" /><Skeleton width="50%" />
            </div>
          {/each}
        </div>
      {:else if status === 'short' || status === 'idle'}
        <p class="state">{messages.short}</p>
      {:else if status === 'error'}
        <p class="state">{messages.failed}</p>
      {:else if !flat.length}
        <p class="state">{messages.none}</p>
      {:else}
        {#each groups as group (group.label)}
          {#if group.results.length}
            <div class="group" role="group" aria-label={group.label}>
              <div class="label" aria-hidden="true">{group.label}</div>
              {#each group.results as result (result.key)}
                {@const i = indexOf(result)}
                <a
                  id="{uid}-r-{i}"
                  href={result.href}
                  class="result"
                  role="option"
                  aria-selected={i === active}
                  tabindex="-1"
                  onpointermove={() => (active = i)}
                  onclick={() => (open = false)}
                >
                  {#if result.avatar}
                    <Avatar name={result.avatar.name} src={result.avatar.src} size="sm" />
                  {:else if result.icon}
                    <span class="tile"><result.icon /></span>
                  {/if}
                  <span class="text">
                    <span class="title">{result.title}</span>
                    {#if result.sub}<span class="sub">{result.sub}</span>{/if}
                  </span>
                </a>
              {/each}
            </div>
          {/if}
        {/each}
      {/if}
    </div>

    <p class="keys">{messages.keys}</p>
  </div>
</dialog>

<style>
  .palette {
    width: min(600px, calc(100vw - var(--s8)));
    max-width: none;
    max-height: min(70dvh, 560px);
    margin: 12dvh auto auto;
    padding: 0;
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-xl);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-lg);
  }

  .palette::backdrop {
    background: var(--scrim);
  }

  .panel {
    display: flex;
    flex-direction: column;
    max-height: inherit;
  }

  .bar {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: 0 var(--s2) 0 var(--s4);
    border-bottom: var(--hairline) solid var(--border);
    color: var(--text-3);
  }

  input {
    flex: 1;
    min-width: 0;
    height: 52px;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--text);
    font-size: max(16px, var(--t-lg));
  }

  input::-webkit-search-cancel-button {
    display: none;
  }

  .close {
    display: grid;
    place-items: center;
    width: var(--control-h);
    height: var(--control-h);
    border-radius: var(--radius-md);
  }

  .close:hover {
    background: var(--surface-2);
    color: var(--text);
  }

  .results {
    flex: 1;
    min-height: 0;
    padding: var(--s2);
    overflow: auto;
    overscroll-behavior: contain;
  }

  .label {
    padding: var(--s2) var(--s2) var(--s1);
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
  }

  .result {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s1) var(--s2);
    border-radius: var(--radius-md);
  }

  .result[aria-selected='true'] {
    background: var(--surface-2);
  }

  .tile {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--text-2);
  }

  .tile :global(.lucide) {
    width: 15px;
    height: 15px;
  }

  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .title,
  .sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title {
    font-weight: 550;
  }

  .sub {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .state {
    padding: var(--s6) var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
    text-align: center;
  }

  .skeletons {
    display: grid;
    gap: var(--s3);
    padding: var(--s2);
  }

  .sk-row {
    display: flex;
    align-items: center;
    gap: var(--s3);
  }

  .keys {
    padding: var(--s2) var(--s4);
    border-top: var(--hairline) solid var(--border);
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  @media (width <= 767px) {
    .palette {
      width: 100%;
      height: 100dvh;
      max-height: none;
      margin: 0;
      border: 0;
      border-radius: 0;
    }

    .bar {
      padding-top: env(safe-area-inset-top);
    }

    .keys {
      display: none;
    }
  }
</style>
