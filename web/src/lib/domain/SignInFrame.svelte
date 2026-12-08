<!--
  The plain page around signing in and accepting an invitation: the logo and a card in the
  middle, without the app's menus (nothing behind it is open yet). Phone first: the card
  fills the width, and the page scrolls as a whole.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { asset } from '$app/paths';
  import Card from '#lib/ui/Card.svelte';

  let { children, below }: { children: Snippet; below?: Snippet } = $props();
</script>

<div class="screen">
  <div class="column">
    <p class="brand">
      <img src={asset('logo.svg')} alt="" width="36" height="36" />
      <span>WhoareYou</span>
    </p>
    <Card pad>
      <div class="content">{@render children()}</div>
    </Card>
    {#if below}<div class="below">{@render below()}</div>{/if}
  </div>
</div>

<style>
  .screen {
    display: grid;
    min-height: 100dvh;
    padding: var(--s8) var(--s4);
    background: var(--bg);
  }

  .column {
    display: grid;
    align-content: start;
    gap: var(--s5);
    width: 100%;
    max-width: 26rem;
    margin: 0 auto;
  }

  @media (width >= 768px) {
    .column {
      align-content: center;
    }
  }

  .brand {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--s2);
    font-size: var(--t-xl);
    font-weight: 700;
  }

  .content {
    display: grid;
    gap: var(--s4);
  }

  .below {
    color: var(--text-2);
    font-size: var(--t-sm);
    text-align: center;
  }
</style>
