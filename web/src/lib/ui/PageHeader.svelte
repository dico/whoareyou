<!--
  Page title with optional eyebrow, back link and actions. On a phone the title and the back
  link move to AppShell's top bar (through page-meta), so the header itself is hidden there.
  Design: _design/a-oversikt app.css ".page-head", person.css ".crumb".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import { pageMeta, type BackLink } from './page-meta.svelte.ts';

  let {
    title,
    eyebrow,
    back,
    actions,
    showOnPhone = false
  }: {
    title: string;
    eyebrow?: string;
    back?: BackLink;
    actions?: Snippet;
    /** For pages whose top-bar title is not enough on a phone. */
    showOnPhone?: boolean;
  } = $props();

  $effect(() => {
    pageMeta.title = title;
    pageMeta.back = back ?? null;
    return () => {
      pageMeta.title = null;
      pageMeta.back = null;
    };
  });
</script>

<header class="page-head" class:show-on-phone={showOnPhone}>
  <div class="heading">
    {#if back}
      <a class="crumb" href={back.href}><ChevronLeft />{back.label}</a>
    {/if}
    {#if eyebrow}<div class="eyebrow">{eyebrow}</div>{/if}
    <h1>{title}</h1>
  </div>
  {#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
  .page-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--s4);
    margin-bottom: var(--s6);
  }

  .heading {
    min-width: 0;
  }

  .crumb {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin: 0 0 var(--s3) -4px;
    color: var(--text-2);
    font-size: var(--t-sm);
    font-weight: 500;
  }

  .crumb:hover {
    color: var(--text);
  }

  .crumb :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .eyebrow {
    margin-bottom: var(--s1);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  h1 {
    font-family: var(--font-display);
    font-size: var(--t-3xl);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-left: auto;
  }

  @media (width <= 767px) {
    .page-head:not(.show-on-phone) {
      display: none;
    }

    .crumb {
      display: none;
    }

    h1 {
      font-size: var(--t-2xl);
    }
  }
</style>
