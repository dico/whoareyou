<!--
  «Bytt produkt»: point one gift at another product. Imported or quickly noted gifts often
  share a generic product («Genser», «Bok»); when you know what it was, this changes that
  one gift and every other gift keeps the generic one. The new product can be one from
  before, a new one by name or from a shop link, or a photo taken with the phone's camera.
  The photo goes on the new product (a product that has a picture keeps it).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { GiftCard } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import {
    productQuery,
    saveGift,
    saveProduct,
    uploadProductImage
  } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import PhotoInput from '#lib/ui/PhotoInput.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import ProductPicker from './ProductPicker.svelte';
  import { namesOf, type PickedThing } from './gifts.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    gift,
    onswapped
  }: {
    open: boolean;
    gift: GiftCard | null;
    /** After the swap, with the gift's new product (the gift's panel follows it). */
    onswapped?: (product: { uuid: string; name: string }) => void;
  } = $props();

  const current = createQuery(() => ({
    ...productQuery(gift?.product_uuid ?? ''),
    enabled: open && Boolean(gift?.product_uuid)
  }));

  const makeProduct = createMutation(() => saveProduct);
  const upload = createMutation(() => uploadProductImage);
  const save = createMutation(() => saveGift);

  let thing = $state<PickedThing | null>(null);
  let photos = $state<File[]>([]);
  const photo = $derived(photos[0] ?? null);
  let failure = $state('');
  let saving = $state(false);
  // A product made by an earlier try that then failed (on the photo, say): used again on retry.
  let made: { key: string; uuid: string; name: string } | null = null;

  // Start empty each time it opens.
  $effect.pre(() => {
    if (!open) return;
    untrack(() => {
      thing = null;
      photos = [];
      failure = '';
      made = null;
    });
  });

  /** «"Genser" stays on 2 other gifts.» */
  const keeps = $derived.by(() => {
    const others = (current.data?.orders.length ?? 1) - 1;
    const name = current.data?.product.name ?? gift?.title ?? '';
    if (others === 1) return t('gifts.swapSharedOne', { name });
    if (others > 1) return t('gifts.swapSharedMany', { name, count: others });
    return t('gifts.swapOnlyThis');
  });

  // A product that has a picture keeps it: a photo would change it on every gift.
  const hasPicture = $derived(Boolean(thing && 'product' in thing && thing.product.image_url));

  // Only pictures: a file dropped on the box can be anything.
  $effect(() => {
    if (!photos.some((file) => !file.type.startsWith('image/'))) return;
    photos = photos.filter((file) => file.type.startsWith('image/'));
    failure = t('gifts.swapNotImage');
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!gift) return;
    failure = '';
    if (thing && 'product' in thing && thing.product.uuid === gift.product_uuid) {
      failure = t('gifts.swapSameProduct');
      return;
    }
    if (!thing && !photo) {
      failure = t('gifts.swapNeedProduct');
      return;
    }
    saving = true;
    try {
      let target: { uuid: string; name: string };
      if (thing && 'product' in thing) {
        target = { uuid: thing.product.uuid, name: thing.product.name };
      } else {
        // A new product by name, or with the gift's own name when there is only a photo.
        const name = (thing?.title ?? '').trim() || gift.title;
        if (made?.key === name) target = made;
        else {
          const uuid = await makeProduct.mutateAsync({ values: { name } });
          target = { uuid, name };
          made = { key: name, ...target };
        }
      }
      if (photo && !hasPicture) {
        await upload.mutateAsync({ uuid: target.uuid, file: photo });
      }
      await save.mutateAsync({
        uuid: gift.uuid,
        values: { product_uuid: target.uuid, title: target.name }
      });
      onswapped?.(target);
      open = false;
    } catch (error) {
      failure = t('ui.failed', { reason: errorText(error) });
    } finally {
      saving = false;
    }
  }

  const meta = $derived.by(() => {
    if (!gift) return '';
    const parts: string[] = [];
    if (gift.givers.length) parts.push(`${t('gifts.from')} ${namesOf(gift.givers)}`);
    if (gift.recipients.length) parts.push(`${t('gifts.to')} ${namesOf(gift.recipients)}`);
    return parts.join(' · ');
  });
</script>

<Sheet bind:open title={t('gifts.swapProduct')} description={keeps}>
  <form id="swap-form" class="form" onsubmit={submit} novalidate>
    {#if gift}
      <div class="gift">
        <Thumb size="md" src={mediaUrl(gift.image)} />
        <span class="text">
          <span class="name">{gift.title}</span>
          {#if meta}<span class="meta">{meta}</span>{/if}
        </span>
      </div>
    {/if}
    <FormError message={failure} />
    <ProductPicker
      label={t('gifts.swapNewProduct')}
      bind:value={thing}
      exclude={gift?.product_uuid ?? undefined}
      newText={(name: string) => t('gifts.createProduct', { name })}
      autofocus
    />
    {#if !hasPicture}
      <PhotoInput
        label={t('gifts.productImage')}
        hint={t('gifts.swapPhotoHint')}
        bind:files={photos}
        accept="image/*"
        max={1}
      />
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="swap-form" loading={saving}>
      {t('gifts.swapProduct')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .gift {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .text {
    display: grid;
    min-width: 0;
  }

  .name {
    font-weight: 550;
  }

  .meta {
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
