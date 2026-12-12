<!--
  The gift section's bar, above the page's own heading: «Gaver» and its parts, Anledninger,
  Ønskelister, Produkter and Handleliste. It sits over the heading so it reads as where you are in the
  app, not as a switch inside an occasion (the owner's note, 8 Dec). Wish lists and products
  are the family's, not an occasion's. A tab is underlined on its own list only; on a page under
  it (an occasion, a product) the tab is just darker, so it reads as the way to the list with
  «Ny anledning», not as where you are (the owner's note, 9 Dec).
  «Gaver» is the section's title, with its icon and a line after it, so it does not look like
  one of the tabs; it is a link to /gifts (the next occasion). Scrolls sideways on a phone,
  where the top bar already says «Gaver».
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import Gift from '@lucide/svelte/icons/gift';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  type Section = 'events' | 'wishlists' | 'products' | 'shopping';
  let { current }: { current: Section } = $props();

  const items = $derived([
    { value: 'events', label: t('gifts.planner.occasions'), href: resolve('/gifts/events') },
    { value: 'wishlists', label: t('gifts.wishlists'), href: resolve('/gifts/wishlists') },
    { value: 'products', label: t('gifts.products'), href: resolve('/gifts/products') },
    { value: 'shopping', label: t('gifts.shopping.title'), href: resolve('/gifts/shopping') }
  ]);
</script>

<nav class="section" aria-label={t('gifts.title')}>
  <a class="name" href={resolve('/gifts')} title={t('gifts.planner.toNext')}>
    <span class="icon"><Gift /></span>{t('gifts.title')}
  </a>
  {#each items as item (item.value)}
    <a
      class="tab"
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

  /* The title: an icon tile and the name, then a line; not a tab (no underline, no hover box). */
  .name {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin-right: var(--s3);
    padding-right: var(--s4);
    border-right: var(--hairline) solid var(--border);
    color: var(--text);
    font-size: var(--t-md);
    font-weight: 700;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }

  .name:hover {
    color: var(--primary);
  }

  .icon {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: var(--radius-sm);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .icon :global(.lucide) {
    width: 15px;
    height: 15px;
  }

  .tab {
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

  .tab:hover {
    color: var(--text);
  }

  .tab[aria-current] {
    color: var(--text);
  }

  .tab[aria-current='page'] {
    border-color: var(--primary);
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
