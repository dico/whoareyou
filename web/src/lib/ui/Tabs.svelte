<!--
  Page tabs as links, so the tab is in the URL and the back button works (docs/conventions.md, Frontend).
  Scrolls sideways on narrow screens, with the current tab in view (a link to the last tab
  on a phone). `count` is shown quietly after the label.
  Design: _design/a-oversikt app.css ".tabs".
-->
<script lang="ts" module>
  export type TabItem = { href: string; label: string; count?: number; current: boolean };
</script>

<script lang="ts">
  let { items, label }: { items: TabItem[]; label: string } = $props();

  let nav: HTMLElement;

  // Only the row scrolls, never the page (scrollIntoView would move the page too)
  $effect(() => {
    void items.findIndex((item) => item.current);
    const tab = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (!tab) return;
    const row = nav.getBoundingClientRect();
    const box = tab.getBoundingClientRect();
    if (box.left < row.left) nav.scrollLeft += box.left - row.left;
    else if (box.right > row.right) nav.scrollLeft += box.right - row.right;
  });
</script>

<nav class="tabs" aria-label={label} bind:this={nav}>
  {#each items as item (item.href)}
    <a
      href={item.href}
      aria-current={item.current ? 'page' : undefined}
      data-sveltekit-reset="false"
      data-sveltekit-replacestate
    >
      {item.label}{#if item.count !== undefined}<span class="n">{item.count}</span>{/if}
    </a>
  {/each}
</nav>

<style>
  .tabs {
    display: flex;
    gap: var(--s1);
    overflow-x: auto;
    border-bottom: var(--hairline) solid var(--border);
    scrollbar-width: none;
  }

  a {
    display: flex;
    align-items: center;
    min-height: var(--tap);
    margin-bottom: calc(-1 * var(--hairline));
    padding: 0 var(--s3);
    border-bottom: 2px solid transparent;
    color: var(--text-2);
    font-size: var(--t-sm);
    font-weight: 550;
    white-space: nowrap;
  }

  a:hover {
    color: var(--text);
  }

  a[aria-current='page'] {
    border-color: var(--primary);
    color: var(--text);
  }

  .n {
    margin-left: var(--s1);
    color: var(--text-3);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
</style>
