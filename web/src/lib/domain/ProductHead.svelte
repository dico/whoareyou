<!--
  The top of the product's panel and of a gift's panel (ProductPeek): the picture (large in
  the PhotoViewer), the name, the price («Sist betalt …» when it has none) and «Brukt i N
  gaver» (real gifts only: a suggestion, with no recipient yet, is not one), then «Endre» (ProductSheet), «Åpne produkt» and ⋯ with «Slå sammen med et annet
  produkt» (MergeProductSheet). The shops and the rest are below it (ProductParts). A gift's
  panel adds «Bytt produkt» and «Dupliser gaven» to ⋯ (`onswap`, `oncopy`). A gift without a
  product shows its own title and picture, with «Koble til produkt» (`onlink`).
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import Copy from '@lucide/svelte/icons/copy';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Merge from '@lucide/svelte/icons/merge';
  import Package from '@lucide/svelte/icons/package';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import type { GiftProductDetail } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PhotoViewer from '#lib/ui/PhotoViewer.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import MergeProductSheet from './MergeProductSheet.svelte';
  import ProductSheet from './ProductSheet.svelte';
  import { isSuggestion } from './gifts.ts';

  let {
    detail,
    title = '',
    image = null,
    editLabel = t('gifts.productPage.edit'),
    onswap,
    oncopy,
    onlink,
    onmerged,
    ondeleted
  }: {
    /** The product (null: a gift without one, shown by `title` and `image`). */
    detail: GiftProductDetail | null;
    title?: string;
    image?: string | null;
    editLabel?: string;
    /** «Bytt produkt» in ⋯ (a gift's panel). */
    onswap?: () => void;
    /** «Dupliser gaven» in ⋯ (a gift's panel). */
    oncopy?: () => void;
    /** «Koble til produkt», for a gift without a product. */
    onlink?: () => void;
    /** After «Slå sammen», with the product that is left. */
    onmerged?: (into: string) => void;
    /** After «Slett produkt» in ProductSheet. */
    ondeleted?: () => void;
  } = $props();

  const product = $derived(detail?.product ?? null);
  const name = $derived(product?.name ?? title);
  const picture = $derived(mediaUrl(product ? product.image_url : image));
  const photos = $derived(picture ? [{ src: picture, alt: name }] : []);
  /** The gifts with it: a suggestion (no recipient yet) is not a gift. */
  const orders = $derived((detail?.orders ?? []).filter((o) => !isSuggestion(o)));
  /** Without a price of its own: what the newest gift with a price cost. Not for an amount. */
  const lastPaid = $derived.by(() => {
    if (product?.is_amount) return null;
    const o = orders.find((x) => x.price && Number(x.price) > 0);
    return o?.price ? { price: o.price, name: o.event_name ?? o.title } : null;
  });

  let viewerOpen = $state(false);
  let editOpen = $state(false);
  let mergeOpen = $state(false);
  const more = $derived<MenuItem[]>([
    ...(onswap ? [{ label: t('gifts.swapProduct'), icon: ArrowLeftRight, onselect: onswap }] : []),
    { label: t('gifts.planner.got.mergeProduct'), icon: Merge, onselect: () => (mergeOpen = true) },
    ...(oncopy ? [{ label: t('gifts.giftPeek.copy'), icon: Copy, onselect: oncopy }] : [])
  ]);
</script>

<div class="head">
  <div class="hero">
    {#if picture}
      <button
        type="button"
        class="picture"
        aria-label={t('gifts.productPage.openImage')}
        onclick={() => (viewerOpen = true)}
      >
        <Thumb size="fill" src={picture} alt={name} />
      </button>
    {/if}
    <div class="who">
      <h2>{name}</h2>
      {#if product}
        {@const used = orders.length
          ? orders.length === 1
            ? t('gifts.productPage.usedOne')
            : t('gifts.productPage.used', { count: orders.length })
          : ''}
        {#if product.default_price}
          <p class="line"><b>{formatKroner(product.default_price)}</b>{used ? ` · ${used}` : ''}</p>
        {:else if lastPaid}
          <p class="line">
            {t('gifts.lastPaid', { price: formatKroner(lastPaid.price), name: lastPaid.name })}{used
              ? ` · ${used}`
              : ''}
          </p>
        {:else if used}
          <p class="line">{used}</p>
        {/if}
      {/if}
    </div>
  </div>

  {#if product?.description}<p class="desc">{product.description}</p>{/if}

  {#if product}
    <div class="actions">
      <Button icon={PenLine} onclick={() => (editOpen = true)}>{editLabel}</Button>
      <Button
        href={resolve('/gifts/products/[uuid=uuid]', { uuid: product.uuid })}
        iconEnd={ArrowRight}
      >
        {t('gifts.productPeek.open')}
      </Button>
      <Menu label={t('ui.moreActions')} items={more}>
        {#snippet trigger(props)}
          <IconButton icon={Ellipsis} label={t('ui.moreActions')} {...props} />
        {/snippet}
      </Menu>
    </div>
  {:else if onlink || oncopy}
    <div class="actions">
      {#if onlink}
        <Button icon={Package} onclick={onlink}>{t('gifts.planner.got.linkProduct')}</Button>
      {/if}
      {#if oncopy}
        <Button icon={Copy} onclick={oncopy}>{t('gifts.giftPeek.copy')}</Button>
      {/if}
    </div>
  {/if}
</div>

{#if picture}
  <PhotoViewer bind:open={viewerOpen} title={name} {photos} />
{/if}
{#if product}
  <ProductSheet bind:open={editOpen} uuid={product.uuid} {ondeleted} />
  <MergeProductSheet
    bind:open={mergeOpen}
    product={{ uuid: product.uuid, name: product.name }}
    {onmerged}
  />
{/if}

<style>
  .head {
    display: grid;
    gap: var(--s4);
  }

  .hero {
    display: flex;
    align-items: center;
    gap: var(--s4);
  }

  .picture {
    flex: none;
    width: 96px;
    padding: 0;
    border-radius: var(--radius-md);
  }

  button.picture:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .who {
    display: grid;
    flex: 1;
    gap: var(--s1);
    min-width: 0;
  }

  h2 {
    font-size: var(--t-lg);
    font-weight: 650;
    overflow-wrap: anywhere;
  }

  .line,
  .desc {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .line b {
    color: var(--text);
    font-weight: 650;
  }

  /* Air between the buttons and the parts below (the owner's notes, 11 Dec) */
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-bottom: var(--s3);
  }

  .actions:last-child {
    margin-bottom: 0;
  }
</style>
