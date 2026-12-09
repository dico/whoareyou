<!--
  Someone who lives or lived at an address, in a Sheet (the address page): a new one picked by
  name (or a new person), or the moving dates of one who is there. Both dates may be left
  empty: no «Flyttet ut» means they live there now. «Fjern fra adressen» is for a link that
  was wrong; moving out keeps them as a former resident.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { AddressStay } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { addResident, saveStay } from '#lib/api/queries/addresses.ts';
  import { directoryQuery, leaveAddress } from '#lib/api/queries/contacts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import DateInput from '#lib/ui/DateInput.svelte';
  import FieldRow from '#lib/ui/FieldRow.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { fullName, type Picked } from './people.ts';
  import PersonPicker from './PersonPicker.svelte';
  import { splitName } from './relations.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    address,
    stay,
    exclude = []
  }: {
    open: boolean;
    address: { id: number; street: string | null };
    /** Missing: someone new at the address. */
    stay?: AddressStay;
    /** Those who live there now: not offered again. */
    exclude?: readonly string[];
  } = $props();

  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open && !stay }));
  const add = createMutation(() => addResident);
  const save = createMutation(() => saveStay);
  const leave = createMutation(() => leaveAddress);

  let who = $state<Picked | null>(null);
  let movedIn = $state<string | null>(null);
  let movedOut = $state<string | null>(null);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    who = null;
    movedIn = stay?.moved_in_at ?? null;
    movedOut = stay?.moved_out_at ?? null;
    errors = {};
    failure = '';
  });

  const street = $derived(address.street ?? t('addresses.title'));
  const name = $derived(stay ? fullName(stay) : '');

  function fail(error: Error) {
    if (error instanceof ApiError && error.fields?.moved_out_at) {
      errors = { moved_out_at: t('addresses.stay.outBeforeIn') };
    } else if (error instanceof ApiError && error.status === 409) {
      failure = t('addresses.livesThere');
    } else {
      failure = t('people.edit.failed', { reason: errorText(error) });
    }
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    if (!stay && !who) errors.who = t('addresses.stay.whoMissing');
    if (movedIn && movedOut && movedOut < movedIn) {
      errors.moved_out_at = t('addresses.stay.outBeforeIn');
    }
    if (Object.keys(errors).length) return;
    const dates = { moved_in_at: movedIn || null, moved_out_at: movedOut || null };
    if (stay) {
      save.mutate(
        { linkId: stay.link_id, dates },
        { onSuccess: () => (open = false), onError: fail }
      );
      return;
    }
    if (!who) return;
    const first = 'person' in who ? who.person.first_name : splitName(who.newName).first_name;
    add.mutate(
      {
        addressId: address.id,
        ...('person' in who ? { person: who.person.uuid } : { newPerson: splitName(who.newName) }),
        dates
      },
      {
        onSuccess: () => {
          open = false;
          toast(
            t(dates.moved_out_at ? 'addresses.stay.addedBefore' : 'addresses.stay.added', {
              name: first,
              street
            }),
            { tone: 'ok' }
          );
        },
        onError: fail
      }
    );
  }

  async function drop() {
    if (!stay) return;
    const ok = await confirmDialog({
      title: t('people.edit.removeAddress', { street, name: stay.first_name }),
      text: t('addresses.stay.removeText'),
      confirmLabel: t('people.edit.remove'),
      danger: true
    });
    if (!ok) return;
    leave.mutate(
      { uuid: stay.uuid, addressId: address.id, how: 'remove' },
      { onSuccess: () => (open = false) }
    );
  }
</script>

<Sheet
  bind:open
  title={stay ? name : t('addresses.addResident')}
  description={street}
  remove={stay
    ? {
        label: t('addresses.stay.remove'),
        onclick: () => void drop(),
        loading: leave.isPending
      }
    : undefined}
>
  <form id="resident-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    {#if !stay}
      <PersonPicker
        label={t('addresses.stay.who')}
        people={directory.data?.people ?? []}
        {exclude}
        bind:value={who}
        error={errors.who}
      />
    {/if}
    <FieldRow>
      <DateInput label={t('addresses.stay.movedIn')} bind:value={movedIn} optional />
      <DateInput
        label={t('addresses.stay.movedOut')}
        bind:value={movedOut}
        min={movedIn ?? undefined}
        hint={t('addresses.stay.hint')}
        error={errors.moved_out_at}
        optional
      />
    </FieldRow>
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button
      variant="primary"
      type="submit"
      form="resident-form"
      loading={add.isPending || save.isPending}
    >
      {t('people.edit.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
