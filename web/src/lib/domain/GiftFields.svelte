<!--
  «Gaven» in a gift's panel (ProductPeek): the gift's own fields, changed in place under its
  product (the owner's note, 12 Dec: one place for the gift and the product), in a Fold that
  starts open. «Til» and «Fra» (WhoPicker, with «Hele husstanden» and each of them under
  «Fra»), the status in the plan's steps (Idé → Skal kjøpes → Bestilt → Kjøpt → Pakket → Gitt;
  only for a gift the family gives), the price («Beløp» for money or a gift card) and the notes. Opened on an occasion's page (`plan`: «Gitt» or «Fått»), the gift
  belongs to that occasion and its side is known, so «Vi gir | Vi får» and «Anledning» are
  only there without one (a person page, a product's history). Sharing is not set by hand: a
  gift is shared with the household and hidden from a household recipient until it is given;
  only a gift that was kept private says so («Bare synlig for deg»), with «Del med familien».
  Each field saves when it changes (a choice at once, a text when it is left or on Enter), and
  a quiet «Lagret» says so; a failure puts the field back and says so in a toast. A change
  made elsewhere meanwhile (realtime, the plan row) comes in, except into the field being
  typed in. «Slett gaven» at the bottom asks first.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Check from '@lucide/svelte/icons/check';
  import Lock from '@lucide/svelte/icons/lock';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { GiftCard, GiftDirection, GiftOccasion, GiftStatus } from '#contracts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { deleteGift, familyQuery, saveGift, type GiftValues } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import Fold from '#lib/ui/Fold.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import Input from '#lib/ui/Input.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import WhoPicker from './WhoPicker.svelte';
  import {
    STEPS,
    giftTitle,
    householdGivers,
    stepLabel,
    stepValues,
    type Step,
    type Who
  } from './gift-plan.ts';
  import { occasionLabel, priceOf } from './gifts.ts';
  import { fullName, type PickPerson } from './people.ts';
  import { allowed } from './permissions.ts';
  import type { GiftAt } from './product-peek.svelte.ts';

  type Company = { uuid: string; name: string; avatar: string | null };
  type Form = {
    direction: GiftDirection;
    recipients: PickPerson[];
    recipientGroups: Company[];
    givers: PickPerson[];
    giverGroups: Company[];
    event: string;
    status: GiftStatus;
    price: string;
    notes: string;
    shared: boolean;
  };
  type Key = keyof Form;
  const PEOPLE: Key[] = ['recipients', 'recipientGroups', 'givers', 'giverGroups'];

  let {
    gift,
    plan = null,
    occasions,
    eventName = null,
    onmoved,
    ondeleted
  }: {
    /** The gift as the server has it now. */
    gift: GiftCard;
    /** Opened on the plan: a step there also puts a loose gift on the occasion (stepValues). */
    plan?: GiftAt['plan'];
    occasions: readonly GiftOccasion[];
    /** The gift's occasion by name, for one that is not among `occasions`. */
    eventName?: string | null;
    /** The gift was moved to another occasion (or none: ''). */
    onmoved?: (event: string) => void;
    ondeleted: () => void;
  } = $props();

  const directory = createQuery(() => directoryQuery());
  const family = createQuery(() => familyQuery());
  const me = createQuery(() => meQuery());
  const save = createMutation(() => saveGift);
  const remove = createMutation(() => deleteGift);
  // Deleting is as the role allows (lib/domain/permissions.ts); «Egne» is decided by the server.
  const mayDelete = $derived(allowed(me.data?.permissions, 'gifts.delete'));

  /** The family as people (those linked to a person), for «Fra» and «Vi får». */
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
  const people = $derived.by((): PickPerson[] => {
    const list: PickPerson[] = [...familyPeople];
    const seen = new Set(list.map((p) => p.uuid));
    for (const p of directory.data?.people ?? []) if (!seen.has(p.uuid)) list.push(p);
    return list;
  });

  const asPerson = (p: GiftCard['givers'][number]): PickPerson[] =>
    p.type === 'contact'
      ? [{ uuid: p.uuid, first_name: p.first_name, last_name: p.last_name, avatar: p.avatar }]
      : [];
  const asGroup = (p: GiftCard['givers'][number]): Company[] =>
    p.type === 'company' ? [{ uuid: p.uuid, name: p.name, avatar: p.avatar }] : [];

  function formOf(g: GiftCard): Form {
    return {
      direction: g.order_type,
      recipients: g.recipients.flatMap(asPerson),
      recipientGroups: g.recipients.flatMap(asGroup),
      givers: g.givers.flatMap(asPerson),
      giverGroups: g.givers.flatMap(asGroup),
      event: g.event_uuid ?? '',
      status: g.status,
      price: g.price ? String(Number(g.price)) : '',
      notes: g.notes ?? '',
      // 'family' is an older word for shared.
      shared: g.visibility !== 'private'
    };
  }
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  /** A field's value from `base` or the server, as a copy of its own. */
  const copy = <T,>(v: T): T => structuredClone(v);

  const form = $state<Form>(untrack(() => formOf(gift)));
  /** The gift as last read from the server: what a failed save goes back to. */
  let base = untrack(() => formOf(gift));
  /** The text field being typed in: a change from elsewhere waits until it is left. */
  let editing: Key | null = null;
  let recipientError = $state('');

  // A change from elsewhere (realtime, the plan row) comes in field by field; what is the
  // same as before is left as it is here, so a save in flight is not undone on screen.
  $effect.pre(() => {
    const next = formOf(gift);
    untrack(() => {
      for (const key of Object.keys(next) as Key[]) {
        if (key !== editing && !same(next[key], base[key])) {
          (form as Record<Key, unknown>)[key] = copy(next[key]);
        }
      }
      base = next;
    });
  });

  // ── Saving, one field at a time ──
  let saved = $state(false);
  let savedTimer: ReturnType<typeof setTimeout> | undefined;
  function persist(values: GiftValues, keys: Key[]) {
    saved = false;
    save.mutate(
      { uuid: gift.uuid, values },
      {
        onSuccess: () => {
          saved = true;
          clearTimeout(savedTimer);
          savedTimer = setTimeout(() => (saved = false), 2500);
        },
        onError: () => {
          for (const key of keys) (form as Record<Key, unknown>)[key] = copy(base[key]);
          toast(t('gifts.giftPeek.saveFailed'), { tone: 'bad' });
        }
      }
    );
  }
  $effect(() => () => clearTimeout(savedTimer));

  const peopleValues = (): GiftValues => ({
    recipient_uuids: form.recipients.map((p) => p.uuid),
    giver_uuids: form.givers.map((p) => p.uuid),
    recipient_company_uuids: form.recipientGroups.map((g) => g.uuid),
    giver_company_uuids: form.giverGroups.map((g) => g.uuid)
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

  function setRecipients(list: Who[]) {
    form.recipients = peopleOf(list);
    form.recipientGroups = groupsOf(list);
    // Someone has to get it: the last one out is not saved until another is in.
    if (!list.length) {
      recipientError = t('gifts.errorRecipientRequired');
      return;
    }
    recipientError = '';
    persist(peopleValues(), PEOPLE);
  }
  function setGivers(list: Who[]) {
    form.givers = peopleOf(list);
    form.giverGroups = groupsOf(list);
    persist(peopleValues(), PEOPLE);
  }

  /** «Fra» for a gift you give: the household, except the ones it is for. */
  const household = $derived(
    householdGivers(
      familyPeople,
      form.recipients.map((p) => p.uuid)
    )
  );
  /** «Hele husstanden» or one of them, in one tap. */
  function giveFrom(list: PickPerson[]) {
    form.givers = [...list];
    form.giverGroups = [];
    persist(peopleValues(), PEOPLE);
  }
  const isFrom = (list: readonly PickPerson[]) =>
    !form.giverGroups.length &&
    form.givers.length === list.length &&
    list.every((p) => form.givers.some((g) => g.uuid === p.uuid));

  /** «Vi får»: the family is who gets it. The sides swap when they are the family's. */
  function setDirection(next: GiftDirection) {
    const familyIds = new Set(familyPeople.map((p) => p.uuid));
    const giversAreFamily =
      form.givers.length > 0 && form.givers.every((p) => familyIds.has(p.uuid));
    const recipientsAreFamily =
      form.recipients.length > 0 && form.recipients.every((p) => familyIds.has(p.uuid));
    if (next === 'incoming' && giversAreFamily) {
      form.givers = recipientsAreFamily ? [] : form.recipients;
      form.recipients = [...familyPeople];
    } else if (next === 'outgoing' && recipientsAreFamily) {
      form.recipients = giversAreFamily ? [] : form.givers;
      form.givers = [...familyPeople];
    }
    persist({ order_type: next, ...peopleValues() }, ['direction', ...PEOPLE]);
  }

  // ── The occasion ──
  const occasionOptions = $derived.by(() => {
    const list = [
      { value: '', label: t('gifts.sheet.noOccasion') },
      ...occasions.map((o) => ({ value: o.uuid, label: occasionLabel(o) }))
    ];
    // An occasion the list does not have (an old one): still named, not shown as «Ingen».
    if (form.event && !occasions.some((o) => o.uuid === form.event)) {
      list.push({ value: form.event, label: eventName ?? t('gifts.giftPeek.otherOccasion') });
    }
    return list;
  });
  function setEvent(event: Event) {
    const value = (event.currentTarget as HTMLSelectElement).value;
    form.event = value;
    persist({ event_uuid: value || null }, ['event']);
    onmoved?.(value);
  }

  // ── The status: the plan's steps («Avlyst» from v1 shows as «Idé», as on the plan) ──
  const stepOptions = STEPS.map((s) => ({ value: s, label: stepLabel(s) }));
  const step = $derived<Step>(form.status === 'cancelled' ? 'idea' : form.status);
  function setStep(next: Step) {
    if (next === step) return;
    // On the plan a loose gift moved a step gets the occasion and the row, so it stays there.
    const values = plan ? stepValues(gift, { uuid: plan.row }, plan.event, next) : { status: next };
    form.status = next;
    if (values.event_uuid) form.event = values.event_uuid;
    persist(values, ['status', 'event']);
  }

  // ── Price and notes: saved when the field is left (or on Enter in the price) ──
  function savePrice() {
    editing = null;
    const next = priceOf(form.price);
    if (next === priceOf(base.price)) {
      form.price = base.price;
      return;
    }
    form.price = next === null ? '' : String(next);
    persist({ price: next }, ['price']);
  }
  function saveNotes() {
    editing = null;
    const next = form.notes.trim() || null;
    if (next === (base.notes.trim() || null)) return;
    persist({ notes: next }, ['notes']);
  }
  /** A gift kept private (only the one who added it sees it): shared with the household. */
  function share() {
    form.shared = true;
    persist({ visibility: 'shared' }, ['shared']);
  }

  async function drop() {
    const title = giftTitle(gift);
    const ok = await confirmDialog({
      title: t('gifts.planner.removeGift', { title }),
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: gift.uuid, recipients: form.recipients.map((p) => p.uuid) },
      {
        onSuccess: () => {
          toast(t('gifts.planner.giftRemoved', { title }), { tone: 'ok' });
          ondeleted();
        }
      }
    );
  }
</script>

<Fold title={t('gifts.giftPeek.section')} open key="gift:gift">
  {#snippet action()}
    <span class="saved" class:on={saved} role="status">
      {#if saved}<Check />{t('gifts.giftPeek.saved')}{/if}
    </span>
  {/snippet}
  <div class="fields">
    {#if !plan}
      <Segmented
        label={t('gifts.direction')}
        bind:value={form.direction}
        onchange={setDirection}
        full
        options={[
          { value: 'outgoing', label: t('gifts.sheet.give') },
          { value: 'incoming', label: t('gifts.sheet.get') }
        ]}
      />
    {/if}

    <!-- One or several each way, as chips in the field («Ailo og Teo» gave it together). -->
    <WhoPicker
      label={t('gifts.to')}
      placeholder={t('gifts.sheet.addRecipient')}
      first={whoOf(familyPeople, [])}
      bind:value={
        () => whoOf(form.recipients, form.recipientGroups), (list: Who[]) => setRecipients(list)
      }
      error={recipientError || undefined}
    />
    <div class="from">
      <WhoPicker
        label={t('gifts.from')}
        placeholder={t('gifts.sheet.addGiver')}
        first={whoOf(familyPeople, [])}
        bind:value={() => whoOf(form.givers, form.giverGroups), (list: Who[]) => setGivers(list)}
      />
      {#if form.direction === 'outgoing' && household.length > 1}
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
    </div>

    {#if !plan}
      <Select
        label={t('gifts.giftPeek.occasion')}
        value={form.event}
        options={occasionOptions}
        onchange={setEvent}
      />
    {/if}

    <!-- Labelled like the fields around it; the steps are a group named «Status». A gift the
         family got has none: nothing is bought or wrapped (the owner, 20 Dec). -->
    {#if form.direction === 'outgoing'}
      <div class="steps">
        <span class="label" aria-hidden="true">{t('gifts.status')}</span>
        <Segmented
          label={t('gifts.status')}
          value={step}
          options={stepOptions}
          onchange={setStep}
          full
        />
      </div>
    {/if}

    <Input
      label={gift.amount ? t('gifts.amount') : t('gifts.price')}
      bind:value={form.price}
      inputmode="decimal"
      optional
      onfocus={() => (editing = 'price')}
      onblur={savePrice}
      onkeydown={(e: KeyboardEvent) => {
        if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
      }}
    >
      {#snippet end()}<span class="unit">kr</span>{/snippet}
    </Input>

    <Textarea
      label={t('gifts.notes')}
      bind:value={form.notes}
      optional
      rows={2}
      onfocus={() => (editing = 'notes')}
      onblur={saveNotes}
    />

    {#if !form.shared}
      <p class="private">
        <Lock />
        <span>{t('gifts.giftPeek.private')}</span>
        <Button size="sm" onclick={share}>{t('gifts.giftPeek.share')}</Button>
      </p>
    {/if}

    {#if mayDelete}
      <div class="danger">
        <Button
          variant="danger"
          icon={Trash2}
          loading={remove.isPending}
          onclick={() => void drop()}
        >
          {t('gifts.planner.removeGiftShort')}
        </Button>
      </div>
    {/if}
  </div>
</Fold>

<style>
  /* «Lagret»: quiet, and gone after a moment. */
  .saved {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    color: var(--text-3);
    font-size: var(--t-xs);
    opacity: 0;
    transition: opacity var(--base);
  }

  .saved.on {
    opacity: 1;
  }

  .saved :global(.lucide) {
    width: 14px;
    height: 14px;
    color: var(--ok);
  }

  .fields {
    display: grid;
    gap: var(--s4);
  }

  /* A gift kept private: one quiet line, and the way to share it. */
  .private {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .private :global(.lucide) {
    width: 15px;
    height: 15px;
    color: var(--text-3);
  }

  .from {
    display: grid;
    gap: var(--s2);
  }

  /* As a field's label (Field) */
  .steps {
    display: grid;
    gap: calc(var(--s1) * 1.5);
  }

  .label {
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .unit {
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .danger {
    padding-top: var(--s2);
  }
</style>
