<!--
  One product under Gaver › Produkter: its picture (opens in the PhotoViewer; a new one is
  picked there or dropped on it), name, price and how many gifts it has been, the shop links
  and what it is. «Endre» opens the edit sheet (ProductSheet). Under it «Historikk»: every
  time it was given or received, with the occasion, who gave it and who got it (a face opens
  the quick view), the price and the status. To the right «Butikker» and «Ønsket av».
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ArrowDownLeft from '@lucide/svelte/icons/arrow-down-left';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Heart from '@lucide/svelte/icons/heart';
  import History from '@lucide/svelte/icons/history';
  import ImagePlus from '@lucide/svelte/icons/image-plus';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Store from '@lucide/svelte/icons/store';
  import type { GiftParticipant, GiftProductDetail } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { familyQuery, productQuery, uploadProductImage } from '#lib/api/queries/gifts.ts';
  import { stepLabel, stepTone } from '#lib/domain/gift-plan.ts';
  import GiftsNav from '#lib/domain/GiftsNav.svelte';
  import { peek } from '#lib/domain/peek.svelte.ts';
  import ProductSheet from '#lib/domain/ProductSheet.svelte';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatKroner, formatLongDate } from '#lib/ui/format.ts';
  import IconTile from '#lib/ui/IconTile.svelte';
  import List from '#lib/ui/List.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import PhotoViewer from '#lib/ui/PhotoViewer.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Secret from '#lib/ui/Secret.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { safeHref } from '#lib/safe-href.ts';

  type Order = GiftProductDetail['orders'][number];

  const uuid = $derived(page.params.uuid ?? '');
  const detail = createQuery(() => ({ ...productQuery(uuid), enabled: Boolean(uuid) }));
  const product = $derived(detail.data?.product ?? null);
  const upload = createMutation(() => uploadProductImage);

  let editOpen = $state(false);
  let viewerOpen = $state(false);
  let picker = $state<HTMLInputElement>();
  let dragging = $state(false);

  const picture = $derived(mediaUrl(product?.image_url ?? null));
  const photos = $derived(picture ? [{ src: picture, alt: product?.name ?? '' }] : []);
  // A suggestion (given, nobody to get it) is not a gift yet: not in the history or the count,
  // only «Forslag til Jul 2026» under the name
  const isSuggestion = (o: Order) => o.order_type === 'outgoing' && !o.recipients.length;
  const orders = $derived((detail.data?.orders ?? []).filter((o) => !isSuggestion(o)));
  const suggestedIn = $derived([
    ...new Set((detail.data?.orders ?? []).filter(isSuggestion).flatMap((o) => o.event_name ?? []))
  ]);
  const wishes = $derived(detail.data?.wishlist_items ?? []);
  const links = $derived(detail.data?.links ?? []);

  /** A new picture: picked, or dropped on the picture or the viewer. */
  async function take(file: File | undefined) {
    if (!file || !product) return;
    if (!file.type.startsWith('image/')) {
      toast(t('gifts.swapNotImage'), { tone: 'bad' });
      return;
    }
    await upload.mutateAsync({ uuid: product.uuid, file });
    toast(t('gifts.productPage.imageSaved'), { tone: 'ok' });
  }

  function dropped(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    void take(event.dataTransfer?.files[0]);
  }

  const nameOf = (p: GiftParticipant) =>
    p.type === 'contact' ? [p.first_name, p.last_name].filter(Boolean).join(' ') : p.name;

  /** «Gitt» (from the family) or «Fått» (to it). */
  const given = (o: Order) => o.order_type === 'outgoing';

  // A gift we are giving someone in the household is blurred until «Vis» (Secret): who gets
  // it, the price and the step. Once it is given it is no secret.
  const family = createQuery(() => familyQuery());
  const household = $derived(
    new Set((family.data?.members ?? []).flatMap((m) => m.linked_contact_uuid ?? []))
  );
  const secretFor = (o: Order) =>
    given(o) && o.status !== 'given' && o.recipients.some((p) => household.has(p.uuid))
      ? o.recipients
          .filter((p) => household.has(p.uuid))
          .map(nameOf)
          .join(', ')
      : null;

  function when(o: Order): string {
    const date = o.event_date ?? o.created_at;
    return [o.event_name, date ? formatLongDate(new Date(date)) : null].filter(Boolean).join(' · ');
  }

  const count = $derived(orders.length);
  /** Without a price of its own: what the newest gift with a price cost. */
  const lastPaid = $derived.by(() => {
    const o = orders.find((x) => x.price && Number(x.price) > 0);
    return o?.price ? { price: o.price, name: o.event_name ?? o.title } : null;
  });

  /** «xxl.no» from a shop link (the link itself if it is not one). */
  function hostOf(url: string): string {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  }
</script>

<GiftsNav current="products" />

{#snippet people(list: readonly GiftParticipant[], empty: string)}
  {#if list.length}
    {#each list as p (p.uuid)}
      {#if p.type === 'contact'}
        <button type="button" class="person" onclick={() => peek(p.uuid)} title={nameOf(p)}>
          <Avatar name={p.first_name} src={mediaUrl(p.avatar)} size="xs" />
          <span>{nameOf(p)}</span>
        </button>
      {:else}
        <span class="person plain">
          <Avatar name={p.name} src={mediaUrl(p.avatar)} size="xs" />
          <span>{p.name}</span>
        </span>
      {/if}
    {/each}
  {:else}
    <span class="nobody">{empty}</span>
  {/if}
{/snippet}

{#if !detail.data && detail.error}
  <PageHeader
    title={t('gifts.products')}
    back={{ href: resolve('/gifts/products'), label: t('gifts.products') }}
  />
  <Card>
    <EmptyState compact title={errorText(detail.error)}>
      {#snippet action()}
        <Button onclick={() => detail.refetch()}>{t('ui.retry')}</Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else if !product}
  <Skeleton lines={6} />
{:else}
  <PageHeader
    title={product.name}
    phoneTitle={t('gifts.products')}
    back={{ href: resolve('/gifts/products'), label: t('gifts.products') }}
    hero
  >
    {#snippet lead()}
      <button
        type="button"
        class="picture"
        class:dragging
        aria-label={picture ? t('gifts.productPage.openImage') : t('gifts.productPage.addImage')}
        onclick={() => (picture ? (viewerOpen = true) : picker?.click())}
        ondragover={(e) => {
          e.preventDefault();
          dragging = true;
        }}
        ondragleave={() => (dragging = false)}
        ondrop={dropped}
      >
        <Thumb
          size="fill"
          src={picture}
          alt={product.name}
          icon={picture ? undefined : ImagePlus}
        />
      </button>
    {/snippet}
    <div class="facts">
      {#if product.default_price}
        <span class="price">{formatKroner(product.default_price)}</span>
      {:else if lastPaid}
        <span class="muted">
          {t('gifts.lastPaid', { price: formatKroner(lastPaid.price), name: lastPaid.name })}
        </span>
      {/if}
      {#if count}
        <span class="muted">
          {count === 1 ? t('gifts.productPage.usedOne') : t('gifts.productPage.used', { count })}
        </span>
      {/if}
      {#if suggestedIn.length}
        <span class="muted">
          {t('gifts.productPage.suggestedIn', { names: suggestedIn.join(', ') })}
        </span>
      {/if}
    </div>
    {#if product.description}<p class="desc">{product.description}</p>{/if}
    {#snippet actions()}
      <Button icon={PenLine} onclick={() => (editOpen = true)}>
        {t('gifts.productPage.edit')}
      </Button>
    {/snippet}
  </PageHeader>

  <div class="layout">
    <div class="main">
      <Card title={t('gifts.productPage.history')} icon={History} count={count || undefined} flush>
        {#if orders.length}
          <List>
            {#each orders as o (o.uuid)}
              {@const secret = secretFor(o)}
              <Row>
                {#snippet start()}
                  <IconTile
                    icon={given(o) ? ArrowUpRight : ArrowDownLeft}
                    tone={given(o) ? 'primary' : 'grey'}
                    size="sm"
                  />
                {/snippet}
                <span class="when">
                  <!-- «Gitt» once it is given; before that the status at the end says where it is -->
                  {#if !given(o) || o.status === 'given'}
                    <span class="dir">
                      {given(o) ? t('gifts.productPage.given') : t('gifts.productPage.got')}
                    </span>
                  {/if}
                  {when(o)}
                </span>
                <span class="flow">
                  {@render people(
                    o.givers,
                    given(o) ? t('gifts.productPage.us') : t('gifts.productPage.unknown')
                  )}
                  <ArrowRight class="arrow" aria-label={t('gifts.to')} />
                  <Secret
                    key={o.uuid}
                    hidden={Boolean(secret)}
                    label={t('gifts.planner.secret', { name: secret ?? '' })}
                  >
                    {@render people(o.recipients, t('gifts.productPage.unknown'))}
                  </Secret>
                </span>
                {#snippet end()}
                  <span class="end">
                    {#if o.price}<span class="amount">{formatKroner(o.price)}</span>{/if}
                    {#if given(o) && o.status !== 'cancelled'}
                      <Status tone={stepTone(o.status)}>{stepLabel(o.status)}</Status>
                    {/if}
                  </span>
                {/snippet}
              </Row>
            {/each}
          </List>
        {:else}
          <EmptyState compact title={t('gifts.productPage.noHistory')} />
        {/if}
      </Card>
    </div>

    <aside class="side">
      <Card title={t('gifts.storeLinks')} icon={Store} flush>
        {#if product.url || links.length}
          <List>
            {#if product.url}
              <Row title={hostOf(product.url)} href={safeHref(product.url) ?? undefined} external>
                {#snippet end()}<ExternalLink />{/snippet}
              </Row>
            {/if}
            {#each links as link (link.id)}
              <Row
                title={link.store_name ?? link.url}
                href={safeHref(link.url) ?? undefined}
                external
              >
                {#snippet end()}
                  {#if link.price}<span class="amount">{formatKroner(link.price)}</span>{/if}
                  <ExternalLink />
                {/snippet}
              </Row>
            {/each}
          </List>
        {:else}
          <div class="none">
            <p>{t('gifts.productPage.noLinks')}</p>
            <Button size="sm" icon={PenLine} onclick={() => (editOpen = true)}>
              {t('gifts.productPage.addLink')}
            </Button>
          </div>
        {/if}
      </Card>

      <Card
        title={t('gifts.productPage.wishedBy')}
        icon={Heart}
        count={wishes.length || undefined}
        flush
      >
        {#if wishes.length}
          <List>
            {#each wishes as w, i (i)}
              <Row
                title={[w.first_name, w.last_name].filter(Boolean).join(' ')}
                sub={w.is_fulfilled ? t('gifts.plan.fulfilled') : (w.notes ?? undefined)}
                onclick={() => peek(w.contact_uuid)}
              >
                {#snippet start()}
                  <Avatar name={w.first_name} src={mediaUrl(w.avatar ?? null)} size="sm" />
                {/snippet}
              </Row>
            {/each}
          </List>
        {:else}
          <div class="none"><p>{t('gifts.productPage.noWishes')}</p></div>
        {/if}
      </Card>
    </aside>
  </div>

  <input
    bind:this={picker}
    type="file"
    accept="image/*"
    hidden
    onchange={(e) => {
      const input = e.currentTarget;
      void take(input.files?.[0]);
      input.value = '';
    }}
  />
  <PhotoViewer bind:open={viewerOpen} title={product.name} {photos} ondropfile={take}>
    {#snippet actions()}
      <span class="grow"></span>
      <Button icon={ImagePlus} onclick={() => picker?.click()} loading={upload.isPending}>
        {t('gifts.productPage.changeImage')}
      </Button>
    {/snippet}
  </PhotoViewer>
  <ProductSheet
    bind:open={editOpen}
    uuid={product.uuid}
    ondeleted={() => void goto(resolve('/gifts/products'))}
  />
{/if}

<style>
  .picture {
    display: block;
    width: 160px;
    padding: 0;
    border-radius: var(--radius-lg);
    cursor: zoom-in;
  }

  .picture.dragging {
    outline: 2px dashed var(--primary);
    outline-offset: 3px;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--s3);
    margin-top: var(--s1);
  }

  .price {
    font-size: var(--t-lg);
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }

  .muted {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .desc {
    display: -webkit-box;
    max-width: 44rem;
    margin-top: var(--s2);
    overflow: hidden;
    color: var(--text-2);
    font-size: var(--t-sm);
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 22rem;
    gap: var(--s6);
    align-items: start;
  }

  .main {
    min-width: 0;
  }

  .side {
    position: sticky;
    top: var(--s6);
    display: grid;
    gap: var(--s4);
    min-width: 0;
  }

  .when {
    display: block;
    font-weight: 550;
  }

  .dir {
    margin-right: var(--s1);
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .flow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s1) var(--s2);
    margin-top: var(--s1);
  }

  .flow :global(.arrow) {
    width: 14px;
    height: 14px;
    color: var(--text-3);
  }

  .person {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    padding: calc(var(--s1) / 2) var(--s2) calc(var(--s1) / 2) calc(var(--s1) / 2);
    border-radius: var(--radius-full);
    background: var(--surface-2);
    color: var(--text);
    font-size: var(--t-xs);
    font-weight: 550;
  }

  button.person:hover {
    background: var(--surface-hover);
    outline: var(--hairline) solid var(--border-strong);
  }

  .nobody {
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  .end {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--s1);
  }

  .amount {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  .none {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--s3);
    padding: 0 var(--card-pad) var(--card-pad);
  }

  .none p {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .grow {
    flex: 1;
  }

  @media (width <= 1023px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }

    .side {
      position: static;
    }
  }

  @media (width <= 767px) {
    .picture {
      width: 120px;
    }
  }
</style>
