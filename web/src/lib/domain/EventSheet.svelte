<!--
  Add or change an occasion (jul, a birthday, a wedding), in a Sheet. Christmas starts as
  «Jul <year>» on Christmas Eve and is for everyone, so it has no honorees; a birthday or a
  wedding is about someone (they must be picked: «Fått» shows their card), and gifts there are
  mostly received. «Retning» decides the plan's tabs (GiftPlanner). The budget is what the
  family means to spend on gifts there; the plan shows what is spent of it.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { GiftEventDirections, GiftEventType, GiftOccasion } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { deleteEvent, saveEvent } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import DateInput from '#lib/ui/DateInput.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import PersonPicker from './PersonPicker.svelte';
  import { nextChristmas, priceOf } from './gifts.ts';
  import { fullName, type PickPerson, type Picked } from './people.ts';
  import { allowed } from './permissions.ts';
  import { errorText, fieldErrors } from './error-text.ts';

  let {
    open = $bindable(false),
    event,
    type: startType = 'christmas',
    onsaved,
    ondeleted
  }: {
    open: boolean;
    /** Missing: a new occasion. */
    event?: GiftOccasion | null;
    /** A new occasion's kind. */
    type?: GiftEventType;
    onsaved?: (uuid: string) => void;
    ondeleted?: () => void;
  } = $props();

  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open }));
  const save = createMutation(() => saveEvent);
  const remove = createMutation(() => deleteEvent);
  // Deleting is as the role allows (lib/domain/permissions.ts); «Egne» is decided by the server.
  const me = createQuery(() => meQuery());
  const mayDelete = $derived(allowed(me.data?.permissions, 'gifts.delete'));

  let name = $state('');
  let type = $state<GiftEventType>('christmas');
  let date = $state('');
  let directions = $state<GiftEventDirections>('both');
  let budget = $state('');
  let honorees = $state<PickPerson[]>([]);
  let addHonoree = $state<Picked | null>(null);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');
  // The name was typed: changing the kind leaves it alone.
  let named = false;

  $effect.pre(() => {
    if (open) untrack(reset);
  });

  function reset() {
    type = event?.event_type ?? startType;
    honorees = event ? event.honorees.map((h) => ({ ...h })) : [];
    directions = event?.directions ?? defaultDirections(type);
    name = event?.name ?? '';
    date = event?.date ?? '';
    budget = event?.budget ? String(Number(event.budget)) : '';
    named = Boolean(event);
    if (!event) suggest();
    errors = {};
    failure = '';
  }

  function defaultDirections(kind: GiftEventType): GiftEventDirections {
    return kind === 'birthday' || kind === 'wedding' ? 'incoming' : 'both';
  }

  /** Christmas gets its name and date; a birthday the honoree's name. */
  function suggest() {
    if (named) return;
    if (type === 'christmas') {
      const next = nextChristmas();
      name = next.name;
      date = next.date;
    } else if (type === 'birthday' && honorees[0]) {
      name = t('gifts.sheet.birthdayOf', { name: honorees[0].first_name });
    } else {
      name = '';
    }
  }

  function changeType(next: GiftEventType) {
    type = next;
    directions = defaultDirections(type);
    if (type === 'christmas') honorees = [];
    suggest();
  }

  $effect(() => {
    if (!addHonoree) return;
    const picked = addHonoree;
    addHonoree = null;
    if (!('person' in picked)) return;
    const person = picked.person;
    if (!honorees.some((h) => h.uuid === person.uuid)) honorees = [...honorees, person];
    untrack(suggest);
  });

  const typeOptions = $derived(
    (['christmas', 'birthday', 'wedding', 'other'] as const).map((value) => ({
      value,
      label: t(`gifts.types.${value}`)
    }))
  );
  const directionOptions = $derived([
    { value: 'both' as const, label: t('gifts.directionsBoth') },
    { value: 'incoming' as const, label: t('gifts.directionsIncoming') },
    { value: 'outgoing' as const, label: t('gifts.directionsOutgoing') }
  ]);

  function submit(submitEvent: SubmitEvent) {
    submitEvent.preventDefault();
    errors = {};
    failure = '';
    if (!name.trim()) {
      errors.name = t('gifts.sheet.needName');
      return;
    }
    // A birthday or a wedding is someone's: «Fått» shows their card.
    if ((type === 'birthday' || type === 'wedding') && !honorees.length) {
      errors.honorees = t('gifts.sheet.needHonoree');
      return;
    }
    // 0 or nothing means no budget; anything else must be an amount.
    const amount = priceOf(budget);
    const zero = Number(budget.replace(/\s/g, '').replace(',', '.')) === 0;
    if (budget.trim() && amount === null && !zero) {
      errors.budget = t('gifts.sheet.budgetInvalid');
      return;
    }
    save.mutate(
      {
        uuid: event?.uuid,
        values: {
          name: name.trim(),
          event_type: type,
          event_date: date || null,
          directions,
          budget: amount,
          honoree_contact_uuids: type === 'christmas' ? [] : honorees.map((h) => h.uuid)
        }
      },
      {
        onSuccess: (uuid) => {
          open = false;
          onsaved?.(uuid);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fields) errors = fieldErrors(error);
          else failure = t('ui.failed', { reason: errorText(error) });
        }
      }
    );
  }

  async function drop() {
    if (!event) return;
    const ok = await confirmDialog({
      title: t('gifts.deleteEvent'),
      text: t('gifts.deleteEventConfirm'),
      confirmLabel: t('gifts.sheet.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: event.uuid },
      {
        onSuccess: () => {
          open = false;
          ondeleted?.();
        }
      }
    );
  }
</script>

<Sheet
  bind:open
  title={event ? t('gifts.editEvent') : t('gifts.newEvent')}
  remove={event && mayDelete
    ? { label: t('gifts.deleteEvent'), onclick: () => void drop(), loading: remove.isPending }
    : undefined}
>
  <form id="event-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Select
      label={t('gifts.eventType')}
      bind:value={type}
      options={typeOptions}
      onchange={(e: Event) =>
        changeType((e.currentTarget as HTMLSelectElement).value as GiftEventType)}
    />
    {#if type !== 'christmas'}
      <fieldset class="people">
        <legend>{t('gifts.sheet.honorees')}</legend>
        {#if honorees.length}
          <div class="chips">
            {#each honorees as h (h.uuid)}
              <Chip
                label={fullName(h)}
                avatar={{ name: fullName(h), src: mediaUrl(h.avatar) }}
                onremove={() => (honorees = honorees.filter((x) => x.uuid !== h.uuid))}
              />
            {/each}
          </div>
        {/if}
        <PersonPicker
          label={t('gifts.sheet.addHonoree')}
          people={directory.data?.people ?? []}
          exclude={honorees.map((h) => h.uuid)}
          error={honorees.length ? undefined : errors.honorees}
          allowNew={false}
          bind:value={addHonoree}
        />
      </fieldset>
    {/if}
    <Input
      label={t('gifts.eventName')}
      bind:value={name}
      oninput={() => (named = true)}
      error={errors.name}
      required
    />
    <DateInput label={t('gifts.eventDate')} bind:value={date} error={errors.event_date} optional />
    <Select label={t('gifts.directions')} bind:value={directions} options={directionOptions} />
    <Input
      label={t('gifts.sheet.budget')}
      hint={t('gifts.sheet.budgetHint')}
      bind:value={budget}
      inputmode="decimal"
      optional
      error={errors.budget}
    />
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="event-form" loading={save.isPending}>
      {t('gifts.sheet.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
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
</style>
