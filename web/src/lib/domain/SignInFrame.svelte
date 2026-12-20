<!--
  The page around signing in, accepting an invitation and choosing a new password, without the
  app's menus (nothing behind it is open yet): the logo's colours on the left (BrandPanel) and
  the form on the right, without a card. Below 880px the colours become a band on top and the
  page scrolls as a whole. It says as little as it can about what the app keeps, since anyone
  can open it. Design: _design/login/b-delt.html.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import BrandPanel from '#lib/ui/BrandPanel.svelte';

  let {
    pitch,
    children
  }: {
    /** The words on the colours (the family portal has its own). */
    pitch?: string;
    children: Snippet;
  } = $props();
</script>

<div class="screen">
  <BrandPanel pitch={pitch ?? t('signIn.pitch')} />
  <main class="pane">
    <div class="content">{@render children()}</div>
  </main>
</div>

<style>
  .screen {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    min-height: 100dvh;
    background: var(--surface);
  }

  .pane {
    display: grid;
    place-items: center;
    padding: var(--s10) var(--s6);
  }

  .content {
    display: grid;
    gap: var(--s5);
    width: 100%;
    max-width: 22.5rem;
  }

  .content :global(h1) {
    font-size: var(--t-3xl);
    letter-spacing: -0.03em;
    line-height: 1.1;
  }

  @media (width < 880px) {
    .screen {
      grid-template-rows: auto 1fr;
      grid-template-columns: minmax(0, 1fr);
    }

    .pane {
      place-items: start center;
      padding: var(--s8) var(--s5) var(--s10);
    }

    .content :global(h1) {
      font-size: var(--t-2xl);
    }
  }
</style>
