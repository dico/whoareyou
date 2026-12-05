<!--
  The gift pages' sub-navigation: Planlegging, Hendelser, Ønskelister, Produkter.
  Pills that scroll sideways on a phone. Design: _design/a-oversikt/03-gaver.html ".sub-nav".
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Segmented from '#lib/ui/Segmented.svelte';

  type Section = 'planning' | 'events' | 'wishlists' | 'products';
  let { current }: { current: Section } = $props();

  const options = $derived([
    { value: 'planning' as const, label: t('gifts.planning'), href: resolve('/gifts') },
    { value: 'events' as const, label: t('gifts.events'), href: resolve('/gifts/events') },
    { value: 'wishlists' as const, label: t('gifts.wishlists'), href: resolve('/gifts/wishlists') },
    { value: 'products' as const, label: t('gifts.products'), href: resolve('/gifts/products') }
  ]);
</script>

<div class="nav">
  <Segmented nav label={t('gifts.title')} value={current} {options} />
</div>

<style>
  .nav {
    margin-bottom: var(--s5);
  }

  @media (width <= 767px) {
    .nav {
      margin-bottom: var(--s4);
    }
  }
</style>
