<!--
  Where a product is sold, in a product's or a wish's panel: the product's own link first,
  then the other shops, each with its price and opening in a new tab. One shop shows at once
  under «Butikklenker»; several fold under «Butikklenker (3)», closed until it is pressed, so
  what comes below stays in sight (the owner's notes, 11 Dec). Wrap it in {#key} to close it
  again for the next product. With `product` (its uuid), a + beside the heading adds another
  shop: the link is read (by the server, or the Chrome extension when the shop stops it) for
  its price, and the shop is named by its address. Each shop then has a ⋯: «Endre» (the
  address and the price, in place) and «Slett», and a grip to drag it up or down (or ↑/↓). The
  top shop is the product's own link: the shop the shopping list puts it under. The product's own link is the product's
  address, and its price is the product's price. In «Rediger produkt» (ProductSheet) the list is
  open from the start (`unfold`), and `onread` gets the pictures of a page read for a new shop.
  In the product's and the gift's panel the heading is a Fold's (`bare`: no heading of its own,
  the list open), and the Fold's + sets `adding`.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import GripVertical from '@lucide/svelte/icons/grip-vertical';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { GiftProductLink } from '#contracts';
  import {
    addProductLink,
    orderShops,
    removeProductLink,
    saveProduct,
    updateProductLink
  } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { moveKey } from '#lib/ui/data-table.ts';
  import { dragGrip } from '#lib/ui/drag-grip.ts';
  import { formatKroner } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Row from '#lib/ui/Row.svelte';
  import { safeHref } from '#lib/safe-href.ts';
  import { isUrl, priceOf } from './gifts.ts';
  import { readProduct } from './product-read.ts';

  let {
    url,
    links,
    product,
    price = null,
    unfold = false,
    bare = false,
    adding = $bindable(false),
    onread
  }: {
    url: string | null;
    links: readonly GiftProductLink[];
    /** The product's uuid: shows «Legg til butikklenke» (+), and ⋯ on each shop. */
    product?: string;
    /** The product's own price: the price at its own link. */
    price?: string | null;
    /** Several shops start open (not folded under «Butikklenker (3)»). */
    unfold?: boolean;
    /** No heading (a Fold has it): the shops are listed open. */
    bare?: boolean;
    /** The field for a new shop is open (bindable: a Fold's + opens it). */
    adding?: boolean;
    /** The pictures on a new shop's page, when it was read. */
    onread?: (images: string[]) => void;
  } = $props();

  type Shop = { key: string; id: number | null; url: string; name: string; price: string | null };
  const shops: Shop[] = $derived([
    ...(url ? [{ key: 'own', id: null, url, name: hostOf(url), price }] : []),
    ...links.map((l) => ({
      key: String(l.id),
      id: l.id,
      url: l.url,
      name: l.store_name ?? hostOf(l.url),
      price: l.price
    }))
  ]);
  let open = $state(untrack(() => unfold));

  const add = createMutation(() => addProductLink);
  let link = $state('');
  let reading = $state(false);
  let viaExtension = $state(false);

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (!product || !isUrl(link)) return;
    const address = link.trim();
    reading = true;
    // Its price, if the page says (the server, or the extension when the shop stops it)
    const found = await readProduct(address, () => (viaExtension = true)).catch(() => null);
    reading = false;
    viaExtension = false;
    if (found?.ok) onread?.(found.images);
    add.mutate(
      {
        uuid: product,
        url: address,
        store_name: hostOf(address),
        price: found?.ok ? found.price : null
      },
      {
        onSuccess: () => {
          link = '';
          adding = false;
          open = true;
        }
      }
    );
  }

  // ── «Endre» and «Slett» on a shop ──
  const update = createMutation(() => updateProductLink);
  const remove = createMutation(() => removeProductLink);
  const saveOwn = createMutation(() => saveProduct);
  let editing = $state<string | null>(null);
  let editUrl = $state('');
  let editPrice = $state('');

  // ── The order: dragged by the grip, saved when it is let go ──
  const reorder = createMutation(() => orderShops);
  /** The order while dragging and until the server has it; null: as the server says. */
  let order = $state<string[] | null>(null);
  let rowsEl = $state<HTMLElement>();
  const shown = $derived(order ? order.flatMap((k) => shops.filter((s) => s.key === k)) : shops);
  const sortable = $derived(Boolean(product) && shops.length > 1 && editing === null);

  function moveShop(key: string, to: string) {
    order = moveKey(order ?? shops.map((s) => s.key), key, to);
  }

  function dropShop() {
    if (!order || !product || order.join() === shops.map((s) => s.key).join()) {
      order = null;
      return;
    }
    reorder.mutate(
      { uuid: product, order: order.map((k) => (k === 'own' ? 'own' : Number(k))) },
      { onSettled: () => (order = null) }
    );
  }

  const gripRows = () => rowsEl?.querySelectorAll<HTMLElement>('[data-key]') ?? [];

  function startEdit(s: Shop) {
    editing = s.key;
    editUrl = s.url;
    editPrice = s.price ? String(Math.round(Number(s.price))) : '';
  }

  function saveEdit(e: SubmitEvent, s: Shop) {
    e.preventDefault();
    if (!product || !isUrl(editUrl)) return;
    const address = editUrl.trim();
    const cost = priceOf(editPrice);
    const done = { onSuccess: () => (editing = null) };
    if (s.id === null) {
      saveOwn.mutate({ uuid: product, values: { url: address, default_price: cost } }, done);
    } else {
      update.mutate(
        {
          id: s.id,
          url: address,
          store_name: s.url === address ? s.name : hostOf(address),
          price: cost
        },
        done
      );
    }
  }

  async function removeShop(s: Shop) {
    const ok = await confirmDialog({
      title: t('gifts.productPage.removeLinkTitle'),
      text: s.name,
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!ok || !product) return;
    if (s.id === null) saveOwn.mutate({ uuid: product, values: { url: null } });
    else remove.mutate({ id: s.id });
  }

  const menuOf = (s: Shop): MenuItem[] => [
    { label: t('gifts.productPage.editLink'), icon: PenLine, onselect: () => startEdit(s) },
    {
      label: t('gifts.productPage.removeLink'),
      icon: Trash2,
      danger: true,
      onselect: () => void removeShop(s)
    }
  ];

  /** «xxl.no» from a shop link (the link itself if it is not one). */
  function hostOf(link: string): string {
    try {
      return new URL(link).hostname.replace(/^www\./, '');
    } catch {
      return link;
    }
  }
</script>

{#if shops.length || product}
  <section class="shops">
    {#if !bare}
      <div class="head">
        {#if shops.length <= 1}
          <h3>{t('gifts.storeLinks')}</h3>
        {:else}
          <button type="button" class="fold" aria-expanded={open} onclick={() => (open = !open)}>
            <span>{t('gifts.storeLinks')} ({shops.length})</span>
            <ChevronDown />
          </button>
        {/if}
        {#if product}
          <IconButton
            icon={Plus}
            size="sm"
            label={t('gifts.sheet.addLink')}
            aria-expanded={adding}
            onclick={() => (adding = !adding)}
          />
        {/if}
      </div>
    {/if}
    {#if adding}
      <form class="add" onsubmit={save}>
        <Input
          label={t('gifts.sheet.addLink')}
          hideLabel
          type="url"
          bind:value={link}
          placeholder={t('gifts.productPage.linkPlaceholder')}
          hint={viaExtension ? t('gifts.pick.viaExtension') : undefined}
          autofocus
        />
        <Button type="submit" disabled={!isUrl(link)} loading={reading || add.isPending}>
          {t('common.add')}
        </Button>
      </form>
    {/if}
    {#if !shops.length && !adding}
      <p class="none">{t('gifts.productPage.noLinks')}</p>
    {/if}
    {#if shops.length === 1 || open || bare}
      <div class="rows" bind:this={rowsEl}>
        <List label={t('gifts.storeLinks')}>
          {#each shown as s (s.key)}
            {#if editing === s.key}
              <li class="edit">
                <form onsubmit={(e) => saveEdit(e, s)}>
                  <Input
                    label={t('gifts.productPage.linkAddress')}
                    type="url"
                    bind:value={editUrl}
                    autofocus
                  />
                  <div class="edit-row">
                    <Input
                      label={t('gifts.price')}
                      inputmode="numeric"
                      bind:value={editPrice}
                      optional
                    />
                    <Button onclick={() => (editing = null)}>{t('ui.cancel')}</Button>
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={!isUrl(editUrl)}
                      loading={update.isPending || saveOwn.isPending}
                    >
                      {t('common.save')}
                    </Button>
                  </div>
                </form>
              </li>
            {:else}
              {#snippet more()}
                {#if sortable}
                  <button
                    type="button"
                    class="grip"
                    data-key={s.key}
                    aria-label={t('gifts.productPage.moveShop', { name: s.name })}
                    title={t('gifts.productPage.moveShopHint')}
                    use:dragGrip={{
                      key: s.key,
                      rows: gripRows,
                      onmove: moveShop,
                      ondrop: dropShop
                    }}
                  >
                    <GripVertical />
                  </button>
                {/if}
                <Menu label={t('gifts.productPage.linkMore', { name: s.name })} items={menuOf(s)}>
                  {#snippet trigger(props)}
                    <IconButton
                      icon={Ellipsis}
                      size="sm"
                      label={t('gifts.productPage.linkMore', { name: s.name })}
                      {...props}
                    />
                  {/snippet}
                </Menu>
              {/snippet}
              <Row
                title={s.name}
                href={safeHref(s.url) ?? undefined}
                external
                compact
                menu={product ? more : undefined}
              >
                {#snippet end()}
                  {#if s.price}<span class="amount">{formatKroner(s.price)}</span>{/if}
                  <ExternalLink />
                {/snippet}
              </Row>
            {/if}
          {/each}
        </List>
      </div>
    {/if}
  </section>
{/if}

<style>
  .shops {
    display: grid;
    gap: var(--s2);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    min-height: var(--control-h-sm);
  }

  .edit {
    padding: var(--s2) var(--s3);
    list-style: none;
  }

  .edit form {
    display: grid;
    gap: var(--s2);
  }

  /* Price, Avbryt and Lagre on one line, all as high as the field */
  .edit-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: var(--s2);
    align-items: end;
  }

  .add {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--s2);
    align-items: start;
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
    flex: 1;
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

  .none {
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  /* The grip: dragged with a finger too, so the page must not scroll under it. */
  .grip {
    display: inline-grid;
    place-items: center;
    width: var(--control-h-sm);
    height: var(--control-h-sm);
    border-radius: var(--radius-sm);
    color: var(--text-3);
    cursor: grab;
    touch-action: none;
  }

  .grip:hover,
  .grip:focus-visible {
    color: var(--text);
  }

  .grip :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .rows :global(li.dragging) {
    background: var(--surface-2);
    cursor: grabbing;
  }

  .amount {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }
</style>
