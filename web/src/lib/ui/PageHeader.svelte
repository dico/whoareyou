<!--
  Page title with optional eyebrow, back link and actions. On a phone the title and the back
  link move to AppShell's top bar (through page-meta), so the header itself is hidden there.
  `hero` is the person page's header: a picture (`lead`) beside the name, lines under it
  (`children`), centred and kept on a phone.
  Design: _design/a-oversikt app.css ".page-head", person.css ".crumb" and ".hero".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import { pageMeta, type BackLink } from './page-meta.svelte.ts';

  let {
    title,
    phoneTitle,
    eyebrow,
    back,
    actions,
    showOnPhone = false,
    hero = false,
    lead,
    titleEnd,
    children
  }: {
    title: string;
    /** The phone's top bar, when it should say something else than the title. */
    phoneTitle?: string;
    eyebrow?: string;
    back?: BackLink;
    actions?: Snippet;
    /** For pages whose top-bar title is not enough on a phone. */
    showOnPhone?: boolean;
    hero?: boolean;
    /** Before the title, e.g. a large avatar. */
    lead?: Snippet;
    /** Right after the title, in the heading: e.g. ⌄ to switch to another occasion. */
    titleEnd?: Snippet;
    /** Under the title, e.g. a line about the person. */
    children?: Snippet;
  } = $props();

  $effect(() => {
    pageMeta.title = phoneTitle ?? title;
    pageMeta.back = back ?? null;
    return () => {
      pageMeta.title = null;
      pageMeta.back = null;
    };
  });
</script>

{#if back && hero}
  <a class="crumb above" href={back.href}><ChevronLeft />{back.label}</a>
{/if}
<header class="page-head" class:show-on-phone={showOnPhone || hero} class:hero>
  {#if lead}<div class="lead">{@render lead()}</div>{/if}
  <div class="heading">
    {#if back && !hero}
      <a class="crumb" href={back.href}><ChevronLeft />{back.label}</a>
    {/if}
    {#if eyebrow}<div class="eyebrow">{eyebrow}</div>{/if}
    {#if titleEnd}
      <div class="title-row">
        <h1>{title}</h1>
        {@render titleEnd()}
      </div>
    {:else}
      <h1>{title}</h1>
    {/if}
    {#if children}<div class="below">{@render children()}</div>{/if}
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

  .title-row {
    display: flex;
    align-items: center;
    gap: var(--s1);
    min-width: 0;
  }

  .crumb.above {
    display: flex;
    width: max-content;
  }

  .below {
    margin-top: var(--s2);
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

  .hero {
    flex-wrap: nowrap;
    align-items: center;
    gap: var(--s6);
  }

  .hero .heading {
    flex: 1;
  }

  .hero .actions {
    align-self: flex-start;
  }

  @media (width <= 767px) {
    .page-head:not(.show-on-phone) {
      display: none;
    }

    .crumb,
    .crumb.above {
      display: none;
    }

    h1 {
      font-size: var(--t-2xl);
    }

    .hero {
      flex-direction: column;
      gap: var(--s3);
      text-align: center;
    }

    .hero .heading {
      width: 100%;
    }

    .hero .actions {
      align-self: stretch;
      justify-content: center;
      margin-left: 0;
    }
  }
</style>
