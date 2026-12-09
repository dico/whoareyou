<!--
  Add or change where a person lives, in a Sheet. An address is shared by everyone who lives
  there, so a change applies to all of them; moving out keeps it as a former address, and a
  former one can be moved back to. A new address is searched for first: typing a street or the
  name of someone who lives there offers «Samme adresse som Ella» (the same address, not a
  copy), and Enter keeps what was typed as a new one. A whole address pasted into the street
  field fills postal code and town too (address-paste.ts). Without `person` it changes only
  the address (the address page).
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import House from '@lucide/svelte/icons/house';
  import LogOut from '@lucide/svelte/icons/log-out';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import Plus from '@lucide/svelte/icons/plus';
  import Undo2 from '@lucide/svelte/icons/undo-2';
  import X from '@lucide/svelte/icons/x';
  import type { ContactAddress } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { addressSearchQuery } from '#lib/api/queries/addresses.ts';
  import { leaveAddress, saveAddress, shareAddress } from '#lib/api/queries/contacts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Combobox from '#lib/ui/Combobox.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import FieldRow from '#lib/ui/FieldRow.svelte';
  import { formatList } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { parseAddress } from './address-paste.ts';
  import { addressLine } from './places.ts';
  import { errorText, fieldErrors } from './error-text.ts';

  /** What the sheet needs of an address (the person page's, or the address page's). */
  type EditAddress = Pick<
    ContactAddress,
    'address_id' | 'street' | 'postal_code' | 'city' | 'country'
  > & { moved_out_at?: string | null };

  let {
    open = $bindable(false),
    person,
    address,
    shared = false
  }: {
    open: boolean;
    /** Whose address it is. Missing: the address alone (needs `address`). */
    person?: { uuid: string; first_name: string };
    /** Missing: a new address. */
    address?: EditAddress;
    /** Others live there too: say that a change applies to them. */
    shared?: boolean;
  } = $props();

  const save = createMutation(() => saveAddress);
  const share = createMutation(() => shareAddress);
  const leave = createMutation(() => leaveAddress);

  let street = $state('');
  let postalCode = $state('');
  let city = $state('');
  let country = $state('');
  let errors = $state<Record<string, string>>({});
  let failure = $state('');
  let streetInput = $state<HTMLInputElement>();
  let postalInput = $state<HTMLInputElement>();

  /** An address that is already there, picked from the search. */
  type Found = { id: number; line: string; names: string };
  let same = $state<Found | null>(null);

  $effect(() => {
    if (!open) return;
    street = address?.street ?? '';
    postalCode = address?.postal_code ?? '';
    city = address?.city ?? '';
    country = address?.country ?? '';
    same = null;
    errors = {};
    failure = '';
  });

  // A new address searches what is already there, once the typing pauses.
  const searching = $derived(open && !address && Boolean(person));
  let typed = $state('');
  $effect(() => {
    const q = street.trim();
    if (!searching) return;
    const timer = setTimeout(() => (typed = q), 250);
    return () => clearTimeout(timer);
  });
  const found = createQuery(() => ({
    ...addressSearchQuery(typed),
    enabled: searching && typed.length >= 2
  }));
  const matches = $derived.by((): Found[] => {
    if (!searching || street.trim().length < 2) return [];
    const results = found.data?.results ?? [];
    // Where the person lives already is not offered
    const skip = results.filter((r) => r.uuid === person?.uuid).map((r) => r.address_id);
    const list: { id: number; line: string; names: string[] }[] = [];
    for (const r of results) {
      if (skip.includes(r.address_id)) continue;
      let entry = list.find((a) => a.id === r.address_id);
      if (!entry) {
        entry = { id: r.address_id, line: addressLine(r), names: [] };
        list.push(entry);
      }
      entry.names.push(r.first_name);
    }
    return list.map((a) => ({ id: a.id, line: a.line, names: formatList(a.names) }));
  });

  // The street field has the focus when the sheet opens (and after «the same address» is undone)
  $effect(() => {
    if (open && searching && streetInput) streetInput.focus();
  });

  // A whole address pasted into the street fills the other fields (as v1).
  $effect(() => {
    const field = streetInput;
    if (!field) return;
    const onpaste = (event: ClipboardEvent) => {
      const parsed = parseAddress(event.clipboardData?.getData('text'));
      if (!parsed) return;
      event.preventDefault();
      street = parsed.street;
      postalCode = parsed.postal_code;
      city = parsed.city;
    };
    field.addEventListener('paste', onpaste);
    return () => field.removeEventListener('paste', onpaste);
  });

  function fail(error: Error) {
    if (error instanceof ApiError && error.fields) errors = fieldErrors(error);
    else if (error instanceof ApiError && error.status === 409) failure = t('addresses.livesThere');
    else failure = t('people.edit.failed', { reason: errorText(error) });
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    if (same && person) {
      const line = same.line;
      share.mutate(
        { uuid: person.uuid, addressId: same.id },
        {
          onSuccess: () => {
            open = false;
            toast(t('addresses.sameDone', { name: person.first_name, street: line }), {
              tone: 'ok'
            });
          },
          onError: fail
        }
      );
      return;
    }
    const values = {
      street,
      postal_code: postalCode || null,
      city: city || null,
      country: country || null
    };
    const onSuccess = () => (open = false);
    if (address) {
      save.mutate(
        { uuid: person?.uuid, addressId: address.address_id, values },
        { onSuccess, onError: fail }
      );
    } else if (person) {
      save.mutate({ uuid: person.uuid, values }, { onSuccess, onError: fail });
    }
  }

  function movedOut() {
    if (!address || !person) return;
    const name = address.street ?? '';
    leave.mutate(
      { uuid: person.uuid, addressId: address.address_id, how: 'moved' },
      {
        onSuccess: () => {
          open = false;
          toast(t('people.edit.movedOutDone', { street: name }), { tone: 'ok' });
        }
      }
    );
  }

  function movedBack() {
    if (!address || !person) return;
    const name = address.street ?? '';
    leave.mutate(
      { uuid: person.uuid, addressId: address.address_id, how: 'back' },
      {
        onSuccess: () => {
          open = false;
          toast(t('addresses.movedBackDone', { name: person.first_name, street: name }), {
            tone: 'ok'
          });
        }
      }
    );
  }

  async function drop() {
    if (!address || !person) return;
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
  description={address && (shared || !person) ? t('people.edit.addressShared') : undefined}
  remove={address && person
    ? { label: t('people.edit.remove'), onclick: () => void drop() }
    : undefined}
>
  <form id="address-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    {#if same}
      <div class="picked">
        <span class="label">{t('addresses.same')}</span>
        <div class="chosen">
          <IconTile icon={House} size="sm" />
          <span class="what">
            <span class="line">{same.line}</span>
            <span class="sub">{t('addresses.livesHere', { names: same.names })}</span>
          </span>
          <IconButton icon={X} label={t('ui.clear')} size="sm" onclick={() => (same = null)} />
        </div>
      </div>
    {:else if searching}
      <Combobox
        label={t('people.edit.street')}
        bind:query={street}
        bind:input={streetInput}
        items={matches}
        key={(m: Found) => String(m.id)}
        text={(m: Found) => m.line}
        onselect={(m: Found) => (same = m)}
        onadd={() => postalInput?.focus()}
        addText={(q: string) => t('addresses.newTyped', { street: q })}
        addIcon={Plus}
        addFirst
        icon={MapPin}
        loading={found.isFetching && !matches.length}
        hint={t('addresses.searchHint')}
        error={errors.street}
      >
        {#snippet item(m: Found)}
          <IconTile icon={House} size="sm" />
          <span class="what">
            <span class="line">{m.line}</span>
            <span class="sub">{t('addresses.livesHere', { names: m.names })}</span>
          </span>
        {/snippet}
      </Combobox>
    {:else}
      <Input
        label={t('people.edit.street')}
        bind:value={street}
        bind:element={streetInput}
        error={errors.street}
        required
        autocomplete="street-address"
        autofocus
      />
    {/if}
    {#if !same}
      <FieldRow columns={[1, 2]}>
        <Input
          label={t('people.edit.postalCode')}
          bind:value={postalCode}
          bind:element={postalInput}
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
      </FieldRow>
      <Input
        label={t('people.edit.country')}
        bind:value={country}
        error={errors.country}
        optional
        autocomplete="country-name"
      />
    {/if}
    {#if address && person}
      <div class="leave">
        {#if address.moved_out_at}
          <Button icon={Undo2} onclick={movedBack} loading={leave.isPending}>
            {t('addresses.moveBack')}
          </Button>
        {:else}
          <Button icon={LogOut} onclick={movedOut} loading={leave.isPending}>
            {t('people.edit.movedOut')}
          </Button>
        {/if}
      </div>
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button
      variant="primary"
      type="submit"
      form="address-form"
      loading={save.isPending || share.isPending}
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

  .leave {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .picked {
    display: grid;
    gap: var(--s2);
  }

  .label {
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .chosen {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--control-h);
    padding: var(--s1) var(--s1) var(--s1) var(--s2);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .what {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .line {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub {
    color: var(--text-3);
    font-size: var(--t-xs);
  }
</style>
