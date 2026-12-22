<!--
  One row in a List: something at the start (avatar, icon tile), title and subtitle, and
  something at the end (date, status, chevron). A link with `href` (`external` opens it in a
  new tab), a button with `onclick`, plain otherwise. Long titles and subtitles are cut with an ellipsis.
  `menu` puts a ⋯ (or other buttons) at the right, beside the link rather than inside it.
  Design: _design/a-oversikt app.css ".row".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    sub,
    href,
    onclick,
    current = false,
    external = false,
    compact = false,
    start,
    end,
    menu,
    children
  }: {
    title?: string;
    sub?: string;
    href?: string;
    /** With `href`: runs before the link is followed (marking something read). */
    onclick?: (event: MouseEvent) => void;
    /**
     * Marks the row for the page it links to, or, as a button, the one chosen in a list beside
     * what it shows (aria-current).
     */
    current?: boolean;
    /** With `href`: opens in a new tab (a file, another site). */
    external?: boolean;
    compact?: boolean;
    start?: Snippet;
    end?: Snippet;
    /** Buttons at the right, outside the link: a ⋯ menu for the row (a subgroup's «Ta ut av …»). */
    menu?: Snippet;
    /** Replaces title and sub when the middle needs more than two lines of text. */
    children?: Snippet;
  } = $props();
</script>

{#snippet inner()}
  {#if start}<span class="start">{@render start()}</span>{/if}
  <span class="main">
    {#if children}
      {@render children()}
    {:else}
      {#if title}<span class="title">{title}</span>{/if}
      {#if sub}<span class="sub">{sub}</span>{/if}
    {/if}
  </span>
  {#if end}<span class="end">{@render end()}</span>{/if}
{/snippet}

<li class:with-menu={Boolean(menu)}>
  {#if href}
    <a
      class="row"
      class:compact
      {href}
      {onclick}
      aria-current={current ? 'page' : undefined}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
    >
      {@render inner()}
    </a>
  {:else if onclick}
    <button
      type="button"
      class="row"
      class:compact
      {onclick}
      aria-current={current ? 'true' : undefined}
    >
      {@render inner()}
    </button>
  {:else}
    <div class="row" class:compact>{@render inner()}</div>
  {/if}
  {#if menu}<span class="menu">{@render menu()}</span>{/if}
</li>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: var(--tap);
    padding: var(--s3) var(--card-pad);
    text-align: left;
    transition: background var(--fast);
  }

  .compact {
    padding-top: var(--s2);
    padding-bottom: var(--s2);
  }

  a.row:hover,
  button.row:hover {
    background: var(--surface-hover);
  }

  .row[aria-current='page'],
  .row[aria-current='true'] {
    background: var(--primary-subtle);
  }

  .start {
    display: flex;
    flex-shrink: 0;
  }

  .main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .title {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub {
    overflow: hidden;
    color: var(--text-2);
    font-size: var(--t-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .with-menu {
    position: relative;
  }

  .with-menu .row {
    padding-right: calc(var(--s2) + var(--tap));
  }

  .menu {
    position: absolute;
    top: 50%;
    right: var(--s2);
    display: flex;
    transform: translateY(-50%);
  }

  .end {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--s2);
    margin-left: auto;
    color: var(--text-3);
    font-size: var(--t-sm);
    text-align: right;
  }
</style>
