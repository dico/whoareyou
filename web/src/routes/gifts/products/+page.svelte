<!--
  Produkter: the things gifts and wishes are, with picture, price and where to buy them.
  Search by name; a product opens with its shop links, who got it and who wishes for it.
-->
<script lang="ts">
  import { createQuery, keepPreviousData } from '@tanstack/svelte-query';
  import Package from '@lucide/svelte/icons/package';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import { mediaUrl } from '#lib/api/media.ts';
  import { productsQuery } from '#lib/api/queries/gifts.ts';
  import GiftsNav from '#lib/domain/GiftsNav.svelte';
  import ProductSheet from '#lib/domain/ProductSheet.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import Input from '#lib/ui/Input.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';

  let query = $state('');
  let settled = $state('');
  // Search when typing pauses, not on every key.
  $effect(() => {
    const next = query.trim();
    const timer = setTimeout(() => (settled = next), 200);
    return () => clearTimeout(timer);
  });

  const products = createQuery(() => ({
    ...productsQuery(settled),
    placeholderData: keepPreviousData
  }));

  let sheetOpen = $state(false);
  let editing = $state<string | null>(null);

  function open(uuid: string | null) {
    editing = uuid;
    sheetOpen = true;
  }
</script>

<PageHeader
  eyebrow={t('gifts.title')}
  title={t('gifts.products')}
  phoneTitle={t('gifts.title')}
  showOnPhone
>
  {#snippet actions()}
    <Button variant="primary" icon={Plus} onclick={() => open(null)}>
      {t('gifts.newProduct')}
    </Button>
  {/snippet}
</PageHeader>

<GiftsNav current="products" />

<div class="search">
  <Input
    label={t('gifts.productSearch')}
    hideLabel
    type="search"
    icon={Search}
    placeholder={t('gifts.productSearch')}
    bind:value={query}
  />
</div>

{#if !products.data}
  <Skeleton lines={6} />
{:else if !products.data.products.length}
  <Card>
    <EmptyState
      icon={Package}
      title={settled ? t('ui.noMatches') : t('gifts.noProducts')}
      text={settled ? undefined : t('gifts.plan.productsText')}
    />
  </Card>
{:else}
  <ul class="grid">
    {#each products.data.products as product (product.uuid)}
      <li>
        <button type="button" class="product" onclick={() => open(product.uuid)}>
          <Thumb size="lg" src={mediaUrl(product.image_url)} />
          <span class="name">{product.name}</span>
          {#if product.default_price}
            <span class="price">{formatKroner(product.default_price)}</span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>
{/if}

<ProductSheet bind:open={sheetOpen} uuid={editing} />

<style>
  .search {
    max-width: 28rem;
    margin-bottom: var(--s5);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
    gap: var(--s3);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .product {
    display: grid;
    gap: var(--s2);
    align-content: start;
    justify-items: start;
    width: 100%;
    height: 100%;
    padding: var(--s3);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    text-align: left;
    transition: background var(--fast);
  }

  .product:hover {
    background: var(--surface-hover);
  }

  .name {
    display: -webkit-box;
    overflow: hidden;
    font-weight: 550;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  .price {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  @media (width <= 767px) {
    .grid {
      grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
    }
  }
</style>
