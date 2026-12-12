<!--
  Handleliste: what is left to buy for every occasion, by shop (ShoppingList). For the phone in
  town; the gifts are planned on the occasions, and a product's shop is chosen in its panel.
-->
<script lang="ts">
  import GiftsNav from '#lib/domain/GiftsNav.svelte';
  import ShoppingList from '#lib/domain/ShoppingList.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
</script>

<GiftsNav current="shopping" />
<PageHeader title={t('gifts.shopping.title')} phoneTitle={t('gifts.title')} showOnPhone />

<ShoppingList />
