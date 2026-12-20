<!--
  Add or change a product, in a Sheet: name, price, a picture (PhotoInput: a file, the phone's
  camera, or dropped on the box), and where to buy it (a shop link fills in what the page
  says, by itself when the link is left or saved, or with «Hent»). A product that is there has
  its shops in one list instead (ProductShops: its own link first, each with ⋯ «Endre lenken»
  and «Slett lenken», and + for another; a new shop's page brings its picture to a product
  without one): the owner found a link field and a second list of links (12 Dec). A shop that
  stops the server is read by the
  owner's Chrome extension instead (product-read.ts), with the page's pictures to choose from
  (ImageChoices). Only what is edited: who got it and who wishes for it are on the product's
  page (/gifts/products/<uuid>). Without a price of its own, the price is what the last gift
  cost, and says so. «Gaven er et beløp» (money, a gift card) has no price: each gift has its
  own amount, shown with it («Penger (1 000 kr)»). The picture it has shows beside the name until a new one is picked.
  «Slett produkt» is the red button in the footer (Sheet `remove`).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Download from '@lucide/svelte/icons/download';
  import X from '@lucide/svelte/icons/x';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    deleteProduct,
    productQuery,
    saveProduct,
    uploadProductImage
  } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Checkbox from '#lib/ui/Checkbox.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatKroner } from '#lib/ui/format.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import PhotoInput from '#lib/ui/PhotoInput.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { isUrl, priceOf, type ProductRef } from './gifts.ts';
  import ImageChoices from './ImageChoices.svelte';
  import ProductShops from './ProductShops.svelte';
  import { readProduct } from './product-read.ts';
  import { allowed } from './permissions.ts';
  import { errorText, fieldErrors } from './error-text.ts';

  let {
    open = $bindable(false),
    uuid = null,
    draft = null,
    ondeleted,
    onsaved
  }: {
    open: boolean;
    /** null: a new product. */
    uuid?: string | null;
    /** A new product from a link whose page could not be read: the link and a guessed name. */
    draft?: { url: string; name: string } | null;
    /** After «Slett produkt» (the product's page goes back to the list). */
    ondeleted?: () => void;
    /** After «Lagre», with the product as saved (ProductPicker picks it). */
    onsaved?: (product: ProductRef) => void;
  } = $props();

  const detail = createQuery(() => ({
    ...productQuery(uuid ?? ''),
    enabled: open && Boolean(uuid)
  }));
  const save = createMutation(() => saveProduct);
  const upload = createMutation(() => uploadProductImage);
  const remove = createMutation(() => deleteProduct);
  // Deleting is as the role allows (lib/domain/permissions.ts); «Egne» is decided by the server.
  const me = createQuery(() => meQuery());
  const mayDelete = $derived(allowed(me.data?.permissions, 'gifts.delete'));

  let name = $state('');
  let price = $state('');
  /** «Gaven er et beløp» (money, a gift card): each gift has its own amount, so no price here. */
  let isAmount = $state(false);
  let url = $state('');
  let description = $state('');
  let imageUrl = $state<string | null>(null);
  let photos = $state<File[]>([]);
  const photo = $derived(photos[0] ?? null);
  let fetching = $state(false);
  /** The Chrome extension is reading the link now (it takes a few seconds). */
  let viaExtension = $state(false);
  /** The pictures on the shop's page, when it had several (read by the extension). */
  let choices = $state<string[]>([]);
  let saving = $state(false);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');
  let filled = '';
  /** The link last read, and the reading (so «Lagre» can wait for it). */
  let fetchedFrom = '';
  let reading: Promise<void> = Promise.resolve();

  $effect.pre(() => {
    if (open) untrack(reset);
  });

  function reset() {
    name = '';
    price = '';
    isAmount = false;
    url = '';
    description = '';
    imageUrl = null;
    photos = [];
    choices = [];
    errors = {};
    failure = '';
    filled = '';
    fetchedFrom = '';
    reading = Promise.resolve();
    if (!uuid && draft) {
      // Its page was just tried: not again by itself, only with «Hent».
      name = draft.name;
      url = draft.url;
      fetchedFrom = draft.url;
    }
    fill();
  }

  /** The form gets the product's values once they have loaded. */
  function fill() {
    const p = detail.data?.product;
    if (!uuid || !p || filled === uuid) return;
    filled = uuid;
    name = p.name;
    isAmount = p.is_amount;
    // Without a price of its own, what the last gift cost (said under the field).
    price = p.default_price
      ? String(Number(p.default_price))
      : lastPaid && !p.is_amount
        ? String(lastPaid.price)
        : '';
    url = p.url ?? '';
    description = p.description ?? '';
    imageUrl = p.image_url;
    seenPrice = p.default_price;
  }

  $effect(() => {
    if (open && detail.data) untrack(fill);
  });

  // The own shop's price changed under «Butikklenker» (it is the product's price): the field
  // follows, so «Lagre» does not put the old one back.
  let seenPrice: string | null = null;
  $effect(() => {
    const now = detail.data?.product.default_price ?? null;
    untrack(() => {
      if (!uuid || filled !== uuid || now === seenPrice) return;
      seenPrice = now;
      price = now ? String(Number(now)) : '';
    });
  });

  // Only pictures: a file dropped on the box can be anything.
  $effect(() => {
    if (!photos.some((file) => !file.type.startsWith('image/'))) return;
    photos = photos.filter((file) => file.type.startsWith('image/'));
    failure = t('gifts.swapNotImage');
  });

  /** «Hent»: fills in what is still empty from the shop's page. */
  function fetchFromLink(): Promise<void> {
    if (!isUrl(url)) return reading;
    // Left and then «Hent» at once: the same link is read once (the extension opens a tab).
    if (fetching && url.trim() === fetchedFrom) return reading;
    fetchedFrom = url.trim();
    reading = readPage(fetchedFrom);
    return reading;
  }

  /**
   * A link pasted and left, or saved straight away, is read by itself when something is still
   * empty, the picture above all: the owner added a shop's link with «Lagre» and no «Hent»,
   * and the product stayed without a picture (9 Dec).
   */
  function linkChanged(): Promise<void> {
    const empty = !name.trim() || !price.trim() || (!imageUrl && !photo);
    if (empty && isUrl(url) && url.trim() !== fetchedFrom) return fetchFromLink();
    return reading;
  }

  async function readPage(link: string) {
    fetching = true;
    try {
      const found = await readProduct(link, () => (viaExtension = true));
      if (!found.ok) {
        if (found.triedExtension) toast(t('gifts.extensionFailed'), { tone: 'info' });
        else if (found.why === 'blocked') toast(t('gifts.scrapeBlocked'), { tone: 'info' });
        else toast(t('gifts.scrapeNoData'));
        return;
      }
      if (!name.trim() && found.name) name = found.name;
      if (!price && found.price) price = String(found.price);
      if (!description.trim() && found.description) description = found.description;
      if (!imageUrl && !photo) pictures(found.images);
    } finally {
      fetching = false;
      viaExtension = false;
    }
  }

  /** The first of the shop's pictures, and the rest to choose from. */
  function pictures(images: string[]) {
    if (!images.length) return;
    imageUrl = images[0];
    choices = images.length > 1 ? images : [];
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    saving = true;
    // A link not read yet (no «Hent»), or still being read: what it has comes along.
    if (!uuid && (!name.trim() || (!imageUrl && !photo))) await linkChanged();
    else await reading;
    if (!name.trim()) {
      errors.name = t('gifts.sheet.needName');
      saving = false;
      return;
    }
    try {
      const saved = await save.mutateAsync({
        uuid: uuid ?? undefined,
        values: {
          name: name.trim(),
          default_price: isAmount ? null : priceOf(price),
          is_amount: isAmount,
          // A product that is there changes its shops under «Butikklenker», at once
          ...(uuid ? {} : { url: url.trim() || null }),
          description: description.trim() || null,
          image_url: imageUrl
        }
      });
      const image = photo
        ? (await upload.mutateAsync({ uuid: saved, file: photo })).image_url
        : imageUrl;
      open = false;
      const cost = isAmount ? null : priceOf(price);
      onsaved?.({
        uuid: saved,
        name: name.trim(),
        image_url: image,
        default_price: cost === null ? null : String(cost)
      });
    } catch (error) {
      if (error instanceof ApiError && error.fields) errors = fieldErrors(error);
      else failure = t('ui.failed', { reason: errorText(error) });
    } finally {
      saving = false;
    }
  }

  async function drop() {
    if (!uuid) return;
    const ok = await confirmDialog({
      title: t('gifts.deleteProduct'),
      text: t('gifts.deleteProductConfirm'),
      confirmLabel: t('gifts.sheet.delete'),
      danger: true
    });
    if (ok)
      remove.mutate(
        { uuid },
        {
          onSuccess: () => {
            open = false;
            ondeleted?.();
          }
        }
      );
  }

  /** The newest gift with a price: what was paid last, and at which occasion. */
  const lastPaid = $derived.by(() => {
    const o = detail.data?.orders.find((x) => x.price && Number(x.price) > 0);
    return o ? { price: Math.round(Number(o.price)), name: o.event_name ?? o.title } : null;
  });

  // The picture it has (or one read from the shop), until a new one is picked.
  const picture = $derived(photo ? null : mediaUrl(imageUrl));
</script>

<Sheet
  bind:open
  title={uuid ? t('gifts.editProduct') : t('gifts.newProduct')}
  size="lg"
  remove={uuid && mayDelete
    ? { label: t('gifts.deleteProduct'), onclick: () => void drop(), loading: remove.isPending }
    : undefined}
>
  <form id="product-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <div class="top" class:pictured={Boolean(picture)}>
      {#if picture}
        <div class="picture">
          <Thumb size="lg" src={picture} alt={name} />
          <Button size="sm" variant="ghost" icon={X} onclick={() => (imageUrl = null)}>
            {t('gifts.removePhoto')}
          </Button>
        </div>
      {/if}
      <div class="fields">
        <!-- A new product starts in its name (Sheet focuses it). -->
        <Input
          label={t('gifts.productName')}
          bind:value={name}
          error={errors.name}
          required
          autofocus={!uuid}
        />
        {#if !isAmount}
          <Input
            label={t('gifts.price')}
            bind:value={price}
            inputmode="decimal"
            optional
            hint={lastPaid && priceOf(price) === lastPaid.price
              ? t('gifts.lastPaid', {
                  price: formatKroner(String(lastPaid.price)),
                  name: lastPaid.name
                })
              : undefined}
            error={errors.default_price}
          />
        {/if}
        <Checkbox label={t('gifts.isAmount')} bind:checked={isAmount} />
      </div>
    </div>
    {#if choices.length > 1 && !photo}
      <ImageChoices images={choices} bind:value={imageUrl} none={false} />
    {/if}
    {#if !uuid}
      <div class="link">
        <Input
          label={t('gifts.sheet.link')}
          type="url"
          bind:value={url}
          optional
          placeholder={t('gifts.pasteUrl')}
          hint={viaExtension ? t('gifts.pick.viaExtension') : undefined}
          error={errors.url}
          onchange={linkChanged}
        />
        <Button icon={Download} onclick={fetchFromLink} loading={fetching} disabled={!isUrl(url)}>
          {t('gifts.sheet.fetch')}
        </Button>
      </div>
    {/if}
    <Textarea label={t('gifts.description')} bind:value={description} optional rows={3} />
    <PhotoInput label={t('gifts.productImage')} bind:files={photos} accept="image/*" max={1} />
  </form>
  <!-- After the form: ProductShops has forms of its own -->
  {#if uuid && detail.data}
    <div class="shops">
      <ProductShops
        url={detail.data.product.url}
        links={detail.data.links}
        product={uuid}
        price={detail.data.product.default_price}
        unfold
        onread={(images: string[]) => {
          if (!imageUrl && !photo) pictures(images);
        }}
      />
    </div>
  {/if}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="product-form" loading={saving}>
      {t('gifts.sheet.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .top {
    display: grid;
    gap: var(--s4);
    align-items: start;
  }

  .top.pictured {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .picture {
    display: grid;
    gap: var(--s2);
    justify-items: center;
  }

  .fields {
    display: grid;
    gap: var(--s4);
  }

  .link {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--s2);
    align-items: end;
  }

  .shops {
    margin-top: var(--s5);
  }

  @media (width <= 479px) {
    .top.pictured {
      grid-template-columns: 1fr;
      justify-items: start;
    }
  }
</style>
