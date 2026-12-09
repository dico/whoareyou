<!--
  Add or change a wish on someone's wishlist, in a Sheet: what it is (ProductPicker, so a
  shop link becomes a product with picture and price), why, whether it is on the shared links
  («Med på delte lenker», off: only for the household) and whether it has come true.
  A person without a wishlist gets one with the first wish.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import type { WishlistItem } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { createWishlist, deleteWish, saveWish } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import ProductPicker from './ProductPicker.svelte';
  import { thingTitle, type PickedThing } from './gifts.ts';
  import { errorText, fieldErrors } from './error-text.ts';

  let {
    open = $bindable(false),
    person,
    list,
    wish
  }: {
    open: boolean;
    person: { uuid: string; first_name: string };
    /** Their wishlist; null when they have none yet. */
    list: string | null;
    /** Missing: a new wish. */
    wish?: WishlistItem | null;
  } = $props();

  const makeList = createMutation(() => createWishlist);
  const save = createMutation(() => saveWish);
  const remove = createMutation(() => deleteWish);

  let thing = $state<PickedThing | null>(null);
  let notes = $state('');
  let fulfilled = $state(false);
  let onLinks = $state(true);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect.pre(() => {
    if (open) untrack(reset);
  });

  function reset() {
    thing = wish
      ? wish.product_uuid
        ? {
            product: {
              uuid: wish.product_uuid,
              name: wish.title,
              image_url: wish.product_image_url,
              default_price: wish.default_price
            }
          }
        : { title: wish.title }
      : null;
    notes = wish?.notes ?? '';
    fulfilled = Boolean(wish?.is_fulfilled);
    onLinks = wish ? Boolean(wish.on_shared_links) : true;
    errors = {};
    failure = '';
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    const title = thingTitle(thing);
    if (!title) {
      errors.title = t('gifts.sheet.needWish');
      return;
    }
    try {
      const uuid =
        list ??
        (await makeList.mutateAsync({
          contact_uuid: person.uuid,
          name: t('gifts.wishlistDefault')
        }));
      await save.mutateAsync({
        list: uuid,
        id: wish?.id,
        values: {
          title,
          product_uuid: thing && 'product' in thing ? thing.product.uuid : null,
          notes: notes.trim() || null,
          on_shared_links: onLinks,
          // A mark someone else made (bought for you) is not yours to change.
          ...(wish && !wish.bought_by_other ? { is_fulfilled: fulfilled } : {})
        }
      });
      open = false;
    } catch (error) {
      if (error instanceof ApiError && error.fields) errors = fieldErrors(error);
      else failure = t('ui.failed', { reason: errorText(error) });
    }
  }

  async function drop() {
    if (!wish || !list) return;
    const ok = await confirmDialog({
      title: t('gifts.sheet.deleteWish'),
      text: t('gifts.sheet.deleteWishText', { title: wish.title }),
      confirmLabel: t('gifts.sheet.delete'),
      danger: true
    });
    if (ok) remove.mutate({ list, id: wish.id }, { onSuccess: () => (open = false) });
  }
</script>

<Sheet
  bind:open
  title={wish ? t('gifts.editWish') : t('gifts.addWish')}
  description={t('gifts.wishlistFor', { name: person.first_name })}
  remove={wish
    ? { label: t('gifts.sheet.deleteWish'), onclick: () => void drop(), loading: remove.isPending }
    : undefined}
>
  <form id="wish-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <ProductPicker
      label={t('gifts.sheet.wish')}
      bind:value={thing}
      error={errors.title}
      autofocus={!wish}
    />
    <Textarea
      label={t('gifts.wishNotes')}
      bind:value={notes}
      placeholder={t('gifts.wishNotesPlaceholder')}
      optional
      rows={2}
    />
    <Toggle
      label={t('gifts.wish.onLinks')}
      hint={t('gifts.wish.onLinksHint')}
      bind:checked={onLinks}
    />
    {#if wish?.bought_by_other}
      <p class="bought">{t('gifts.wish.boughtByOtherHint')}</p>
    {:else if wish}
      <Toggle label={t('gifts.sheet.fulfilled')} bind:checked={fulfilled} />
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button
      variant="primary"
      type="submit"
      form="wish-form"
      loading={save.isPending || makeList.isPending}
    >
      {t('gifts.sheet.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .bought {
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
