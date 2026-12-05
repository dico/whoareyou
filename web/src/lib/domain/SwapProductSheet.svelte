<!--
  «Bytt produkt»: point one gift at another product. Imported or quickly noted gifts often
  share a generic product («Genser», «Bok»); when you know what it was, this changes that
  one gift and every other gift keeps the generic one. The new product can be one from
  before, a new one by name or from a shop link, or a photo taken with the phone's camera.
  The photo goes on the new product (a product that has a picture keeps it).
  Open item: the plain file inputs become PhotoInput (phase 4) once that is merged.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Camera from '@lucide/svelte/icons/camera';
  import ImageIcon from '@lucide/svelte/icons/image';
  import X from '@lucide/svelte/icons/x';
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
  import IconButton from '#lib/ui/IconButton.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import ProductPicker from './ProductPicker.svelte';
  import { namesOf, type PickedThing } from './gifts.ts';

  let {
    open = $bindable(false),
    gift
  }: {
    open: boolean;
    gift: GiftCard | null;
  } = $props();

  const current = createQuery(() => ({
    ...productQuery(gift?.product_uuid ?? ''),
    enabled: open && Boolean(gift?.product_uuid)
  }));

  const makeProduct = createMutation(() => saveProduct);
  const upload = createMutation(() => uploadProductImage);
  const save = createMutation(() => saveGift);

  let thing = $state<PickedThing | null>(null);
  let photo = $state<File | null>(null);
  let preview = $state('');
  let failure = $state('');
  let saving = $state(false);
  // A product made by an earlier try that then failed (on the photo, say): used again on retry.
  let made: { key: string; uuid: string; name: string } | null = null;
  let camera = $state<HTMLInputElement>();
  let files = $state<HTMLInputElement>();

  // Start empty each time it opens.
  $effect.pre(() => {
    if (!open) return;
    untrack(() => {
      thing = null;
      setPhoto(null);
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
    if (!file.type.startsWith('image/')) {
      failure = t('gifts.swapNotImage');
      return;
    }
    failure = '';
    setPhoto(file);
  }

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
      open = false;
    } catch (error) {
      failure = t('ui.failed', { message: error instanceof Error ? error.message : '' });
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
    />
    {#if !hasPicture}
      <div class="photo">
        {#if preview}
          <div class="preview">
            <img src={preview} alt={t('gifts.productImage')} />
            <IconButton
              icon={X}
              label={t('gifts.removePhoto')}
              size="sm"
              onclick={() => setPhoto(null)}
            />
          </div>
        {:else}
          <div class="buttons">
            <Button icon={Camera} onclick={() => camera?.click()}>{t('gifts.takePhoto')}</Button>
            <Button icon={ImageIcon} variant="ghost" onclick={() => files?.click()}>
              {t('gifts.choosePhoto')}
            </Button>
          </div>
        {/if}
        <p class="hint">{t('gifts.swapPhotoHint')}</p>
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

  .meta,
  .hint {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .photo {
    display: grid;
    gap: var(--s2);
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .preview {
    position: relative;
    justify-self: start;
  }

  .preview img {
    display: block;
    max-width: 100%;
    max-height: 12rem;
    border-radius: var(--radius-md);
  }

  .preview :global(.icon-btn) {
    position: absolute;
    top: var(--s1);
    right: var(--s1);
    background: var(--surface);
  }
</style>
