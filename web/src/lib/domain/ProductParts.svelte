<!--
  The parts under the top of the product's panel and of a gift's panel (ProductPeek), each a
  Fold with its count (the owner's note, 12 Dec): «Butikklenker» (ProductShops, with + for a
  new shop), «Historikk» (who got the product and when; a press opens that gift in the panel,
  one still blurred opens once shown), «Ønsket av» (WishedBy: a press opens the wish) and
  «Lignende produkter» (the product search on the name's first word, so a second copy from
  another shop shows up). Only real gifts are history: a suggestion (no recipient yet) is not
  one, and shows as one quiet line («Forslag til Jul 2026»); with no gifts there is no
  «Historikk». The product's panel opens «Butikklenker», «Historikk» and «Ønsket av»; a gift's
  panel (`gift`, left out of the history) opens none of them, as its own fields come first.
  Each is remembered open or closed per panel.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createQuery } from '@tanstack/svelte-query';
  import ArrowDownLeft from '@lucide/svelte/icons/arrow-down-left';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import Plus from '@lucide/svelte/icons/plus';
  import type { GiftParticipant, GiftProductDetail } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { familyQuery, productsQuery } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { formatKroner, formatList } from '#lib/ui/format.ts';
  import Fold from '#lib/ui/Fold.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import List from '#lib/ui/List.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Secret from '#lib/ui/Secret.svelte';
  import Status from '#lib/ui/Status.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { isShown } from '#lib/ui/secret.svelte.ts';
  import { stepLabel, stepTone } from './gift-plan.ts';
  import { isSuggestion, orderGift, suggestionLine, surpriseFor } from './gifts.ts';
  import { peekGift, productPeekLink } from './product-peek.svelte.ts';
  import ProductShops from './ProductShops.svelte';
  import WishedBy from './WishedBy.svelte';

  type Order = GiftProductDetail['orders'][number];

  let {
    detail,
    gift
  }: {
    detail: GiftProductDetail;
    /** The gift whose panel this is: not in its own history. */
    gift?: string;
  } = $props();
  const exclude = $derived(gift);
  /** Which panel: what starts open, and what is remembered. */
  const where = $derived(gift ? 'gift' : 'product');
  let adding = $state(false);
  let shopsFold = $state<{ expand: () => void }>();
  const shopCount = $derived((detail.product.url ? 1 : 0) + detail.links.length);

  const product = $derived(detail.product);
  const orders = $derived(detail.orders.filter((o) => o.uuid !== exclude && !isSuggestion(o)));
  const suggested = $derived(
    suggestionLine(detail.orders.filter((o) => o.uuid !== exclude && isSuggestion(o)))
  );

  const nameOf = (p: GiftParticipant) =>
    p.type === 'contact' ? [p.first_name, p.last_name].filter(Boolean).join(' ') : p.name;
  const given = (o: Order) => o.order_type === 'outgoing';

  // A gift for someone in the household is blurred until «Vis» (Secret), as on the plan.
  const family = createQuery(() => familyQuery());
  const household = $derived(
    new Set((family.data?.members ?? []).flatMap((m) => m.linked_contact_uuid ?? []))
  );

  /** «Ola og Kari» (got it from us) or «Mormor» (gave it to us; a name typed in «Fått»). */
  function whoOf(o: Order): string {
    const people = given(o) ? o.recipients : o.givers;
    if (people.length) return formatList(people.map(nameOf));
    return (!given(o) && o.giver_name) || t('gifts.productPage.unknown');
  }

  /**
   * «Gitt · Jul 2023», with the year when the occasion's name does not have it. «Gitt» only
   * once it is given; before that the status beside it says where it is («Idé», «Kjøpt»).
   */
  function whenOf(o: Order): string {
    const date = o.event_date ?? o.created_at;
    const year = date ? String(new Date(date).getFullYear()) : '';
    const what = o.event_name
      ? o.event_name.includes(year)
        ? o.event_name
        : `${o.event_name} ${year}`.trim()
      : year;
    const dir = !given(o)
      ? t('gifts.productPage.got')
      : o.status === 'given'
        ? t('gifts.productPage.given')
        : '';
    return [dir, what].filter(Boolean).join(' · ');
  }

  /** A gift in the history opens in the panel; from the product's own panel, with a way back. */
  function open(o: Order) {
    peekGift(orderGift(o, product), { secret: o.uuid, from: exclude ? null : product.uuid });
  }

  // Products with a similar name: the product search on the name's first real word.
  const word = $derived(product.name.split(/[^\p{L}\p{N}]+/u).find((w) => w.length >= 3) ?? '');
  const similarQuery = createQuery(() => ({
    ...productsQuery(word),
    enabled: word.length >= 3
  }));
  const similar = $derived(
    (similarQuery.data?.products ?? []).filter((p) => p.uuid !== product.uuid).slice(0, 5)
  );
</script>

<Fold
  bind:this={shopsFold}
  title={t('gifts.storeLinks')}
  count={shopCount}
  open={!gift}
  key="{where}:shops"
>
  {#snippet action()}
    <IconButton
      icon={Plus}
      size="sm"
      label={t('gifts.sheet.addLink')}
      aria-expanded={adding}
      onclick={() => {
        adding = !adding;
        // In a gift's panel the part starts closed: the field must show.
        if (adding) shopsFold?.expand();
      }}
    />
  {/snippet}
  {#key product.uuid}
    <ProductShops
      url={product.url}
      links={detail.links}
      product={product.uuid}
      price={product.default_price}
      bare
      bind:adding
    />
  {/key}
</Fold>

{#if orders.length}
  <Fold
    title={t('gifts.productPage.history')}
    count={orders.length}
    open={!gift}
    key="{where}:history"
  >
    <div class="rows">
      <List label={t('gifts.productPage.history')}>
        {#each orders as o (o.uuid)}
          {@const secret = surpriseFor(o, household)}
          <!-- Blurred, the row is not a button: «Vis» comes first. -->
          <Row onclick={secret && !isShown(o.uuid) ? undefined : () => open(o)} compact>
            {#snippet start()}
              <IconTile
                icon={given(o) ? ArrowUpRight : ArrowDownLeft}
                tone={given(o) ? 'primary' : 'grey'}
                size="sm"
              />
            {/snippet}
            <Secret
              key={o.uuid}
              hidden={Boolean(secret)}
              label={t('gifts.planner.secret', { name: secret ?? '' })}
            >
              <span class="who-got">{whoOf(o)}</span>
            </Secret>
            <span class="when">{whenOf(o)}</span>
            {#snippet end()}
              <span class="end">
                {#if o.price}<span class="amount">{formatKroner(o.price)}</span>{/if}
                {#if given(o) && o.status !== 'given' && o.status !== 'cancelled'}
                  <Status tone={stepTone(o.status)}>{stepLabel(o.status)}</Status>
                {/if}
              </span>
            {/snippet}
          </Row>
        {/each}
      </List>
    </div>
    {#if suggested}<p class="none">{suggested}</p>{/if}
  </Fold>
{:else if suggested}
  <p class="none">{suggested}</p>
{/if}

{#if detail.wishlist_items.length}
  <Fold
    title={t('gifts.productPage.wishedBy')}
    count={detail.wishlist_items.length}
    open={!gift}
    key="{where}:wishes"
  >
    <WishedBy items={detail.wishlist_items} title={t('gifts.productPage.wishedBy')} bare />
  </Fold>
{/if}

{#if similar.length}
  <Fold title={t('gifts.productPeek.similar')} count={similar.length} key="{where}:similar">
    <div class="rows">
      <List label={t('gifts.productPeek.similar')}>
        {#each similar as p (p.uuid)}
          <Row
            title={p.name}
            sub={p.default_price ? formatKroner(p.default_price) : undefined}
            href={resolve('/gifts/products/[uuid=uuid]', { uuid: p.uuid })}
            onclick={productPeekLink(p.uuid)}
            compact
          >
            {#snippet start()}<Thumb size="sm" src={mediaUrl(p.image_url)} />{/snippet}
          </Row>
        {/each}
      </List>
    </div>
  </Fold>
{/if}

<style>
  .none {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .rows {
    --card-pad: var(--s3);

    margin: 0 calc(-1 * var(--s3));
  }

  .who-got {
    font-size: var(--t-sm);
    font-weight: 550;
  }

  /* «Gitt · Jul 2025» under the name: where the gift comes from. */
  .when {
    display: block;
    color: var(--text-2);
    font-size: var(--t-xs);
  }

  .end {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .amount {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }
</style>
