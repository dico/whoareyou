<!--
  A gift in the panel (ProductPeek, peekGift): its product on top (ProductHead: the picture,
  the price, «Endre produkt», «Åpne produkt», ⋯ with «Bytt produkt», «Slå sammen …» and
  «Dupliser gaven», and the shops), then «Gaven» with the gift's own fields, changed in place
  (GiftFields), and the product's shops, other gifts, wishes and similar products, folded
  (ProductParts). A gift without a product shows
  its title, with «Koble til produkt». The gift is read from the plan it was opened on, else
  from its product's history, else as the page had it. A surprise for someone in the household
  shows only the product, blurred, until «Vis» (on the plan row it came from, or here).
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import type { GiftCard, GiftPlanning } from '#contracts';
  import { familyQuery, planningQuery, productQuery } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Secret from '#lib/ui/Secret.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { isShown } from '#lib/ui/secret.svelte.ts';
  import GiftFields from './GiftFields.svelte';
  import GiftSheet from './GiftSheet.svelte';
  import { giftTitle } from './gift-plan.ts';
  import { orderGift, surpriseFor } from './gifts.ts';
  import ProductHead from './ProductHead.svelte';
  import ProductParts from './ProductParts.svelte';
  import { closeProductPeek, updatePeekedGift, type GiftAt } from './product-peek.svelte.ts';
  import SwapProductSheet from './SwapProductSheet.svelte';

  let { at }: { at: GiftAt } = $props();

  /** The gift on a plan: a recipient's row, «Fått» or «Forslag». */
  function onPlan(plan: GiftPlanning | undefined, uuid: string): GiftCard | undefined {
    if (!plan) return undefined;
    for (const r of plan.recipients) {
      const g = r.gifts.find((x) => x.uuid === uuid);
      if (g) return g;
    }
    return (
      plan.received.find((x) => x.uuid === uuid) ?? plan.shared_ideas.find((x) => x.uuid === uuid)
    );
  }

  // The plan it was opened on (else the next occasion's), which also has the occasions.
  const planning = createQuery(() => planningQuery(at.plan?.event ?? null));
  const fromPlan = $derived(onPlan(planning.data, at.uuid));
  const productUuid = $derived((fromPlan ?? at.seed).product_uuid ?? '');
  const detail = createQuery(() => ({
    ...productQuery(productUuid),
    enabled: productUuid !== ''
  }));
  const order = $derived(detail.data?.orders.find((o) => o.uuid === at.uuid));
  const fromOrder = $derived.by((): GiftCard | undefined => {
    if (!order || !detail.data) return undefined;
    const { shop, from_wishlist, ours } = at.seed;
    return { ...orderGift(order, detail.data.product), shop, from_wishlist, ours };
  });
  /** The freshest copy found so far: kept while a new source loads (another occasion). */
  let latest: GiftCard | null = null;
  const gift = $derived.by((): GiftCard => {
    const found = fromPlan ?? fromOrder;
    if (found) latest = found;
    return found ?? latest ?? at.seed;
  });
  const product = $derived(gift.product_uuid ? (detail.data ?? null) : null);
  const loading = $derived(gift.product_uuid !== null && detail.isPending);

  // A gift for someone in the household, not given yet: blurred until «Vis».
  const family = createQuery(() => familyQuery());
  const household = $derived(
    new Set((family.data?.members ?? []).flatMap((m) => m.linked_contact_uuid ?? []))
  );
  const surprise = $derived(surpriseFor(gift, household));
  const veiled = $derived(Boolean(surprise) && !isShown(at.secret));

  let copyOpen = $state(false);
  let swapOpen = $state(false);
</script>

{#if loading}
  <div class="loading" aria-hidden="true">
    <Skeleton shape="block" width="96px" size="96px" />
    <div class="lines"><Skeleton lines={2} /></div>
  </div>
  <Skeleton lines={6} />
{:else if veiled}
  <Secret key={at.secret} label={t('gifts.planner.secret', { name: surprise ?? '' })} block>
    <ProductHead detail={product} title={giftTitle(gift)} image={gift.image} />
  </Secret>
{:else}
  <ProductHead
    detail={product}
    title={giftTitle(gift)}
    image={gift.image}
    editLabel={t('gifts.giftPeek.editProduct')}
    onswap={() => (swapOpen = true)}
    oncopy={() => (copyOpen = true)}
    onlink={() => (swapOpen = true)}
    onmerged={(into: string) => updatePeekedGift({ product_uuid: into })}
  />
  <GiftFields
    {gift}
    plan={at.plan}
    occasions={planning.data?.occasions ?? []}
    eventName={order?.event_name ?? null}
    onmoved={(event: string) => updatePeekedGift({ event_uuid: event || null })}
    ondeleted={closeProductPeek}
  />
  {#if product}
    <ProductParts detail={product} gift={gift.uuid} />
  {/if}
{/if}

<GiftSheet bind:open={copyOpen} copyOf={gift} occasions={planning.data?.occasions ?? []} />
<SwapProductSheet
  bind:open={swapOpen}
  {gift}
  onswapped={(p: { uuid: string; name: string }) =>
    updatePeekedGift({ product_uuid: p.uuid, title: p.name })}
/>

<style>
  .loading {
    display: flex;
    align-items: center;
    gap: var(--s4);
  }

  .lines {
    flex: 1;
  }
</style>
