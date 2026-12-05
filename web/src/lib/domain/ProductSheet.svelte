<!--
  Add or change a product, in a Sheet: name, price, a picture (a file or the phone's camera),
  where to buy it (a shop link fills in what the page says), and for one you have, who got
  it and who wishes for it. Open item: the plain file inputs become PhotoInput (phase 4).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Camera from '@lucide/svelte/icons/camera';
  import Download from '@lucide/svelte/icons/download';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import ImageIcon from '@lucide/svelte/icons/image';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash from '@lucide/svelte/icons/trash-2';
  import X from '@lucide/svelte/icons/x';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import {
    addProductLink,
    deleteProduct,
    productQuery,
    removeProductLink,
    saveProduct,
    scrapeProduct,
    uploadProductImage
  } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatKroner } from '#lib/ui/format.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { isUrl, namesOf, priceOf } from './gifts.ts';

  let {
    open = $bindable(false),
    uuid = null
  }: {
    open: boolean;
    /** null: a new product. */
    uuid?: string | null;
  } = $props();

  const detail = createQuery(() => ({
    ...productQuery(uuid ?? ''),
    enabled: open && Boolean(uuid)
  }));
  const save = createMutation(() => saveProduct);
  const upload = createMutation(() => uploadProductImage);
  const remove = createMutation(() => deleteProduct);
  const addLink = createMutation(() => addProductLink);
  const dropLink = createMutation(() => removeProductLink);

  let name = $state('');
  let price = $state('');
  let url = $state('');
  let description = $state('');
  let imageUrl = $state<string | null>(null);
  let photo = $state<File | null>(null);
  let preview = $state('');
  let newLink = $state('');
  let fetching = $state(false);
  let saving = $state(false);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');
  let filled = '';
  let camera = $state<HTMLInputElement>();
  let files = $state<HTMLInputElement>();

  $effect.pre(() => {
    if (open) untrack(reset);
  });

  function reset() {
    name = '';
    price = '';
    url = '';
    description = '';
    imageUrl = null;
    setPhoto(null);
    newLink = '';
    errors = {};
    failure = '';
    filled = '';
    fill();
  }

  /** The form gets the product's values once they have loaded. */
  function fill() {
    const p = detail.data?.product;
    if (!uuid || !p || filled === uuid) return;
    filled = uuid;
    name = p.name;
    price = p.default_price ? String(Number(p.default_price)) : '';
    url = p.url ?? '';
    description = p.description ?? '';
    imageUrl = p.image_url;
  }

  $effect(() => {
    if (open && detail.data) untrack(fill);
  });

  function setPhoto(file: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    photo = file;
    preview = file ? URL.createObjectURL(file) : '';
  }

  function picked(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) failure = t('gifts.swapNotImage');
    else setPhoto(file);
  }

  /** Fills in what is still empty from the shop's page. */
  async function fetchFromLink() {
    if (!isUrl(url)) return;
    fetching = true;
    try {
      const page = await scrapeProduct(url.trim());
      if (page.blocked) toast(t('gifts.scrapeBlocked'), { tone: 'info' });
      else if (!page.title && !page.image_url && !page.price) toast(t('gifts.scrapeNoData'));
      else {
        if (!name.trim() && page.title) name = page.title;
        if (!price && page.price) price = String(priceOf(page.price) ?? '');
        if (!description.trim() && page.description) description = page.description;
        if (!imageUrl && !photo && page.image_url) imageUrl = page.image_url;
      }
    } catch (error) {
      toast(t('ui.failed', { message: error instanceof Error ? error.message : '' }), {
        tone: 'bad'
      });
    } finally {
      fetching = false;
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    if (!name.trim()) {
      errors.name = t('gifts.sheet.needName');
      return;
    }
    saving = true;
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
      if (photo) await upload.mutateAsync({ uuid: saved, file: photo });
      open = false;
    } catch (error) {
      if (error instanceof ApiError && error.fields) errors = { ...error.fields };
      else failure = t('ui.failed', { message: error instanceof Error ? error.message : '' });
    } finally {
      saving = false;
    }
  }

  function addShopLink() {
    if (!uuid || !isUrl(newLink)) return;
    addLink.mutate(
      {
        uuid,
        url: newLink.trim(),
        store_name: new URL(newLink.trim()).hostname.replace(/^www\./, '')
      },
      { onSuccess: () => (newLink = '') }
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
    if (ok) remove.mutate({ uuid }, { onSuccess: () => (open = false) });
  }

  const picture = $derived(preview || mediaUrl(imageUrl));
</script>

<Sheet bind:open title={uuid ? t('gifts.editProduct') : t('gifts.newProduct')} size="lg">
  <form id="product-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <div class="top">
      <div class="picture">
        <Thumb size="lg" src={picture} alt={name} />
        <div class="buttons">
          <IconButton
            icon={Camera}
            label={t('gifts.takePhoto')}
            size="sm"
            onclick={() => camera?.click()}
          />
          <IconButton
            icon={ImageIcon}
            label={t('gifts.choosePhoto')}
            size="sm"
            onclick={() => files?.click()}
          />
          {#if picture}
            <IconButton
              icon={X}
              label={t('gifts.removePhoto')}
              size="sm"
              onclick={() => {
                setPhoto(null);
                imageUrl = null;
              }}
            />
          {/if}
        </div>
        <input
          bind:this={camera}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onchange={picked}
        />
        <input bind:this={files} type="file" accept="image/*" hidden onchange={picked} />
      </div>
      <div class="fields">
        <Input label={t('gifts.productName')} bind:value={name} error={errors.name} required />
        <Input
          label={t('gifts.price')}
          bind:value={price}
          inputmode="decimal"
          optional
          error={errors.default_price}
        />
      </div>
    </div>
    <div class="link">
      <Input
        label={t('gifts.sheet.link')}
        type="url"
        bind:value={url}
        optional
        hint={t('gifts.pasteUrl')}
        error={errors.url}
      />
      <Button icon={Download} onclick={fetchFromLink} loading={fetching} disabled={!isUrl(url)}>
        {t('gifts.sheet.fetch')}
      </Button>
    </div>
    <Textarea label={t('gifts.description')} bind:value={description} optional rows={3} />

    {#if uuid && detail.data}
      <section>
        <h3>{t('gifts.storeLinks')}</h3>
        {#if detail.data.links.length}
          <ul class="list">
            {#each detail.data.links as link (link.id)}
              <li>
                <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a shop outside the app -->
                <a href={link.url} target="_blank" rel="noopener noreferrer" class="shop">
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
          />
          <IconButton
            icon={Plus}
            label={t('gifts.sheet.addLink')}
            onclick={addShopLink}
            disabled={!isUrl(newLink)}
          />
        </div>
      </section>

      {#if detail.data.orders.length}
        <section>
          <h3>{t('gifts.history')}</h3>
          <ul class="list">
            {#each detail.data.orders as order (order.uuid)}
              <li class="order">
                <span class="what">
                  <span>{order.event_name ?? order.title}</span>
                  <span class="sub">
                    {#if order.givers.length}{t('gifts.from')} {namesOf(order.givers)}{/if}
                    {#if order.recipients.length}
                      · {t('gifts.to')} {namesOf(order.recipients)}{/if}
                  </span>
                </span>
                {#if order.price}<span class="price">{formatKroner(order.price)}</span>{/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if detail.data.wishlist_items.length}
        <section>
          <h3>{t('gifts.wishlists')}</h3>
          <ul class="list">
            {#each detail.data.wishlist_items as item, i (i)}
              <li class="order">
                <span class="what">
                  <span>{item.first_name} {item.last_name ?? ''}</span>
                  {#if item.notes}<span class="sub">{item.notes}</span>{/if}
                </span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      <div class="danger">
        <Button variant="ghost" icon={Trash} onclick={drop} loading={remove.isPending}>
          {t('gifts.deleteProduct')}
        </Button>
      </div>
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
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--s4);
    align-items: start;
  }

  .picture {
    display: grid;
    gap: var(--s2);
    justify-items: center;
  }

  .buttons {
    display: flex;
    gap: var(--s1);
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

  .what {
    display: grid;
    flex: 1;
    min-width: 0;
    padding: var(--s2) 0;
  }

  .sub {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .price {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  .danger {
    display: flex;
  }

  @media (width <= 479px) {
    .top {
      grid-template-columns: 1fr;
      justify-items: start;
    }
  }
</style>
