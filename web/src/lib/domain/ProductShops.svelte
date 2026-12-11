<!--
  Where a product is sold, in a product's or a wish's panel: the product's own link first,
  then the other shops, each with its price and opening in a new tab. One shop shows at once
  under «Butikklenker»; several fold under «Butikklenker (3)», closed until it is pressed, so
  what comes below stays in sight (the owner's notes, 11 Dec). Wrap it in {#key} to close it
  again for the next product. With `product` (its uuid), a + beside the heading adds another
  shop: the link is read (by the server, or the Chrome extension when the shop stops it) for
  its price, and the shop is named by its address.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Plus from '@lucide/svelte/icons/plus';
  import type { GiftProductLink } from '#contracts';
  import { addProductLink } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import List from '#lib/ui/List.svelte';
  import Row from '#lib/ui/Row.svelte';
  import { safeHref } from '#lib/safe-href.ts';
  import { isUrl } from './gifts.ts';
  import { readProduct } from './product-read.ts';

  let {
    url,
    links,
    product
  }: {
    url: string | null;
    links: readonly GiftProductLink[];
    /** The product's uuid: shows «Legg til butikklenke» (+). */
    product?: string;
  } = $props();

  const shops = $derived([
    ...(url ? [{ key: 'own', url, name: hostOf(url), price: null }] : []),
    ...links.map((l) => ({
      key: String(l.id),
      url: l.url,
      name: l.store_name ?? hostOf(l.url),
      price: l.price
    }))
  ]);
  let open = $state(false);

  const add = createMutation(() => addProductLink);
  let adding = $state(false);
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
        <Button type="submit" size="sm" disabled={!isUrl(link)} loading={reading || add.isPending}>
          {t('common.add')}
        </Button>
      </form>
    {/if}
    {#if shops.length === 1 || open}
      <div class="rows">
        <List label={t('gifts.storeLinks')}>
          {#each shops as s (s.key)}
            <Row title={s.name} href={safeHref(s.url) ?? undefined} external compact>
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

  .head .fold {
    flex: 1;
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
</style>
