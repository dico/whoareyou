<!--
  Pages for anyone with a link, without a login: a shared wishlist (/w/<token>). The root
  layout leaves out the app around them (menus, search, the bell, realtime) for these paths
  (nav.ts isPublicPath). A column made for the phone, with where it was shared from at the
  bottom. Search engines are asked to stay away, and the address, which is the secret, is
  not sent to the shops the page shows pictures from or links to.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { asset } from '$app/paths';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let { children }: { children: Snippet } = $props();
</script>

<svelte:head>
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
</svelte:head>

<div class="public">
  <main>{@render children()}</main>
  <footer>
    <img src={asset('logo.svg')} alt="" />
    {t('gifts.public.footer')}
  </footer>
</div>

<style>
  .public {
    display: flex;
    flex-direction: column;
    max-width: 60rem;
    min-height: 100dvh;
    margin: 0 auto;
    padding: var(--s8) var(--s4) var(--s6);
  }

  main {
    flex: 1;
  }

  footer {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--s2);
    margin-top: var(--s10);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  footer img {
    width: var(--s5);
    height: var(--s5);
  }

  @media (width >= 768px) {
    .public {
      padding-top: var(--s12);
    }
  }
</style>
