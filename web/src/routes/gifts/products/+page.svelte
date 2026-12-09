<!--
  Produkter: the things gifts and wishes are, with picture, price and where to buy them.
  Search by name; a card shows the picture, price and how many gifts it has been, and opens
  the product's panel (ProductPeek: shop links, who got it, who wishes for it, «Endre», «Slå
  sammen»); ⌘/Ctrl-click and «Åpne siden» in the panel open its page (/gifts/products/<uuid>).
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createQuery, keepPreviousData } from '@tanstack/svelte-query';
  import Package from '@lucide/svelte/icons/package';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import { mediaUrl } from '#lib/api/media.ts';
  import { productsQuery } from '#lib/api/queries/gifts.ts';
  import GiftsNav from '#lib/domain/GiftsNav.svelte';
  import { productPeekLink } from '#lib/domain/product-peek.svelte.ts';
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
</script>

<GiftsNav current="products" />
<PageHeader title={t('gifts.products')} phoneTitle={t('gifts.title')} showOnPhone>
  {#snippet actions()}
    <Button variant="primary" icon={Plus} onclick={() => (sheetOpen = true)}>
      {t('gifts.newProduct')}
    </Button>
  {/snippet}
</PageHeader>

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
        <a
          class="product"
          href={resolve('/gifts/products/[uuid=uuid]', { uuid: product.uuid })}
          onclick={productPeekLink(product.uuid)}
        >
          <Thumb size="fill" src={mediaUrl(product.image_url)} />
          <span class="name" title={product.name}>{product.name}</span>
          <span class="meta">
            {#if product.default_price}
              <span class="price">{formatKroner(product.default_price)}</span>
            {/if}
            {#if product.gift_count}
              <span class="used">
                {product.gift_count === 1
                  ? t('gifts.productPage.usedOne')
                  : t('gifts.productPage.used', { count: product.gift_count })}
              </span>
            {/if}
          </span>
        </a>
      </li>
    {/each}
  </ul>
{/if}

<ProductSheet bind:open={sheetOpen} />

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

  /* A card: the picture as a square the width of the card, the name on two lines, then
     price and how many gifts it has been. Every card has the same shape. */
  .product {
    display: grid;
    grid-template-rows: auto auto 1fr;
    gap: var(--s2);
    height: 100%;
    padding: var(--s2) var(--s2) var(--s3);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    text-align: left;
    transition:
      background var(--fast),
      border-color var(--fast);
  }

  .product:hover {
    border-color: var(--border-strong);
    background: var(--surface-hover);
  }

  .name {
    display: -webkit-box;
    min-height: 2.6em;
    padding: 0 var(--s1);
    overflow: hidden;
    font-size: var(--t-sm);
    font-weight: 550;
    line-height: 1.3;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: space-between;
    gap: 0 var(--s2);
    padding: 0 var(--s1);
    font-size: var(--t-xs);
  }

  .price {
    color: var(--text);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .used {
    color: var(--text-3);
  }

  @media (width <= 767px) {
    .grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--s2);
    }
  }
</style>
