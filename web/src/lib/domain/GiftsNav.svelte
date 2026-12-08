<!--
  The gift section's bar, above the page's own heading: «Gaver» and its parts, Anledninger,
  Ønskelister and Produkter. It sits over the heading so it reads as where you are in the
  app, not as a switch inside an occasion (the owner's note, 8 Dec). Wish lists and products
  are the family's, not an occasion's. An occasion's page has «Anledninger» marked.
  Scrolls sideways on a phone, where the top bar already says «Gaver».
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  type Section = 'events' | 'wishlists' | 'products';
  let { current }: { current: Section } = $props();

  const items = $derived([
    { value: 'events', label: t('gifts.planner.occasions'), href: resolve('/gifts/events') },
    { value: 'wishlists', label: t('gifts.wishlists'), href: resolve('/gifts/wishlists') },
    { value: 'products', label: t('gifts.products'), href: resolve('/gifts/products') }
  ]);
</script>

<nav class="section" aria-label={t('gifts.title')}>
  <span class="name">{t('gifts.title')}</span>
  {#each items as item (item.value)}
    <a
      href={item.href}
      aria-current={item.value === current
        ? page.url.pathname === item.href
          ? 'page'
          : 'true'
        : undefined}
    >
      {item.label}
    </a>
  {/each}
</nav>

<style>
  .section {
    display: flex;
    align-items: center;
    gap: var(--s1);
    margin-bottom: var(--s5);
    overflow-x: auto;
    border-bottom: var(--hairline) solid var(--border);
    scrollbar-width: none;
  }

  .name {
    margin-right: var(--s3);
    color: var(--text);
    font-size: var(--t-sm);
    font-weight: 650;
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

  a[aria-current] {
    border-color: var(--primary);
    color: var(--text);
  }

  @media (width <= 767px) {
    .section {
      margin-bottom: var(--s4);
    }

    .name {
      display: none;
    }
  }
</style>
