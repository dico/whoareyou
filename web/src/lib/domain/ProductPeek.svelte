<!--
  Hurtigvisning of a product or a gift: a panel at the right (a sheet from the bottom on a
  phone), so it can be looked at and changed without leaving the page (the owner's notes, 9
  and 12 Dec; like PersonPeek). A product (peekProduct: the product list, «Forslag», a product
  elsewhere) has its picture, price, «Endre», «Åpne produkt» and ⋯ «Slå sammen …» (ProductHead),
  then its shops, who got it, who wishes for it and similar products, each folded (ProductParts). A gift
  (peekGift: the plan, «Fått», a product's history) has its product on top and its own fields
  under it (GiftPeek); opened from a product's history, the back arrow goes to the product.
  Mounted once in the app layout (product-peek.svelte.ts). The frame is PeekPanel: Escape, ×,
  a press outside (phone) or going to another page closes it, and so does a person's panel
  opening.
-->
<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import { createQuery } from '@tanstack/svelte-query';
  import { ApiError } from '#lib/api/client.ts';
  import { familyQuery, productQuery } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import PeekPanel from '#lib/ui/PeekPanel.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { isShown } from '#lib/ui/secret.svelte.ts';
  import GiftPeek from './GiftPeek.svelte';
  import { giftTitle } from './gift-plan.ts';
  import { surpriseFor } from './gifts.ts';
  import { peekState } from './peek.svelte.ts';
  import {
    closeProductPeek,
    peekProduct,
    productPeekOpen,
    productPeekState
  } from './product-peek.svelte.ts';
  import ProductHead from './ProductHead.svelte';
  import ProductParts from './ProductParts.svelte';
  import { errorText } from './error-text.ts';

  const gift = $derived(productPeekState.gift);
  const uuid = $derived(gift ? '' : productPeekState.uuid);
  const open = $derived(productPeekOpen());
  const detail = createQuery(() => ({ ...productQuery(uuid), enabled: uuid !== '' }));
  const data = $derived(uuid ? detail.data : undefined);
  const notFound = $derived(detail.error instanceof ApiError && detail.error.status === 404);

  // A surprise for someone in the household is not named, not even to a screen reader.
  const family = createQuery(() => ({ ...familyQuery(), enabled: gift !== null }));
  const household = $derived(
    new Set((family.data?.members ?? []).flatMap((m) => m.linked_contact_uuid ?? []))
  );
  const label = $derived.by(() => {
    if (gift) {
      return surpriseFor(gift.seed, household) && !isShown(gift.secret)
        ? t('gifts.giftPeek.title')
        : t('gifts.giftPeek.of', { title: giftTitle(gift.seed) });
    }
    return data
      ? t('gifts.productPeek.of', { name: data.product.name })
      : t('gifts.productPeek.title');
  });
  const from = $derived(gift?.from ?? null);

  // A person's panel and this one share the right side: the newest wins.
  $effect(() => {
    if (peekState.stack.length) closeProductPeek();
  });
  afterNavigate(() => closeProductPeek());
</script>

<PeekPanel
  {open}
  {label}
  kicker={gift ? t('gifts.giftPeek.title') : t('gifts.productPeek.title')}
  current={gift ? `gift:${gift.uuid}` : uuid}
  backLabel={t('gifts.giftPeek.back')}
  onback={from ? () => peekProduct(from) : undefined}
  onclose={closeProductPeek}
>
  {#if gift}
    {#key gift.uuid}
      <GiftPeek at={gift} />
    {/key}
  {:else if data}
    <ProductHead detail={data} onmerged={peekProduct} ondeleted={closeProductPeek} />
    <ProductParts detail={data} />
  {:else if detail.isError}
    <EmptyState
      compact
      title={notFound ? t('gifts.productPeek.notFound') : errorText(detail.error)}
    />
  {:else if uuid}
    <div class="hero" aria-hidden="true">
      <Skeleton shape="block" width="96px" size="96px" />
      <div class="who"><Skeleton lines={2} /></div>
    </div>
    <Skeleton lines={4} />
  {/if}
</PeekPanel>

<style>
  .hero {
    display: flex;
    align-items: center;
    gap: var(--s4);
  }

  .who {
    flex: 1;
    min-width: 0;
  }
</style>
