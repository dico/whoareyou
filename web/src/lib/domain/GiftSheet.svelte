<!--
  Add or change a gift, in a Sheet: what it is (ProductPicker), who it is for and from, the
  occasion (none makes it a loose idea), status, price and a note. A gift you give is from
  the whole household (but not the one it is for) unless you say otherwise; under «Fra»,
  «Hele husstanden» and each of them set it in one tap. A new gift is shared with the family
  (hidden from its recipient until it is given). `product` starts a new gift as that product
  (/gifts/add, from the browser extension). Changing one shows «Bytt produkt» (the caller opens
  SwapProductSheet: only one sheet is open at a time), «Dupliser» and «Slett». «Dupliser» (or `copy` from a gift's ⋯) makes the form a new gift with the same
  product, givers, occasion and price, and «Til» empty with the cursor in it: a copy is the
  same thing for someone else. A gift you give starts as an idea again, and the note stays
  with the original (v1's «Dupliser»).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
  import Copy from '@lucide/svelte/icons/copy';
  import type { GiftCard, GiftDirection, GiftOccasion, GiftStatus } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { deleteGift, familyQuery, saveGift } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import FieldRow from '#lib/ui/FieldRow.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import ProductPicker from './ProductPicker.svelte';
  import WhoPicker from './WhoPicker.svelte';
  import { householdGivers, type Who } from './gift-plan.ts';
  import {
    occasionLabel,
    priceOf,
    STATUSES,
    statusLabel,
    thingTitle,
    type PickedThing,
    type ProductRef
  } from './gifts.ts';
  import { fullName, type PickPerson } from './people.ts';
  import { allowed } from './permissions.ts';
  import { errorText, fieldErrors } from './error-text.ts';

  type Company = { uuid: string; name: string; avatar: string | null };

  let {
    open = $bindable(false),
    gift,
    recipient,
    product = null,
    occasion = null,
    occasions,
    copy = false,
    onswap
  }: {
    open: boolean;
    /** Missing: a new gift. */
    gift?: GiftCard | null;
    /** A new gift for this person. */
    recipient?: PickPerson | null;
    /** A new gift of this product (a GiftProduct will do): picked, its price filled in. */
    product?: ProductRef | null;
    /** A new gift's occasion (null: a loose idea). */
    occasion?: string | null;
    occasions: readonly GiftOccasion[];
    /** Open `gift` as a copy: saving makes a new gift. */
    copy?: boolean;
    onswap?: (gift: GiftCard) => void;
  } = $props();

  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open }));
  const family = createQuery(() => ({ ...familyQuery(), enabled: open }));
  const save = createMutation(() => saveGift);
  const remove = createMutation(() => deleteGift);
  // Deleting is as the role allows (lib/domain/permissions.ts); «Egne» is decided by the server.
  const me = createQuery(() => meQuery());
  const mayDelete = $derived(allowed(me.data?.permissions, 'gifts.delete'));

  /** The family as people (those linked to a person), for «fra dere». */
  const familyPeople = $derived(
    (family.data?.members ?? []).flatMap((m): PickPerson[] =>
      m.linked_contact_uuid
        ? [
            {
              uuid: m.linked_contact_uuid,
              first_name: m.first_name,
              last_name: m.last_name,
              avatar: m.avatar
            }
          ]
        : []
    )
  );
  /** Everyone to pick from: the people you see, and the family (you are not in the list). */
  const people = $derived.by((): PickPerson[] => {
    const list: PickPerson[] = [...familyPeople];
    const seen = new Set(list.map((p) => p.uuid));
    for (const p of directory.data?.people ?? []) {
      if (!seen.has(p.uuid)) list.push(p);
    }
    return list;
  });

  let direction = $state<GiftDirection>('outgoing');
  let thing = $state<PickedThing | null>(null);
  let recipients = $state<PickPerson[]>([]);
  let givers = $state<PickPerson[]>([]);
  let recipientGroups = $state<Company[]>([]);
  let giverGroups = $state<Company[]>([]);
  let event = $state('');
  let status = $state<GiftStatus>('idea');
  let price = $state('');
  let notes = $state('');
  let shared = $state(false);
  /** The form is a copy of `gift`: saving makes a new one. */
  let copying = $state(false);
  /** «Til»'s field, for the cursor in a copy. */
  let toInput = $state<HTMLInputElement>();
  let errors = $state<Record<string, string>>({});
  let failure = $state('');
  // Givers were set by hand (or come with the gift): the family default stays out of it.
  let giversTouched = false;
  // The product whose price was last filled in.
  let pricedFrom = '';

  const asPerson = (p: GiftCard['givers'][number]): PickPerson[] =>
    p.type === 'contact'
      ? [{ uuid: p.uuid, first_name: p.first_name, last_name: p.last_name, avatar: p.avatar }]
      : [];
  const asGroup = (p: GiftCard['givers'][number]): Company[] =>
    p.type === 'company' ? [{ uuid: p.uuid, name: p.name, avatar: p.avatar }] : [];

  // Fill the form each time it opens (not when the gift refreshes while it is open).
  $effect.pre(() => {
    if (open) untrack(reset);
  });

  function reset() {
    direction = gift?.order_type ?? 'outgoing';
    thing = gift
      ? gift.product_uuid
        ? {
            product: {
              uuid: gift.product_uuid,
              name: gift.title,
              image_url: gift.image,
              default_price: null
            }
          }
        : { title: gift.title }
      : product
        ? {
            product: {
              uuid: product.uuid,
              name: product.name,
              image_url: product.image_url,
              default_price: product.default_price
            }
          }
        : null;
    recipients = gift ? gift.recipients.flatMap(asPerson) : recipient ? [recipient] : [];
    givers = gift ? gift.givers.flatMap(asPerson) : [];
    recipientGroups = gift ? gift.recipients.flatMap(asGroup) : [];
    giverGroups = gift ? gift.givers.flatMap(asGroup) : [];
    event = (gift ? gift.event_uuid : occasion) ?? '';
    status = gift?.status ?? 'idea';
    price = gift?.price ? String(Number(gift.price)) : '';
    notes = gift?.notes ?? '';
    // New gifts are shared with the family; the recipient still does not see one until it is
    // given (domain/gifts/access.ts). 'family' is an older word for shared.
    shared = gift ? gift.visibility !== 'private' : true;
    giversTouched = Boolean(gift);
    pricedFrom = gift?.product_uuid ?? '';
    errors = {};
    failure = '';
    copying = false;
    if (gift && copy) duplicate();
  }

  /**
   * The same gift as a new one, for someone else: «Til» starts empty with the cursor in it (the
   * owner's note, 9 Dec). A gift you give is an idea again, and the note stays.
   */
  function duplicate() {
    copying = true;
    recipients = [];
    recipientGroups = [];
    if (direction === 'outgoing') status = 'idea';
    notes = '';
    errors = {};
    failure = '';
    // After the sheet has put focus on itself.
    requestAnimationFrame(() => toInput?.focus());
  }

  /** «Fra» for a gift you give: the household, except the ones it is for. */
  const household = $derived(
    householdGivers(
      familyPeople,
      recipients.map((p) => p.uuid)
    )
  );

  // A gift you give is from the whole household, until you change who it is from.
  $effect(() => {
    if (!open || giversTouched || direction !== 'outgoing' || givers.length) return;
    if (household.length) givers = [...household];
  });

  /** «Hele husstanden» or one of them, in one tap (the owner's note, 9 Dec). */
  function giveFrom(list: PickPerson[]) {
    givers = [...list];
    giverGroups = [];
    giversTouched = true;
  }
  const isFrom = (list: readonly PickPerson[]) =>
    !giverGroups.length &&
    givers.length === list.length &&
    list.every((p) => givers.some((g) => g.uuid === p.uuid));

  // Picking a product with a price fills in the price when none is set.
  $effect(() => {
    const picked = thing && 'product' in thing ? thing.product : null;
    if (!picked || picked.uuid === pricedFrom) return;
    pricedFrom = picked.uuid;
    if (picked.default_price && !untrack(() => price)) {
      price = String(Number(picked.default_price));
    }
  });

  // The pickers (WhoPicker) speak Who; the form keeps people and groups apart.
  function whoOf(list: readonly PickPerson[], groups: readonly Company[]): Who[] {
    return [
      ...list.map((p): Who => ({
        type: 'contact',
        uuid: p.uuid,
        name: fullName(p),
        avatar: p.avatar
      })),
      ...groups.map((g): Who => ({ type: 'company', uuid: g.uuid, name: g.name, avatar: g.avatar }))
    ];
  }
  const peopleOf = (list: readonly Who[]): PickPerson[] =>
    list
      .filter((w) => w.type === 'contact')
      .map(
        (w) =>
          people.find((p) => p.uuid === w.uuid) ?? {
            uuid: w.uuid,
            first_name: w.name,
            last_name: null,
            avatar: w.avatar
          }
      );
  const groupsOf = (list: readonly Who[]): Company[] =>
    list
      .filter((w) => w.type === 'company')
      .map((w) => ({ uuid: w.uuid, name: w.name, avatar: w.avatar }));

  function swapDirection(next: GiftDirection) {
    // «Vi får»: the family is who gets it. Swap the sides when they are the family's.
    const familyIds = new Set(familyPeople.map((p) => p.uuid));
    const giversAreFamily = givers.length > 0 && givers.every((p) => familyIds.has(p.uuid));
    const recipientsAreFamily =
      recipients.length > 0 && recipients.every((p) => familyIds.has(p.uuid));
    if (next === 'incoming' && giversAreFamily) {
      givers = recipientsAreFamily ? [] : recipients;
      recipients = [...familyPeople];
      giversTouched = true;
    } else if (next === 'outgoing' && recipientsAreFamily) {
      recipients = giversAreFamily ? [] : givers;
      givers = [...familyPeople];
      giversTouched = true;
    }
  }

  const occasionOptions = $derived([
    { value: '', label: t('gifts.sheet.noOccasion') },
    ...occasions.map((o) => ({ value: o.uuid, label: occasionLabel(o) }))
  ]);
  const statusOptions = $derived(STATUSES.map((s) => ({ value: s, label: statusLabel(s) })));

  function submit(submitEvent: SubmitEvent) {
    submitEvent.preventDefault();
    errors = {};
    failure = '';
    const title = thingTitle(thing);
    if (!title) errors.title = t('gifts.sheet.needTitle');
    if (!recipients.length && !recipientGroups.length) {
      errors.recipient_uuids = t('gifts.errorRecipientRequired');
    }
    if (Object.keys(errors).length) return;
    save.mutate(
      {
        uuid: copying ? undefined : gift?.uuid,
        values: {
          title,
          product_uuid: thing && 'product' in thing ? thing.product.uuid : null,
          order_type: direction,
          event_uuid: event || null,
          status,
          price: priceOf(price),
          notes: notes.trim() || null,
          visibility: shared ? 'shared' : 'private',
          recipient_uuids: recipients.map((p) => p.uuid),
          giver_uuids: givers.map((p) => p.uuid),
          recipient_company_uuids: recipientGroups.map((g) => g.uuid),
          giver_company_uuids: giverGroups.map((g) => g.uuid),
          // A copy keeps a giver typed in «Fått» («Naboen»), as long as no one is picked instead.
          ...(copying && gift?.giver_name && !givers.length && !giverGroups.length
            ? { giver_name: gift.giver_name }
            : {})
        }
      },
      {
        onSuccess: () => (open = false),
        onError: (error) => {
          if (error instanceof ApiError && error.fields) errors = fieldErrors(error);
          else failure = t('ui.failed', { reason: errorText(error) });
        }
      }
    );
  }

  async function drop() {
    if (!gift) return;
    const ok = await confirmDialog({
      title: t('gifts.deleteGift'),
      text: t('gifts.deleteGiftConfirm'),
      confirmLabel: t('gifts.sheet.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: gift.uuid, recipients: recipients.map((p) => p.uuid) },
      { onSuccess: () => (open = false) }
    );
  }
</script>

<Sheet
  bind:open
  title={copying ? t('gifts.sheet.copyTitle') : gift ? t('gifts.editGift') : t('gifts.newGift')}
  description={copying ? t('gifts.sheet.copyHint') : undefined}
  remove={gift && !copying && mayDelete
    ? { label: t('gifts.deleteGift'), onclick: () => void drop(), loading: remove.isPending }
    : undefined}
>
  <form id="gift-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Segmented
      label={t('gifts.direction')}
      bind:value={direction}
      onchange={swapDirection}
      options={[
        { value: 'outgoing', label: t('gifts.sheet.give') },
        { value: 'incoming', label: t('gifts.sheet.get') }
      ]}
    />
    <!-- A new one starts in «Gave», or in «Til» when the product came with it. -->
    <ProductPicker
      label={t('gifts.gift')}
      bind:value={thing}
      error={errors.title}
      autofocus={!gift && !product}
    />
    {#if gift && !copying}
      <div class="swap">
        {#if onswap && thing && 'product' in thing}
          <Button size="sm" variant="ghost" icon={ArrowLeftRight} onclick={() => onswap(gift)}>
            {t('gifts.swapProduct')}
          </Button>
        {/if}
        <Button size="sm" variant="ghost" icon={Copy} onclick={duplicate}>
          {t('gifts.sheet.copy')}
        </Button>
      </div>
    {/if}

    <!-- One or several each way, as chips in the field («Ailo og Teo» gave it together). -->
    <WhoPicker
      label={t('gifts.to')}
      placeholder={t('gifts.sheet.addRecipient')}
      bind:input={toInput}
      autofocus={!gift && Boolean(product) && !recipient}
      first={whoOf(familyPeople, [])}
      bind:value={
        () => whoOf(recipients, recipientGroups),
        (list: Who[]) => {
          recipients = peopleOf(list);
          recipientGroups = groupsOf(list);
        }
      }
      error={errors.recipient_uuids}
    />
    <WhoPicker
      label={t('gifts.from')}
      placeholder={t('gifts.sheet.addGiver')}
      first={whoOf(familyPeople, [])}
      bind:value={
        () => whoOf(givers, giverGroups),
        (list: Who[]) => {
          givers = peopleOf(list);
          giverGroups = groupsOf(list);
          giversTouched = true;
        }
      }
    />
    {#if direction === 'outgoing' && household.length > 1}
      <div class="quick" role="group" aria-label={t('gifts.sheet.fromQuick')}>
        <Chip
          label={t('gifts.sheet.wholeHousehold')}
          active={isFrom(household)}
          aria-pressed={isFrom(household)}
          onclick={() => giveFrom(household)}
        />
        {#each household as p (p.uuid)}
          <Chip
            label={p.first_name}
            active={isFrom([p])}
            aria-pressed={isFrom([p])}
            onclick={() => giveFrom([p])}
          />
        {/each}
      </div>
    {/if}

    <Select label={t('gifts.sheet.occasion')} bind:value={event} options={occasionOptions} />
    <FieldRow>
      <Select label={t('gifts.status')} bind:value={status} options={statusOptions} />
      <Input
        label={t('gifts.price')}
        bind:value={price}
        inputmode="decimal"
        optional
        error={errors.price}
      />
    </FieldRow>
    <Textarea label={t('gifts.notes')} bind:value={notes} optional rows={2} />
    {#if status !== 'given'}
      <Toggle
        label={t('gifts.sheet.shared')}
        hint={direction === 'outgoing'
          ? t('gifts.sheet.sharedHint')
          : t('gifts.sheet.sharedHintIncoming')}
        bind:checked={shared}
      />
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="gift-form" loading={save.isPending}>
      {t('gifts.sheet.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .swap,
  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-top: calc(-1 * var(--s2));
  }
</style>
