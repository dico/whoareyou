<!--
  «Slå sammen med et annet produkt»: the gift's product and another one are the same thing
  (two «Ullgenser» from two Christmases). Every gift and wish with this product gets the other
  one, and this one is deleted. Asks first. From a gift's ⋯ (`gift`) or from the product's
  panel (`product`, ProductPeek, which then shows the one that is left: `onmerged`).
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import type { GiftCard } from '#contracts';
  import { mergeProducts } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { giftTitle } from './gift-plan.ts';
  import type { PickedThing } from './gifts.ts';
  import ProductPicker from './ProductPicker.svelte';

  let {
    open = $bindable(false),
    gift = null,
    product = null,
    onmerged
  }: {
    open: boolean;
    /** A gift's product (from a gift's ⋯) … */
    gift?: GiftCard | null;
    /** … or the product itself (ProductPeek). */
    product?: { uuid: string; name: string } | null;
    /** After the merge, with the product that is left. */
    onmerged?: (into: string) => void;
  } = $props();

  const merge = createMutation(() => mergeProducts);
  let into = $state<PickedThing | null>(null);

  // Before the Sheet opens (pre), so the search is there for the cursor to start in.
  $effect.pre(() => {
    if (open) into = null;
  });

  const uuid = $derived(product?.uuid ?? gift?.product_uuid ?? null);
  const from = $derived(product ? product.name : gift ? giftTitle(gift) : '');
  const target = $derived(into && 'product' in into ? into.product : null);

  async function save() {
    const merged = uuid;
    if (!merged || !target) return;
    const kept = target.uuid;
    const ok = await confirmDialog({
      title: t('gifts.planner.got.mergeConfirm', { from, into: target.name }),
      text: t('gifts.planner.got.mergeText', { from, into: target.name }),
      confirmLabel: t('gifts.planner.got.mergeProduct'),
      danger: true
    });
    if (!ok) return;
    merge.mutate(
      { uuid: merged, into: kept },
      {
        onSuccess: () => {
          toast(t('gifts.planner.got.merged'));
          open = false;
          onmerged?.(kept);
        }
      }
    );
  }
</script>

<Sheet bind:open title={t('gifts.planner.got.mergeProduct')}>
  {#if uuid}
    <ProductPicker
      label={t('gifts.planner.got.mergeLabel', { name: from })}
      bind:value={into}
      exclude={uuid}
      autofocus
    />
  {/if}
  {#snippet footer()}
    <Button onclick={() => (open = false)}>{t('common.cancel')}</Button>
    <Button variant="primary" disabled={!target} loading={merge.isPending} onclick={save}>
      {t('gifts.planner.got.mergeProduct')}
    </Button>
  {/snippet}
</Sheet>
