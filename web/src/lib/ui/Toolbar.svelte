<!--
  The row above a list: a search field that takes the room there is, then buttons, menus and
  Segmented choices, all one height (--control-h). `end` goes to the far right. On a phone the
  search gets a line of its own and the rest wraps below it.
  Use Input, Button and Segmented at their usual (md) size in it.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    search,
    children,
    end,
    narrow = false,
    spaced = false
  }: {
    /** The search Input; it grows. */
    search?: Snippet;
    /** Buttons, menus and Segmented choices after it. */
    children?: Snippet;
    /** At the far right (a sort menu, a count). */
    end?: Snippet;
    /** Keep the search to about 29rem on a wide screen (a list with a column beside it). */
    narrow?: boolean;
    /** Room below it, before the list (when the page does not space its parts itself). */
    spaced?: boolean;
  } = $props();
</script>

<div class="toolbar" class:spaced>
  {#if search}<div class="search" class:narrow>{@render search()}</div>{/if}
  {@render children?.()}
  {#if end}<div class="end">{@render end()}</div>{/if}
</div>

<style>
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s3);
  }

  .spaced {
    margin-bottom: var(--s4);
  }

  .search {
    flex: 1 1 16rem;
    min-width: 0;
  }

  .narrow {
    max-width: 29rem;
  }

  .end {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin-left: auto;
  }

  @media (width <= 767px) {
    .search {
      flex-basis: 100%;
      max-width: none;
    }
  }
</style>
