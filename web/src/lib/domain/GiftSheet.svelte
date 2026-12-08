<!--
  Add or change a gift, in a Sheet: what it is (ProductPicker), who it is for and from, the
  occasion (none makes it a loose idea), status, price and a note. A gift you give is from
  the family unless you say otherwise, and a new gift is shared with the family (hidden from
  its recipient until it is given). Changing one shows «Bytt produkt» (the caller opens
  SwapProductSheet: only one sheet is open at a time) and «Slett».
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
  import Trash from '@lucide/svelte/icons/trash-2';
  import Users from '@lucide/svelte/icons/users';
  import type { GiftCard, GiftDirection, GiftOccasion, GiftStatus } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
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
  import PersonPicker from './PersonPicker.svelte';
  import ProductPicker from './ProductPicker.svelte';
  import {
    occasionLabel,
    priceOf,
    STATUSES,
    statusLabel,
    thingTitle,
    type PickedThing
  } from './gifts.ts';
  import { fullName, type PickPerson, type Picked } from './people.ts';
  import { allowed, deniedText } from './permissions.ts';

  type Company = { uuid: string; name: string; avatar: string | null };

  let {
    open = $bindable(false),
    gift,
    recipient,
    occasion = null,
    occasions,
    onswap
  }: {
    open: boolean;
    /** Missing: a new gift. */
    gift?: GiftCard | null;
    /** A new gift for this person. */
    recipient?: PickPerson | null;
    /** A new gift's occasion (null: a loose idea). */
    occasion?: string | null;
    occasions: readonly GiftOccasion[];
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
  let addRecipient = $state<Picked | null>(null);
  let addGiver = $state<Picked | null>(null);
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
  }

  // A gift you give is from the family, until you change who it is from.
  $effect(() => {
    if (!open || giversTouched || direction !== 'outgoing' || givers.length) return;
    if (familyPeople.length) givers = [...familyPeople];
  });

  // Picking a product with a price fills in the price when none is set.
  $effect(() => {
    const product = thing && 'product' in thing ? thing.product : null;
    if (!product || product.uuid === pricedFrom) return;
    pricedFrom = product.uuid;
    if (product.default_price && !untrack(() => price)) {
      price = String(Number(product.default_price));
    }
  });

  function add(list: PickPerson[], picked: Picked | null): PickPerson[] {
    if (!picked || !('person' in picked)) return list;
    const person = picked.person;
    return list.some((p) => p.uuid === person.uuid) ? list : [...list, person];
  }

  $effect(() => {
    if (!addRecipient) return;
    recipients = add(recipients, addRecipient);
    addRecipient = null;
  });

  $effect(() => {
    if (!addGiver) return;
    givers = add(givers, addGiver);
    giversTouched = true;
    addGiver = null;
  });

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
        uuid: gift?.uuid,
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
          giver_company_uuids: giverGroups.map((g) => g.uuid)
        }
      },
      {
        onSuccess: () => (open = false),
        onError: (error) => {
          if (error instanceof ApiError && error.fields) errors = { ...error.fields };
          else failure = t('ui.failed', { message: error.message });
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

<Sheet bind:open title={gift ? t('gifts.editGift') : t('gifts.newGift')}>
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
    <ProductPicker label={t('gifts.gift')} bind:value={thing} error={errors.title} />
    {#if gift && onswap && thing && 'product' in thing}
      <div class="swap">
        <Button size="sm" variant="ghost" icon={ArrowLeftRight} onclick={() => onswap(gift)}>
          {t('gifts.swapProduct')}
        </Button>
      </div>
    {/if}

    <fieldset class="people">
      <legend>{t('gifts.to')}</legend>
      {#if recipients.length || recipientGroups.length}
        <div class="chips">
          {#each recipients as p (p.uuid)}
            <Chip
              label={fullName(p)}
              avatar={{ name: fullName(p), src: mediaUrl(p.avatar) }}
              onremove={() => (recipients = recipients.filter((r) => r.uuid !== p.uuid))}
            />
          {/each}
          {#each recipientGroups as g (g.uuid)}
            <Chip
              label={g.name}
              icon={Users}
              onremove={() => (recipientGroups = recipientGroups.filter((r) => r.uuid !== g.uuid))}
            />
          {/each}
        </div>
      {/if}
      <PersonPicker
        label={t('gifts.sheet.addRecipient')}
        {people}
        exclude={recipients.map((p) => p.uuid)}
        allowNew={false}
        bind:value={addRecipient}
        error={errors.recipient_uuids}
      />
    </fieldset>

    <fieldset class="people">
      <legend>{t('gifts.from')}</legend>
      {#if givers.length || giverGroups.length}
        <div class="chips">
          {#each givers as p (p.uuid)}
            <Chip
              label={fullName(p)}
              avatar={{ name: fullName(p), src: mediaUrl(p.avatar) }}
              onremove={() => {
                givers = givers.filter((r) => r.uuid !== p.uuid);
                giversTouched = true;
              }}
            />
          {/each}
          {#each giverGroups as g (g.uuid)}
            <Chip
              label={g.name}
              icon={Users}
              onremove={() => (giverGroups = giverGroups.filter((r) => r.uuid !== g.uuid))}
            />
          {/each}
        </div>
      {/if}
      <PersonPicker
        label={t('gifts.sheet.addGiver')}
        {people}
        exclude={givers.map((p) => p.uuid)}
        allowNew={false}
        bind:value={addGiver}
      />
    </fieldset>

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
    {#if gift}
      <div class="danger">
        <Button
          variant="ghost"
          icon={Trash}
          onclick={drop}
          loading={remove.isPending}
          disabled={!mayDelete}
          title={mayDelete ? undefined : deniedText()}
        >
          {t('gifts.deleteGift')}
        </Button>
      </div>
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

  .swap {
    margin-top: calc(-1 * var(--s2));
  }

  .people {
    display: grid;
    gap: var(--s2);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: var(--s2);
    padding: 0;
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .danger {
    display: flex;
  }
</style>
