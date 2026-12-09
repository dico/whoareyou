<!--
  Add or change a product, in a Sheet: name, price, a picture (PhotoInput: a file, the phone's
  camera, or dropped on the box), and where to buy it (a shop link fills in what the page
  says, by itself when the link is left or saved, or with «Hent»; a shop link added under it
  brings its picture to a product without one). A shop that stops the server is read by the
  owner's Chrome extension instead (product-read.ts), with the page's pictures to choose from
  (ImageChoices). Only what is edited: who got it and who wishes for it are on the product's
  page (/gifts/products/<uuid>). Without a price of its own, the price is what the last gift
  cost, and says so. The picture it has shows beside the name until a new one is picked.
  «Slett produkt» is the red button in the footer (Sheet `remove`).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Download from '@lucide/svelte/icons/download';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    addProductLink,
    deleteProduct,
    productQuery,
    removeProductLink,
    saveProduct,
    uploadProductImage
  } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatKroner } from '#lib/ui/format.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import PhotoInput from '#lib/ui/PhotoInput.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { safeHref } from '#lib/safe-href.ts';
  import { isUrl, priceOf, type ProductRef } from './gifts.ts';
  import ImageChoices from './ImageChoices.svelte';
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
  const addLink = createMutation(() => addProductLink);
  const dropLink = createMutation(() => removeProductLink);

  let name = $state('');
  let price = $state('');
  let url = $state('');
  let description = $state('');
  let imageUrl = $state<string | null>(null);
  let photos = $state<File[]>([]);
  const photo = $derived(photos[0] ?? null);
  let newLink = $state('');
  let fetching = $state(false);
  /** Which link the Chrome extension is reading now (it takes a few seconds). */
  let viaExtension = $state<'link' | 'extra' | null>(null);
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
    url = '';
    description = '';
    imageUrl = null;
    photos = [];
    choices = [];
    newLink = '';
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
    // Without a price of its own, what the last gift cost (said under the field).
    price = p.default_price
      ? String(Number(p.default_price))
      : lastPaid
        ? String(lastPaid.price)
        : '';
    url = p.url ?? '';
    description = p.description ?? '';
    imageUrl = p.image_url;
  }

  $effect(() => {
    if (open && detail.data) untrack(fill);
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
      const found = await readProduct(link, () => (viaExtension = 'link'));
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
      viaExtension = null;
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
    if (!name.trim() || (!imageUrl && !photo)) await linkChanged();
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
          default_price: priceOf(price),
          url: url.trim() || null,
          description: description.trim() || null,
          image_url: imageUrl
        }
      });
      const image = photo
        ? (await upload.mutateAsync({ uuid: saved, file: photo })).image_url
        : imageUrl;
      open = false;
      const cost = priceOf(price);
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

  function addShopLink() {
    if (!uuid || !isUrl(newLink)) return;
    const link = newLink.trim();
    addLink.mutate(
      { uuid, url: link, store_name: new URL(link).hostname.replace(/^www\./, '') },
      {
        onSuccess: () => {
          newLink = '';
          // Without a picture, the product takes the one on the shop's page (kept on «Lagre»).
          if (imageUrl || photo) return;
          void readProduct(link, () => (viaExtension = 'extra')).then((found) => {
            viaExtension = null;
            if (found.ok && !imageUrl && !photo) pictures(found.images);
          });
        }
      }
    );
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
      </div>
    </div>
    {#if choices.length > 1 && !photo}
      <ImageChoices images={choices} bind:value={imageUrl} none={false} />
    {/if}
    <div class="link">
      <Input
        label={t('gifts.sheet.link')}
        type="url"
        bind:value={url}
        optional
        placeholder={t('gifts.pasteUrl')}
        hint={viaExtension === 'link' ? t('gifts.pick.viaExtension') : undefined}
        error={errors.url}
        onchange={linkChanged}
      />
      <Button icon={Download} onclick={fetchFromLink} loading={fetching} disabled={!isUrl(url)}>
        {t('gifts.sheet.fetch')}
      </Button>
    </div>
    <Textarea label={t('gifts.description')} bind:value={description} optional rows={3} />
    <PhotoInput label={t('gifts.productImage')} bind:files={photos} accept="image/*" max={1} />

    {#if uuid && detail.data}
      <section>
        <h3>{t('gifts.storeLinks')}</h3>
        {#if detail.data.links.length}
          <ul class="list">
            {#each detail.data.links as link (link.id)}
              <li>
                <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a shop outside the app -->
                <a href={safeHref(link.url)} target="_blank" rel="noopener noreferrer" class="shop">
                  <ExternalLink />
                  <span>{link.store_name ?? link.url}</span>
                </a>
                {#if link.price}<span class="price">{formatKroner(link.price)}</span>{/if}
                <IconButton
                  icon={X}
                  label={t('gifts.sheet.removeLink')}
                  size="sm"
                  onclick={() => dropLink.mutate({ id: link.id })}
                />
              </li>
            {/each}
          </ul>
        {/if}
        <div class="link">
          <Input
            label={t('gifts.sheet.addLink')}
            hideLabel
            type="url"
            bind:value={newLink}
            placeholder={t('gifts.addLinkPlaceholder')}
            hint={viaExtension === 'extra' ? t('gifts.pick.viaExtension') : undefined}
          />
          <IconButton
            icon={Plus}
            label={t('gifts.sheet.addLink')}
            onclick={addShopLink}
            disabled={!isUrl(newLink)}
          />
        </div>
      </section>
    {/if}
  </form>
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

  section {
    display: grid;
    gap: var(--s2);
  }

  h3 {
    font-size: var(--t-sm);
    font-weight: 650;
  }

  .list {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .list li {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    border-bottom: var(--hairline) solid var(--border);
  }

  .shop {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
    color: var(--primary);
  }

  .shop span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .shop :global(svg) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .price {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  @media (width <= 479px) {
    .top.pictured {
      grid-template-columns: 1fr;
      justify-items: start;
    }
  }
</style>
