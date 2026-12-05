<!--
  Add or change where a person lives, in a Sheet. An address is shared by everyone who lives
  there, so a change applies to all of them; moving out keeps it as a former address.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import LogOut from '@lucide/svelte/icons/log-out';
  import Trash from '@lucide/svelte/icons/trash-2';
  import type { ContactAddress } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { leaveAddress, saveAddress } from '#lib/api/queries/contacts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  let {
    open = $bindable(false),
    person,
    address,
    shared = false
  }: {
    open: boolean;
    person: { uuid: string; first_name: string };
    /** Missing: a new address. */
    address?: ContactAddress;
    /** Others live there too: say that a change applies to them. */
    shared?: boolean;
  } = $props();

  const save = createMutation(() => saveAddress);
  const leave = createMutation(() => leaveAddress);

  let street = $state('');
  let postalCode = $state('');
  let city = $state('');
  let country = $state('');
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    street = address?.street ?? '';
    postalCode = address?.postal_code ?? '';
    city = address?.city ?? '';
    country = address?.country ?? '';
    errors = {};
    failure = '';
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    save.mutate(
      {
        uuid: person.uuid,
        addressId: address?.address_id ?? undefined,
        values: {
          street,
          postal_code: postalCode || null,
          city: city || null,
          country: country || null
        }
      },
      {
        onSuccess: () => (open = false),
        onError: (error) => {
          if (error instanceof ApiError && error.fields) errors = { ...error.fields };
          else failure = t('people.edit.failed', { message: error.message });
        }
      }
    );
  }

  function movedOut() {
    if (!address?.address_id) return;
    leave.mutate(
      { uuid: person.uuid, addressId: address.address_id, how: 'moved' },
      {
        onSuccess: () => {
          open = false;
          toast(t('people.edit.movedOutDone', { street: address.street ?? '' }), { tone: 'ok' });
        }
      }
    );
  }

  async function drop() {
    if (!address?.address_id) return;
    const ok = await confirmDialog({
      title: t('people.edit.removeAddress', {
        street: address.street ?? '',
        name: person.first_name
      }),
      text: t('people.edit.removeAddressText'),
      confirmLabel: t('people.edit.remove'),
      danger: true
    });
    if (ok) {
      leave.mutate(
        { uuid: person.uuid, addressId: address.address_id, how: 'remove' },
        { onSuccess: () => (open = false) }
      );
    }
  }
</script>

<Sheet
  bind:open
  title={address ? t('people.edit.addressEdit') : t('people.edit.addressNew')}
  description={address && shared ? t('people.edit.addressShared') : undefined}
>
  <form id="address-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input
      label={t('people.edit.street')}
      bind:value={street}
      error={errors.street}
      required
      autocomplete="street-address"
      autofocus
    />
    <div class="place">
      <Input
        label={t('people.edit.postalCode')}
        bind:value={postalCode}
        error={errors.postal_code}
        inputmode="numeric"
        autocomplete="postal-code"
      />
      <Input
        label={t('people.edit.city')}
        bind:value={city}
        error={errors.city}
        autocomplete="address-level2"
      />
    </div>
    <Input
      label={t('people.edit.country')}
      bind:value={country}
      error={errors.country}
      optional
      autocomplete="country-name"
    />
    {#if address}
      <div class="leave">
        <Button icon={LogOut} onclick={movedOut} loading={leave.isPending}>
          {t('people.edit.movedOut')}
        </Button>
        <Button variant="ghost" icon={Trash} onclick={drop}>{t('people.edit.remove')}</Button>
      </div>
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="address-form" loading={save.isPending}>
      {t('people.edit.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .place {
    display: grid;
    grid-template-columns: 1fr 2fr;
    gap: var(--s3);
  }

  .leave {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
</style>
