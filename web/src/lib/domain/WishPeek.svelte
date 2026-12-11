<!--
  A wish in a panel (PeekPanel: at the right and as wide as you drag it, a sheet from the
  bottom on a phone), opened by a press on the wish on «Ønskelister», so everything about it
  is in one place (the owner's notes, 11 Dec). First the product: picture (large in the
  PhotoViewer; none when it has none), name, price, description, «Endre» (ProductSheet),
  «Åpne siden», ⋯ with «Bytt produkt» (only this wish gets another product) and «Slå sammen
  med et annet produkt» (MergeProductSheet), its shops («Butikklenker (4)» folded when there
  are several) and who else wishes for it. Then, under a line and «Ønsket», the wish itself:
  its notes (saved when you leave the field or close the panel), «Del utenfor husstanden» and
  «Oppfylt» (saved at once), and «Slett ønske». The product's history is on its page: it
  would tell the one who wishes what is bought. Mounted by the page; `at` is the wish shown
  (null: closed), and the wish is read from the same query as the list, so it follows every
  change.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { afterNavigate } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Merge from '@lucide/svelte/icons/merge';
  import Package from '@lucide/svelte/icons/package';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import { mediaUrl } from '#lib/api/media.ts';
  import {
    deleteWish,
    productQuery,
    saveWish,
    wishlistQuery,
    type WishValues
  } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatKroner, formatList } from '#lib/ui/format.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PeekPanel from '#lib/ui/PeekPanel.svelte';
  import PhotoViewer from '#lib/ui/PhotoViewer.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { safeHref } from '#lib/safe-href.ts';
  import { thingTitle, type PickedThing, type WishAt } from './gifts.ts';
  import MergeProductSheet from './MergeProductSheet.svelte';
  import { closePeek, peekState } from './peek.svelte.ts';
  import ProductPicker from './ProductPicker.svelte';
  import { closeProductPeek, productPeekState } from './product-peek.svelte.ts';
  import ProductSheet from './ProductSheet.svelte';
  import { errorText } from './error-text.ts';

  let { at = $bindable(null) }: { at: WishAt | null } = $props();

  const open = $derived(at !== null);
  const key = $derived(at ? `${at.list}:${at.wish.id}` : '');
  const listQuery = createQuery(() => ({
    ...wishlistQuery(at?.list ?? '', at?.bought ?? false),
    enabled: open
  }));
  /** The wish as the list has it now; as it was opened until then (or once it is gone). */
  const wish = $derived(
    at ? (listQuery.data?.items.find((i) => i.id === at?.wish.id) ?? at.wish) : null
  );
  const productUuid = $derived(wish?.product_uuid ?? '');
  const detail = createQuery(() => ({
    ...productQuery(productUuid),
    enabled: open && productUuid !== ''
  }));
  const data = $derived(productUuid ? detail.data : undefined);
  const product = $derived(data?.product ?? null);

  const name = $derived(product?.name ?? wish?.title ?? '');
  const price = $derived(product?.default_price ?? wish?.default_price ?? null);
  const description = $derived(product?.description ?? wish?.product_description ?? null);
  const picture = $derived(mediaUrl(product?.image_url ?? wish?.product_image_url ?? null));
  const photos = $derived(picture ? [{ src: picture, alt: name }] : []);
  const pageHref = $derived(
    productUuid ? resolve('/gifts/products/[uuid=uuid]', { uuid: productUuid }) : ''
  );

  /** The product's own link first, then the other shops. */
  const shops = $derived([
    ...(product?.url || wish?.product_url
      ? [{ key: 'own', url: product?.url ?? wish?.product_url ?? '', name: null, price: null }]
      : []),
    ...(data?.links ?? []).map((l) => ({
      key: String(l.id),
      url: l.url,
      name: l.store_name,
      price: l.price
    }))
  ]);
  /** Others with the same product on their list. */
  const others = $derived(
    (data?.wishlist_items ?? [])
      .filter((w) => w.contact_uuid !== at?.person.uuid)
      .map((w) => [w.first_name, w.last_name].filter(Boolean).join(' '))
  );

  /** «xxl.no» from a shop link (the link itself if it is not one). */
  function hostOf(url: string): string {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  }

  // The wish's own fields. The notes are what is being written, so they are read only when
  // another wish opens; the switches follow the list.
  const save = createMutation(() => saveWish);
  const remove = createMutation(() => deleteWish);
  let notes = $state('');
  let savedNotes = '';
  let notesSaved = $state(false);
  let onLinks = $state(true);
  let fulfilled = $state(false);
  let failure = $state('');
  let shopsOpen = $state(false);
  const uid = $props.id();

  $effect.pre(() => {
    if (!key) return;
    untrack(() => {
      notes = at?.wish.notes ?? '';
      savedNotes = notes;
      notesSaved = false;
      failure = '';
      shopsOpen = false;
    });
  });
  $effect.pre(() => {
    onLinks = wish ? Boolean(wish.on_shared_links) : true;
    fulfilled = Boolean(wish?.is_fulfilled);
  });

  // mutateAsync: a second change right after the first (the notes, then a switch) must not
  // lose the first one's answer, as mutate's callbacks do.
  function put(values: WishValues, done?: () => void, failed?: () => void) {
    if (!at) return;
    failure = '';
    save.mutateAsync({ list: at.list, id: at.wish.id, values }).then(done, (error: unknown) => {
      failure = t('ui.failed', { reason: errorText(error) });
      onLinks = wish ? Boolean(wish.on_shared_links) : true;
      fulfilled = Boolean(wish?.is_fulfilled);
      failed?.();
    });
  }

  function saveNotes() {
    if (notes.trim() === savedNotes.trim()) return;
    const before = savedNotes;
    savedNotes = notes;
    put(
      { notes: notes.trim() || null },
      () => (notesSaved = true),
      () => (savedNotes = before)
    );
  }

  function close() {
    saveNotes();
    at = null;
  }

  async function drop() {
    if (!at) return;
    const { list, wish: shown } = at;
    const ok = await confirmDialog({
      title: t('gifts.sheet.deleteWish'),
      text: t('gifts.sheet.deleteWishText', { title: wish?.title ?? shown.title }),
      confirmLabel: t('gifts.sheet.delete'),
      danger: true
    });
    if (ok) remove.mutate({ list, id: shown.id }, { onSuccess: () => (at = null) });
  }

  // «Bytt produkt»: only this wish, the product stays as it is for everything else.
  let swapOpen = $state(false);
  let swapTo = $state<PickedThing | null>(null);
  let swapFailure = $state('');
  const swapTitle = $derived(
    productUuid ? t('gifts.swapProduct') : t('gifts.planner.got.linkProduct')
  );
  $effect.pre(() => {
    if (swapOpen) untrack(() => ((swapTo = null), (swapFailure = '')));
  });

  function swap(event: SubmitEvent) {
    event.preventDefault();
    const title = thingTitle(swapTo);
    if (!swapTo || !title) {
      swapFailure = t('gifts.swapNeedProduct');
      return;
    }
    if ('product' in swapTo && swapTo.product.uuid === productUuid) {
      swapFailure = t('gifts.swapSameProduct');
      return;
    }
    if (!at) return;
    swapFailure = '';
    save.mutate(
      {
        list: at.list,
        id: at.wish.id,
        values: { title, product_uuid: 'product' in swapTo ? swapTo.product.uuid : null }
      },
      {
        onSuccess: () => (swapOpen = false),
        onError: (error) => (swapFailure = t('ui.failed', { reason: errorText(error) }))
      }
    );
  }

  let viewerOpen = $state(false);
  let editOpen = $state(false);
  let mergeOpen = $state(false);

  const more: MenuItem[] = [
    { label: t('gifts.swapProduct'), icon: Package, onselect: () => (swapOpen = true) },
    { label: t('gifts.planner.got.mergeProduct'), icon: Merge, onselect: () => (mergeOpen = true) }
  ];

  // The right side holds one panel: a person's or a product's panel takes over.
  $effect(() => {
    if (peekState.stack.length || productPeekState.uuid) untrack(close);
  });
  $effect(() => {
    if (key) untrack(() => (closePeek(), closeProductPeek()));
  });
  afterNavigate(() => {
    if (untrack(() => at)) close();
  });
</script>

<PeekPanel
  {open}
  label={t('gifts.wish.of', { title: name })}
  kicker={at ? t('gifts.wish.panel', { name: at.person.first_name }) : ''}
  current={key}
  onclose={close}
>
  {#if wish}
    <!-- The product: what it is, where to buy it, who else wishes for it. -->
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
        {#if price}<p class="price">{formatKroner(price)}</p>{/if}
      </div>
    </div>
    {#if description}<p class="desc">{description}</p>{/if}

    <div class="actions">
      {#if productUuid}
        <Button icon={PenLine} onclick={() => (editOpen = true)}>
          {t('gifts.productPage.edit')}
        </Button>
        <Button href={pageHref} iconEnd={ArrowRight}>{t('gifts.productPeek.open')}</Button>
        <Menu label={t('ui.moreActions')} items={more}>
          {#snippet trigger(props)}
            <IconButton icon={Ellipsis} label={t('ui.moreActions')} {...props} />
          {/snippet}
        </Menu>
      {:else}
        <!-- A wish from before everything was a product: give it one. -->
        <Button icon={Package} onclick={() => (swapOpen = true)}>
          {t('gifts.planner.got.linkProduct')}
        </Button>
      {/if}
    </div>

    {#if shops.length}
      <section class="part">
        {#if shops.length === 1}
          <h3>{t('gifts.storeLinks')}</h3>
        {:else}
          <!-- Many shops fold away, so the wish below stays in sight. -->
          <button
            type="button"
            class="fold"
            aria-expanded={shopsOpen}
            onclick={() => (shopsOpen = !shopsOpen)}
          >
            <span>{t('gifts.storeLinks')} ({shops.length})</span>
            <ChevronDown />
          </button>
        {/if}
        {#if shops.length === 1 || shopsOpen}
          <div class="rows">
            <List label={t('gifts.storeLinks')}>
              {#each shops as s (s.key)}
                <Row
                  title={s.name ?? hostOf(s.url)}
                  href={safeHref(s.url) ?? undefined}
                  external
                  compact
                >
                  {#snippet end()}
                    {#if s.price}<span class="amount">{formatKroner(s.price)}</span>{/if}
                    <ExternalLink />
                  {/snippet}
                </Row>
              {/each}
            </List>
          </div>
        {/if}
      </section>
    {/if}

    {#if others.length}
      <section class="part">
        <h3>{t('gifts.wish.alsoWished')}</h3>
        <p class="note">{formatList(others)}</p>
      </section>
    {/if}

    <!-- The wish itself: its notes and switches, saved as they change. -->
    <section class="part wish" aria-labelledby="{uid}-wish">
      <h3 id="{uid}-wish">{t('gifts.wish.heading')}</h3>
      <FormError message={failure} />
      <Textarea
        label={t('gifts.notes')}
        bind:value={notes}
        placeholder={t('gifts.wishNotesPlaceholder')}
        hint={notesSaved ? t('gifts.wish.saved') : undefined}
        rows={2}
        oninput={() => (notesSaved = false)}
        onblur={saveNotes}
      />
      <div class="toggles">
        <Toggle
          label={t('gifts.wish.onLinks')}
          bind:checked={onLinks}
          onchange={(e: Event) =>
            put({ on_shared_links: (e.currentTarget as HTMLInputElement).checked })}
        />
        {#if wish.bought_by_other}
          <p class="note">{t('gifts.wish.boughtByOtherHint')}</p>
        {:else}
          <Toggle
            label={t('gifts.sheet.fulfilled')}
            bind:checked={fulfilled}
            onchange={(e: Event) =>
              put({ is_fulfilled: (e.currentTarget as HTMLInputElement).checked })}
          />
        {/if}
      </div>
      <div class="drop">
        <Button
          variant="ghost"
          size="sm"
          icon={Trash2}
          loading={remove.isPending}
          onclick={() => void drop()}
        >
          {t('gifts.sheet.deleteWish')}
        </Button>
      </div>
    </section>
  {/if}
</PeekPanel>

{#if wish}
  <PhotoViewer bind:open={viewerOpen} title={name} {photos} />
  {#if productUuid}
    <ProductSheet bind:open={editOpen} uuid={productUuid} ondeleted={() => (at = null)} />
    <MergeProductSheet bind:open={mergeOpen} product={{ uuid: productUuid, name }} />
  {/if}
  <Sheet
    bind:open={swapOpen}
    title={swapTitle}
    description={productUuid ? t('gifts.wish.swapHint') : undefined}
  >
    <form id="wish-swap-form" class="form" onsubmit={swap} novalidate>
      <FormError message={swapFailure} />
      <ProductPicker
        label={t('gifts.swapNewProduct')}
        bind:value={swapTo}
        exclude={productUuid || undefined}
        autofocus
      />
    </form>
    {#snippet footer()}
      <Button variant="ghost" onclick={() => (swapOpen = false)}>{t('ui.cancel')}</Button>
      <Button variant="primary" type="submit" form="wish-swap-form" loading={save.isPending}>
        {swapTitle}
      </Button>
    {/snippet}
  </Sheet>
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

  .price {
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
  }

  .desc,
  .note {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .part {
    display: grid;
    gap: var(--s2);
  }

  /* The wish under the product, apart from it by a line and its own heading. */
  .wish {
    gap: var(--s3);
    padding-top: var(--s4);
    border-top: var(--hairline) solid var(--border);
  }

  /* Its switches quiet and close together, as the rest of the panel. */
  .wish :global(.toggle) {
    min-height: var(--control-h);
  }

  .wish :global(.toggle .label) {
    font-size: var(--t-sm);
    font-weight: 400;
  }

  .toggles {
    display: grid;
  }

  .drop {
    margin-left: calc(-1 * var(--s2));
  }

  .drop :global(.btn.ghost) {
    color: var(--bad);
  }

  h3 {
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  /* «Butikklenker (4)»: the heading as a button, the chevron turns when open. */
  .fold {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    min-height: var(--control-h-sm);
    color: var(--text-2);
    font-size: var(--t-sm);
    font-weight: 550;
    text-align: left;
  }

  .fold:hover {
    color: var(--text);
  }

  .fold :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
    transition: rotate var(--fast);
  }

  .fold[aria-expanded='true'] :global(.lucide) {
    rotate: 180deg;
  }

  .rows {
    --card-pad: var(--s3);

    margin: 0 calc(-1 * var(--s3));
  }

  .amount {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
