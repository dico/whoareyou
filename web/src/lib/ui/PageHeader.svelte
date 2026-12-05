<!--
  Page title with optional eyebrow and actions. Hidden on the phone, where AppShell's top bar shows the title.
  Design: _design/a-oversikt app.css ".page-head".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    eyebrow,
    actions,
    showOnPhone = false
  }: {
    title: string;
    eyebrow?: string;
    actions?: Snippet;
    /** For pages without a top-bar title of their own. */
    showOnPhone?: boolean;
  } = $props();
</script>

<header class="page-head" class:show-on-phone={showOnPhone}>
  <div>
    {#if eyebrow}<div class="eyebrow">{eyebrow}</div>{/if}
    <h1>{title}</h1>
  </div>
  {#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
  .page-head {
    display: flex;
    align-items: flex-end;
    gap: var(--s4);
    margin-bottom: var(--s6);
  }

  .eyebrow {
    font-size: var(--t-sm);
    color: var(--text-2);
    margin-bottom: var(--s1);
  }

  h1 {
    font-family: var(--font-display);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
    font-size: var(--t-3xl);
  }

  .actions {
    margin-left: auto;
    display: flex;
    gap: var(--s2);
  }

  @media (width <= 767px) {
    .page-head:not(.show-on-phone) {
      display: none;
    }

    h1 {
      font-size: var(--t-2xl);
    }
  }
</style>
