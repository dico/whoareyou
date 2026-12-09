<!--
  «Legg til fra nettbutikk» (/gifts/add#p=…): where the Chrome extension («Legg til i
  WhoareYou», extension/) sends the product on the page the owner is looking at, read in their
  own browser, so shops that turn the server away (elkjop.no, multicom.no …) work too. The
  owner checks the name, price and picture (one of the shop's), and then either adds it as an
  idea or gift (GiftSheet, with the product picked) or just saves the product. A product with
  the same link is offered instead of making a second one. Without #p= the page says how to
  use the extension, with a link to how to install it (Innstillinger → Chrome-utvidelse). The
  fragment is read once and then dropped from the address, so a reload does not offer the
  same product again.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { replaceState } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Gift from '@lucide/svelte/icons/gift';
  import Package from '@lucide/svelte/icons/package';
  import Puzzle from '@lucide/svelte/icons/puzzle';
  import { planningQuery, productsByUrlQuery, saveProduct } from '#lib/api/queries/gifts.ts';
  import GiftSheet from '#lib/domain/GiftSheet.svelte';
  import GiftsNav from '#lib/domain/GiftsNav.svelte';
  import ImageChoices from '#lib/domain/ImageChoices.svelte';
  import { priceOf, type ProductRef } from '#lib/domain/gifts.ts';
  import { productFromHash } from '#lib/domain/product-import.ts';
  import { peekProduct } from '#lib/domain/product-peek.svelte.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import Input from '#lib/ui/Input.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  // Read once: the fragment is dropped below, and what the owner types wins after that.
  const incoming = untrack(() => productFromHash(page.url.hash));

  let name = $state(incoming?.name ?? '');
  let price = $state(incoming?.price != null ? String(incoming.price).replace('.', ',') : '');
  let image = $state<string | null>(incoming?.images[0] ?? null);

  $effect(() => {
    if (!page.url.hash) return;
    untrack(() => {
      void replaceState(resolve('/gifts/add'), page.state);
    });
  });

  const existing = createQuery(() => ({
    ...productsByUrlQuery(incoming?.url ?? ''),
    enabled: !!incoming
  }));
  const same = $derived(existing.data?.products[0] ?? null);

  // The occasions for GiftSheet, with the next one picked.
  const plan = createQuery(() => planningQuery(null));
  const create = createMutation(() => saveProduct);

  /** The product saved here (or the one that was already there), for GiftSheet. */
  let saved = $state<ProductRef | null>(null);
  let giftOpen = $state(false);

  const nameError = $derived(name.trim() ? undefined : t('gifts.add.nameMissing'));
  const foreign = $derived(
    incoming?.currency && incoming.currency !== 'NOK' ? incoming.currency : null
  );

  async function product(): Promise<ProductRef | null> {
    if (saved) return saved;
    if (!incoming || nameError) return null;
    const values = {
      name: name.trim(),
      url: incoming.url,
      image_url: image,
      default_price: priceOf(price),
      ...(foreign ? { currency_code: foreign } : {})
    };
    try {
      const uuid = await create.mutateAsync({ values });
      saved = {
        uuid,
        name: values.name,
        image_url: values.image_url,
        default_price: values.default_price != null ? String(values.default_price) : null
      };
      return saved;
    } catch (err) {
      toast(t('ui.failed', { reason: errorText(err) }), { tone: 'bad' });
      return null;
    }
  }

  function useExisting() {
    if (!same) return;
    saved = {
      uuid: same.uuid,
      name: same.name,
      image_url: same.image_url,
      default_price: same.default_price
    };
    giftOpen = true;
  }

  async function asGift() {
    if (await product()) giftOpen = true;
  }

  async function onlySave() {
    const done = await product();
    if (!done) return;
    toast(t('gifts.add.saved', { name: done.name }), { tone: 'ok' });
    peekProduct(done.uuid);
  }
</script>

<GiftsNav current="products" />
<PageHeader
  title={t('gifts.add.title')}
  phoneTitle={t('gifts.title')}
  showOnPhone
  back={{ href: resolve('/gifts/products'), label: t('gifts.products') }}
/>

{#if !incoming}
  <Card>
    <EmptyState icon={Puzzle} title={t('gifts.add.none')} text={t('gifts.add.noneText')}>
      {#snippet action()}
        <Button size="sm" href={v2Path('/settings/extension')}>
          {t('extension.installLink')}
        </Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else}
  <div class="layout">
    <Card pad>
      <form
        class="form"
        aria-label={t('gifts.add.title')}
        onsubmit={(e) => {
          e.preventDefault();
          void asGift();
        }}
      >
        <p class="from">
          {t('gifts.add.from', { shop: incoming.shop })}
          <!-- eslint-disable svelte/no-navigation-without-resolve -- the shop's own page -->
          <a class="shop" href={incoming.url} target="_blank" rel="noopener noreferrer">
            {t('gifts.add.openShop')}
            <ExternalLink size={14} aria-hidden="true" />
          </a>
          <!-- eslint-enable svelte/no-navigation-without-resolve -->
        </p>

        {#if same}
          <div class="same" role="status">
            <p>
              <strong>{t('gifts.add.exists')}</strong>
              <button type="button" class="link" onclick={() => peekProduct(same.uuid)}>
                {same.name}
              </button>
              {#if same.default_price}· {formatKroner(same.default_price)}{/if}
            </p>
            <p class="hint">{t('gifts.add.existsText')}</p>
          </div>
        {/if}

        <div class="picture">
          <Thumb size="fill" src={image} alt={name} icon={Package} />
        </div>

        {#if incoming.images.length}
          <ImageChoices images={incoming.images} bind:value={image} />
        {/if}

        <Input label={t('gifts.add.name')} bind:value={name} error={nameError} maxlength={300} />
        <Input
          label={t('gifts.add.price')}
          bind:value={price}
          inputmode="decimal"
          hint={foreign ? t('gifts.add.currency', { currency: foreign }) : undefined}
          optional
        />

        <div class="actions">
          {#if same}
            <Button variant="primary" icon={Gift} onclick={useExisting}>
              {t('gifts.add.useExisting')}
            </Button>
            <Button type="submit" loading={create.isPending} disabled={!!nameError}>
              {t('gifts.add.saveNew')}
            </Button>
          {:else}
            <Button
              variant="primary"
              type="submit"
              icon={Gift}
              loading={create.isPending}
              disabled={!!nameError}
            >
              {t('gifts.add.asGift')}
            </Button>
            <Button onclick={() => void onlySave()} disabled={create.isPending || !!nameError}>
              {t('gifts.add.onlySave')}
            </Button>
          {/if}
        </div>
      </form>
    </Card>
  </div>
{/if}

<GiftSheet
  bind:open={giftOpen}
  product={saved}
  occasion={plan.data?.occasion?.uuid ?? null}
  occasions={plan.data?.occasions ?? []}
/>

<style>
  .layout {
    max-width: 36rem;
  }

  .form {
    display: grid;
    gap: var(--s4);
  }

  .from {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2) var(--s3);
    align-items: baseline;
    margin: 0;
    color: var(--text-2);
  }

  .shop {
    display: inline-flex;
    gap: var(--s1);
    align-items: center;
    color: var(--primary);
    font-weight: 550;
  }

  .picture {
    width: min(100%, 16rem);
  }

  .same {
    display: grid;
    gap: var(--s2);
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .same p {
    margin: 0;
  }

  .hint {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--primary);
    font: inherit;
    font-weight: 550;
    cursor: pointer;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
</style>
