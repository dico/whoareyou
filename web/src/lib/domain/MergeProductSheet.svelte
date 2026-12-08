<!--
  «Slå sammen med et annet produkt»: the gift's product and another one are the same thing
  (two «Ullgenser» from two Christmases). Every gift and wish with this product gets the other
  one, and this one is deleted. Asks first.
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
    gift
  }: {
    open: boolean;
    gift: GiftCard | null;
  } = $props();

  const merge = createMutation(() => mergeProducts);
  let into = $state<PickedThing | null>(null);

  $effect(() => {
    if (open) into = null;
  });

  const from = $derived(gift ? giftTitle(gift) : '');
  const target = $derived(into && 'product' in into ? into.product : null);

  async function save() {
    if (!gift?.product_uuid || !target) return;
    const ok = await confirmDialog({
      title: t('gifts.planner.got.mergeConfirm', { from, into: target.name }),
      text: t('gifts.planner.got.mergeText', { from, into: target.name }),
      confirmLabel: t('gifts.planner.got.mergeProduct'),
      danger: true
    });
    if (!ok) return;
    merge.mutate(
      { uuid: gift.product_uuid, into: target.uuid },
      {
        onSuccess: () => {
          toast(t('gifts.planner.got.merged'));
          open = false;
        }
      }
    );
  }
</script>

<Sheet bind:open title={t('gifts.planner.got.mergeProduct')}>
  {#if gift}
    <ProductPicker
      label={t('gifts.planner.got.mergeLabel', { name: from })}
      bind:value={into}
      exclude={gift.product_uuid ?? undefined}
    />
  {/if}
  {#snippet footer()}
    <Button onclick={() => (open = false)}>{t('common.cancel')}</Button>
    <Button variant="primary" disabled={!target} loading={merge.isPending} onclick={save}>
      {t('gifts.planner.got.mergeProduct')}
    </Button>
  {/snippet}
</Sheet>
