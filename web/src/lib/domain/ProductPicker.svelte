<!--
  Pick what a gift or a wish is (built on Combobox): a product you have from before (searched
  on the server), a shop link pasted in (its page is read and a product made from it), or
  just what was typed, which the server makes a new product of when it is saved (or the
  product of that name: everything is a product). Once picked it shows the thing with its
  picture and a way to undo.
  With `onpick` it is the quick gift field instead (Fått's «Gave», Gitt's «Ny idé eller
  lenke»): what was typed comes first («Ny: «ull»», so Enter keeps it as free text), the
  products under it, and a link offers to fetch the product; the field empties when the
  caller is done. A link is read by the server, or by the owner's Chrome extension when the
  shop stops the server (product-read.ts, «Henter med utvidelsen …» under the field). A link
  whose page cannot be read saves nothing: the product's form (ProductSheet) opens with the
  link and a name from the address (nameFromUrl), and the product is picked once it is saved.
-->
<script lang="ts">
  import { createMutation, createQuery, keepPreviousData } from '@tanstack/svelte-query';
  import Link from '@lucide/svelte/icons/link';
  import PencilLine from '@lucide/svelte/icons/pencil-line';
  import X from '@lucide/svelte/icons/x';
  import type { GiftProduct } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { amountProductsQuery, productsQuery, saveProduct } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Combobox from '#lib/ui/Combobox.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { isUrl, nameFromUrl, type PickedThing, type ProductRef } from './gifts.ts';
  import { readProduct } from './product-read.ts';
  import ProductSheet from './ProductSheet.svelte';
  import { errorText } from './error-text.ts';

  let {
    label,
    value = $bindable(null),
    exclude,
    newText = (title) => t('gifts.pick.useTitle', { title }),
    hint,
    error,
    onpick,
    query = $bindable(''),
    input = $bindable(),
    hideLabel = false,
    placeholder,
    disabled = false,
    autofocus = false,
    onkeydown
  }: {
    label: string;
    value?: PickedThing | null;
    /** A product not offered (the one a gift has now). */
    exclude?: string;
    /** The words for using what was typed. */
    newText?: (title: string) => string;
    hint?: string;
    error?: string;
    /** The quick field: each pick goes here, and nothing stays picked in the field. */
    onpick?: (thing: PickedThing) => void;
    query?: string;
    input?: HTMLInputElement;
    hideLabel?: boolean;
    placeholder?: string;
    disabled?: boolean;
    /** The sheet starts here (Combobox). */
    autofocus?: boolean;
    onkeydown?: (event: KeyboardEvent) => void;
  } = $props();

  let settled = $state('');
  const trimmed = $derived(query.trim());
  const link = $derived(isUrl(trimmed));

  // Search when typing pauses, not on every key.
  $effect(() => {
    const next = trimmed;
    const timer = setTimeout(() => (settled = next), 180);
    return () => clearTimeout(timer);
  });

  const search = createQuery(() => ({
    ...productsQuery(settled),
    enabled: settled.length >= 2 && !isUrl(settled),
    placeholderData: keepPreviousData
  }));
  // A number alone («300», «1 500 kr») in the quick field is an amount: money and the gift
  // cards come first with it, «Penger (300 kr)», saved as «Penger 300» (the server's
  // splitAmount gives the product and the price). The owner types the amount first (20 Dec).
  const amountTyped = $derived.by(() => {
    const m = /^(\d{1,3}(?:[\s.]\d{3})+|\d+)(?:\s*kr\.?)?$/i.exec(trimmed);
    return m ? Number(m[1].replace(/[\s.]/g, '')) : null;
  });
  const amounts = createQuery(() => ({
    ...amountProductsQuery(),
    enabled: Boolean(onpick) && amountTyped !== null
  }));
  const create = createMutation(() => saveProduct);
  let fetching = $state(false);
  /** The extension is reading the page (it opens it in a tab in the background). */
  let viaExtension = $state(false);
  const note = $derived(viaExtension ? t('gifts.pick.viaExtension') : hint);

  type Option =
    | { kind: 'product'; product: GiftProduct }
    | { kind: 'amount'; product: GiftProduct; amount: number }
    | { kind: 'link'; url: string }
    | { kind: 'title'; title: string };

  const amountOptions = $derived.by((): Option[] => {
    const amount = amountTyped;
    if (!onpick || amount === null) return [];
    return (amounts.data?.products ?? []).map((product) => ({ kind: 'amount', product, amount }));
  });

  const options = $derived.by((): Option[] => {
    if (!trimmed) return [];
    if (link) return [{ kind: 'link', url: trimmed }];
    const found: Option[] =
      trimmed.length >= 2
        ? (search.data?.products ?? [])
            .filter((p) => p.uuid !== exclude)
            .slice(0, 8)
            .map((product) => ({ kind: 'product', product }))
        : [];
    return [...amountOptions, ...found, { kind: 'title', title: trimmed }];
  });

  const keyOf = (o: Option) =>
    o.kind === 'product'
      ? o.product.uuid
      : o.kind === 'amount'
        ? `+amount:${o.product.uuid}`
        : o.kind === 'link'
          ? '+link'
          : '+title';
  const textOf = (o: Option) =>
    o.kind === 'product'
      ? o.product.name
      : o.kind === 'amount'
        ? `${o.product.name} (${formatKroner(o.amount)})`
        : o.kind === 'link'
          ? t('gifts.pick.fromLink')
          : newText(o.title);

  // Without a price of its own, what it cost last time (the list's last_price), so a new
  // gift or idea of it has a price
  const refOf = (p: ProductRef & { last_price?: string }): ProductRef => ({
    uuid: p.uuid,
    name: p.name,
    image_url: p.image_url,
    default_price: p.default_price ?? p.last_price ?? null
  });

  /** The product is there: the quick field hands it on, the form keeps it. */
  function picked(product: ProductRef) {
    if (onpick) onpick({ product });
    else {
      value = { product };
      query = '';
    }
  }

  // A page that cannot be read (a bot check, a time-out, no product on it): nothing is saved
  // by itself. The product's form opens with the link and a name from the address, to check
  // and save (the owner's note, 9 Dec: «www.elkjop.no» with «pris?» was saved anyway).
  let draftOpen = $state(false);
  let draft = $state<{ url: string; name: string } | null>(null);

  async function fromLink(url: string) {
    fetching = true;
    try {
      const found = await readProduct(url, () => (viaExtension = true));
      viaExtension = false;
      if (!found.ok) {
        const text = found.triedExtension
          ? 'gifts.pick.extensionFailedForm'
          : found.why === 'blocked'
            ? 'gifts.pick.blockedForm'
            : 'gifts.pick.noDataForm';
        toast(t(text), { tone: 'info' });
        draft = { url, name: nameFromUrl(url) };
        draftOpen = true;
        return;
      }
      const name = found.name;
      const image = found.images[0] ?? null;
      const price = found.price;
      const foreign = found.currency && found.currency !== 'NOK' ? found.currency : null;
      const uuid = await create.mutateAsync({
        values: {
          name,
          url,
          image_url: image,
          default_price: price,
          ...(foreign ? { currency_code: foreign } : {})
        }
      });
      picked({ uuid, name, image_url: image, default_price: price ? String(price) : null });
    } catch (err) {
      toast(t('ui.failed', { reason: errorText(err) }), { tone: 'bad' });
    } finally {
      fetching = false;
      viaExtension = false;
    }
  }

  function pick(o: Option) {
    if (o.kind === 'link') {
      void fromLink(o.url);
      return;
    }
    if (o.kind === 'amount') {
      onpick?.({ title: `${o.product.name} ${o.amount}` });
      return;
    }
    const thing = o.kind === 'product' ? { product: refOf(o.product) } : { title: o.title };
    if (onpick) onpick(thing);
    else {
      value = thing;
      query = '';
    }
  }

  // The quick field: the typed text is «Legg til» (first), the products and a link follow.
  const found = $derived(options.filter((o) => o.kind !== 'title'));
</script>

{#snippet option(o: Option)}
  {#if o.kind === 'amount'}
    <Thumb size="xs" src={mediaUrl(o.product.image_url)} />
    <span class="option-text"><span>{textOf(o)}</span></span>
  {:else if o.kind === 'product'}
    <Thumb size="xs" src={mediaUrl(o.product.image_url)} />
    <span class="option-text">
      <span>{o.product.name}</span>
      {#if o.product.default_price}
        <span class="sub">{formatKroner(o.product.default_price)}</span>
      {/if}
    </span>
  {:else}
    <span class="icon">
      {#if o.kind === 'link'}<Link />{:else}<PencilLine />{/if}
    </span>
    <span class="option-text">{textOf(o)}</span>
  {/if}
{/snippet}

{#if onpick}
  <Combobox
    {label}
    {hideLabel}
    bind:query
    bind:input
    items={found}
    key={keyOf}
    text={textOf}
    onselect={pick}
    onadd={link ? undefined : (title: string) => onpick({ title })}
    addFirst={!amountOptions.length}
    addIcon={PencilLine}
    addText={newText}
    loading={fetching}
    {placeholder}
    hint={note}
    {error}
    {disabled}
    {autofocus}
    {onkeydown}
    item={option}
  />
{:else if value}
  <div class="picked">
    <span class="label">{label}</span>
    <div class="chosen">
      {#if 'product' in value}
        <Thumb size="md" src={mediaUrl(value.product.image_url)} />
        <span class="text">
          <span class="name">{value.product.name}</span>
          {#if value.product.default_price}
            <span class="sub">{formatKroner(value.product.default_price)}</span>
          {/if}
        </span>
      {:else}
        <span class="icon"><PencilLine /></span>
        <span class="text">
          <span class="name">{value.title}</span>
          <span class="sub">{t('gifts.pick.noProduct')}</span>
        </span>
      {/if}
      <IconButton icon={X} label={t('ui.clear')} size="sm" onclick={() => (value = null)} />
    </div>
  </div>
{:else}
  <Combobox
    {label}
    bind:query
    items={options}
    key={keyOf}
    text={textOf}
    onselect={pick}
    loading={fetching || (search.isFetching && !link)}
    placeholder={t('gifts.swapPickerPlaceholder')}
    hint={note ?? t('gifts.swapPickerHint')}
    {error}
    {autofocus}
    item={option}
  />
{/if}

{#if draft}
  <ProductSheet bind:open={draftOpen} {draft} onsaved={picked} />
{/if}

<style>
  .picked {
    display: grid;
    gap: var(--s2);
  }

  .label {
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .chosen {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--control-h);
    padding: var(--s1);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .text {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .icon {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: var(--control-h-sm);
    height: var(--control-h-sm);
    border-radius: var(--radius-md);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .icon :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .option-text {
    display: grid;
    min-width: 0;
  }

  .sub {
    color: var(--text-3);
    font-size: var(--t-xs);
  }
</style>
