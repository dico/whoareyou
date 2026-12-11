<!--
  Hurtigvisning of a product: a panel at the right (a sheet from the bottom on a phone), so a
  product's name in the gift plan, «Fått», «Tidligere år» or the product list can be looked at
  without leaving the page (the owner's note, 9 Dec; like PersonPeek). The picture (large in
  the PhotoViewer), the price, «Endre» (ProductSheet), «Åpne siden» and ⋯ with «Slå sammen
  med et annet produkt» (MergeProductSheet), as in a wish's panel; the shops (ProductShops,
  folded when there are several), who got it and when (a press opens that gift's sheet; one
  still blurred opens once shown), who wishes for it (a press opens the wish, WishPeek), and
  products with a similar name (the product search on the name's first word, so a second
  copy from another shop shows up). Opened with peekProduct(uuid)
  (product-peek.svelte.ts) and mounted once in the app layout; it uses the product page's
  query. The frame is PeekPanel: Escape, ×, a press outside (phone) or going to another page
  closes it, and so does a person's panel opening.
-->
<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { createQuery } from '@tanstack/svelte-query';
  import ArrowDownLeft from '@lucide/svelte/icons/arrow-down-left';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Merge from '@lucide/svelte/icons/merge';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import type { GiftCard, GiftParticipant, GiftProductDetail } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import {
    familyQuery,
    planningQuery,
    productQuery,
    productsQuery
  } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatKroner, formatList } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PeekPanel from '#lib/ui/PeekPanel.svelte';
  import PhotoViewer from '#lib/ui/PhotoViewer.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Secret from '#lib/ui/Secret.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { isShown } from '#lib/ui/secret.svelte.ts';
  import { stepLabel, stepTone } from './gift-plan.ts';
  import GiftSheet from './GiftSheet.svelte';
  import MergeProductSheet from './MergeProductSheet.svelte';
  import { peekState } from './peek.svelte.ts';
  import {
    closeProductPeek,
    peekProduct,
    productPeekLink,
    productPeekState
  } from './product-peek.svelte.ts';
  import ProductSheet from './ProductSheet.svelte';
  import ProductShops from './ProductShops.svelte';
  import WishedBy from './WishedBy.svelte';
  import { errorText } from './error-text.ts';

  type Order = GiftProductDetail['orders'][number];

  const uuid = $derived(productPeekState.uuid);
  const open = $derived(uuid !== '');
  const detail = createQuery(() => ({ ...productQuery(uuid), enabled: open }));
  const data = $derived(open ? detail.data : undefined);
  const product = $derived(data?.product ?? null);
  const notFound = $derived(detail.error instanceof ApiError && detail.error.status === 404);
  const pageHref = $derived(open ? resolve('/gifts/products/[uuid=uuid]', { uuid }) : '');

  const picture = $derived(mediaUrl(product?.image_url ?? null));
  const photos = $derived(picture ? [{ src: picture, alt: product?.name ?? '' }] : []);
  const orders = $derived(data?.orders ?? []);
  const wishes = $derived(data?.wishlist_items ?? []);
  /** Without a price of its own: what the newest gift with a price cost. */
  const lastPaid = $derived.by(() => {
    const o = orders.find((x) => x.price && Number(x.price) > 0);
    return o?.price ? { price: o.price, name: o.event_name ?? o.title } : null;
  });

  const nameOf = (p: GiftParticipant) =>
    p.type === 'contact' ? [p.first_name, p.last_name].filter(Boolean).join(' ') : p.name;
  const given = (o: Order) => o.order_type === 'outgoing';

  // A gift for someone in the household is blurred until «Vis» (Secret), as on the page.
  const family = createQuery(() => ({ ...familyQuery(), enabled: open }));
  const household = $derived(
    new Set((family.data?.members ?? []).flatMap((m) => m.linked_contact_uuid ?? []))
  );
  const secretFor = (o: Order) =>
    given(o) && o.status !== 'given' && o.recipients.some((p) => household.has(p.uuid))
      ? formatList(o.recipients.filter((p) => household.has(p.uuid)).map(nameOf))
      : null;

  /** «Gitt til Ola og Kari» or «Fått fra Mormor». */
  function whoOf(o: Order): string {
    const people = given(o) ? o.recipients : o.givers;
    if (people.length) return formatList(people.map(nameOf));
    // «Idéer uten mottaker» on the plan
    return given(o) && o.status === 'idea'
      ? t('gifts.productPage.noRecipient')
      : t('gifts.productPage.unknown');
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

  // Products with a similar name: the product search on the name's first real word.
  const word = $derived(
    (product?.name ?? '').split(/[^\p{L}\p{N}]+/u).find((w) => w.length >= 3) ?? ''
  );
  const similarQuery = createQuery(() => ({
    ...productsQuery(word),
    enabled: open && word.length >= 3
  }));
  const similar = $derived(
    open ? (similarQuery.data?.products ?? []).filter((p) => p.uuid !== uuid).slice(0, 5) : []
  );

  let viewerOpen = $state(false);
  let editOpen = $state(false);
  let mergeOpen = $state(false);
  const more: MenuItem[] = [
    { label: t('gifts.planner.got.mergeProduct'), icon: Merge, onselect: () => (mergeOpen = true) }
  ];

  // A gift in the history opens in its sheet, to see where it comes from or put it right.
  let gift = $state<GiftCard | null>(null);
  let giftOpen = $state(false);
  const plan = createQuery(() => ({ ...planningQuery(null), enabled: giftOpen }));
  function openGift(o: Order) {
    if (!product) return;
    gift = {
      uuid: o.uuid,
      title: o.title,
      status: o.status,
      order_type: o.order_type,
      price: o.price,
      image: product.image_url,
      product_uuid: product.uuid,
      event_uuid: o.event_uuid,
      from_wishlist: false,
      ours: given(o),
      notes: o.notes,
      visibility: o.visibility,
      chosen: o.status !== 'idea',
      giver_name: o.giver_name,
      shop: null,
      givers: o.givers,
      recipients: o.recipients
    };
    giftOpen = true;
  }

  // A person's panel and this one share the right side: the newest wins.
  $effect(() => {
    if (peekState.stack.length) closeProductPeek();
  });
  afterNavigate(() => closeProductPeek());
</script>

<PeekPanel
  {open}
  label={product ? t('gifts.productPeek.of', { name: product.name }) : t('gifts.productPeek.title')}
  kicker={t('gifts.productPeek.title')}
  current={uuid}
  onclose={closeProductPeek}
>
  {#if product}
    <div class="hero">
      {#if picture}
        <button
          type="button"
          class="picture"
          aria-label={t('gifts.productPage.openImage')}
          onclick={() => (viewerOpen = true)}
        >
          <Thumb size="fill" src={picture} alt={product.name} />
        </button>
      {/if}
      <div class="who">
        <h2>{product.name}</h2>
        <p class="line">
          {#if product.default_price}
            <b>{formatKroner(product.default_price)}</b> ·
          {:else if lastPaid}
            {t('gifts.lastPaid', { price: formatKroner(lastPaid.price), name: lastPaid.name })} ·
          {/if}
          {orders.length === 1
            ? t('gifts.productPage.usedOne')
            : t('gifts.productPage.used', { count: orders.length })}
        </p>
      </div>
    </div>

    {#if product.description}<p class="desc">{product.description}</p>{/if}

    <div class="actions">
      <Button icon={PenLine} onclick={() => (editOpen = true)}>
        {t('gifts.productPage.edit')}
      </Button>
      <Button href={pageHref} iconEnd={ArrowRight}>{t('gifts.productPeek.open')}</Button>
      <Menu label={t('ui.moreActions')} items={more}>
        {#snippet trigger(props)}
          <IconButton icon={Ellipsis} label={t('ui.moreActions')} {...props} />
        {/snippet}
      </Menu>
    </div>

    {#key uuid}
      <ProductShops url={product.url} links={data?.links ?? []} product={product.uuid} />
    {/key}

    <section class="part">
      <h3>{t('gifts.productPage.history')}</h3>
      {#if orders.length}
        <div class="rows">
          <List label={t('gifts.productPage.history')}>
            {#each orders as o (o.uuid)}
              {@const secret = secretFor(o)}
              <!-- Blurred, the row is not a button: «Vis» comes first. -->
              <Row onclick={secret && !isShown(o.uuid) ? undefined : () => openGift(o)} compact>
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
      {:else}
        <p class="none">{t('gifts.productPage.noHistory')}</p>
      {/if}
    </section>

    <WishedBy items={wishes} title={t('gifts.productPage.wishedBy')} />

    {#if similar.length}
      <section class="part">
        <h3>{t('gifts.productPeek.similar')}</h3>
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
      </section>
    {/if}
  {:else if detail.isError}
    <EmptyState
      compact
      title={notFound ? t('gifts.productPeek.notFound') : errorText(detail.error)}
    />
  {:else}
    <div class="hero" aria-hidden="true">
      <Skeleton shape="block" width="96px" size="96px" />
      <div class="who"><Skeleton lines={2} /></div>
    </div>
    <Skeleton lines={4} />
  {/if}
</PeekPanel>

{#if product}
  <PhotoViewer bind:open={viewerOpen} title={product.name} {photos} />
  <ProductSheet bind:open={editOpen} uuid={product.uuid} ondeleted={closeProductPeek} />
  <GiftSheet bind:open={giftOpen} {gift} occasions={plan.data?.occasions ?? []} />
  <MergeProductSheet
    bind:open={mergeOpen}
    product={{ uuid: product.uuid, name: product.name }}
    onmerged={peekProduct}
  />
{/if}

<style>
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
  .desc,
  .none {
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

  .part {
    display: grid;
    gap: var(--s2);
    margin-top: var(--s3);
  }

  h3 {
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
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
