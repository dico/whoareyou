<!--
  One address in AddressSheet: the form and its tools. Three uses:
  - a person's address (`stay`): the address (shared by everyone who lives there), the
    person's own kind («Hytte») and moving dates, a small map, who else lives there, and
    «Gjør til hovedadresse», «Flyttet herfra» (a date, today when left empty: the stay is kept
    as an earlier address) or «Flytt tilbake»;
  - a new address for `person`: «Samme adresse som …» the partner or other close family
    (sameAddressHints), a street search that offers addresses already there («Samme adresse
    som Ella», not a copy; Enter keeps what was typed), kind, moving in, main home or not, and
    1881 for finding it;
  - the address alone (`address`, the address page): only its fields.
  A whole address pasted into the street fills postal code and town too (address-paste.ts).
  The sheet owns the footer: it submits the form `formId`, and shows `saving`.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import { resolve } from '$app/paths';
  import { untrack } from 'svelte';
  import House from '@lucide/svelte/icons/house';
  import LogOut from '@lucide/svelte/icons/log-out';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import Star from '@lucide/svelte/icons/star';
  import Undo2 from '@lucide/svelte/icons/undo-2';
  import X from '@lucide/svelte/icons/x';
  import type { ContactAddress, FamilyHome } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { addressQuery, addressSearchQuery, saveStay } from '#lib/api/queries/addresses.ts';
  import { saveAddress, shareAddress, type NewStay } from '#lib/api/queries/contacts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import Combobox from '#lib/ui/Combobox.svelte';
  import DateInput from '#lib/ui/DateInput.svelte';
  import FieldRow from '#lib/ui/FieldRow.svelte';
  import { formatList } from '#lib/ui/format.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Input from '#lib/ui/Input.svelte';
  import List from '#lib/ui/List.svelte';
  import MapView from '#lib/ui/MapView.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { parseAddress } from './address-paste.ts';
  import { addressKinds, kindOf, stayText, type EditAddress } from './addresses.ts';
  import { errorText, fieldErrors } from './error-text.ts';
  import { isoToday } from './groups.ts';
  import { sameAddressHints } from './home-hints.ts';
  import { fullName } from './people.ts';
  import { addressLine, addressPlaceId, pointOf } from './places.ts';

  let {
    person,
    stay,
    address,
    primary = false,
    hasHome = false,
    family = [],
    own = [],
    formId,
    opened = 0,
    saving = $bindable(false),
    ondone
  }: {
    /** Whose address it is. Missing: the address alone (needs `address`). */
    person?: { uuid: string; first_name: string; last_name?: string | null };
    /** The person's stay at an address. Missing with `person`: a new address. */
    stay?: ContactAddress;
    /** The address alone, without a person. */
    address?: EditAddress;
    /** `stay` is the person's main home. */
    primary?: boolean;
    /** The person lives somewhere now: a new address asks whether it is the main home. */
    hasHome?: boolean;
    /** The closest family and where they live («Samme adresse som …»). */
    family?: readonly FamilyHome[];
    /** Where the person lives now (address ids): not offered again. */
    own?: readonly number[];
    formId: string;
    /** Counts the sheet's openings: each starts the form again from what is saved. */
    opened?: number;
    saving?: boolean;
    /** Saved: the address's id (a new one is chosen in the list), or closed (address alone). */
    ondone: (addressId: number) => void;
  } = $props();

  const save = createMutation(() => saveAddress);
  const share = createMutation(() => shareAddress);
  const keep = createMutation(() => saveStay);

  const isNew = $derived(Boolean(person) && !stay);
  const current = $derived(stay ? !stay.moved_out_at : false);
  const fields = $derived(stay ?? address);

  let street = $state('');
  let postalCode = $state('');
  let city = $state('');
  let country = $state('');
  let kind = $state('');
  let movedIn = $state<string | null>(null);
  let movedOut = $state<string | null>(null);
  let makePrimary = $state(true);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');
  let streetInput = $state<HTMLInputElement>();
  let postalInput = $state<HTMLInputElement>();

  /** An address that is already there, picked from the search or a family shortcut. */
  type Found = { id: number; line: string; names: string };
  let same = $state<Found | null>(null);

  // «Flyttet herfra»: asks when (today unless changed)
  let ending = $state(false);
  let endDate = $state<string | null>(null);

  // The form starts from what is saved, again when another stay is shown or it has ended.
  const shownKey = $derived(
    `${opened}:${stay?.link_id ?? address?.address_id ?? 'new'}:${stay?.moved_out_at ?? ''}`
  );
  $effect(() => {
    void shownKey;
    untrack(() => {
      street = fields?.street ?? '';
      postalCode = fields?.postal_code ?? '';
      city = fields?.city ?? '';
      country = fields?.country ?? '';
      kind = kindOf(stay?.label);
      movedIn = stay?.moved_in_at ?? null;
      movedOut = stay?.moved_out_at ?? null;
      makePrimary = true;
      same = null;
      ending = false;
      errors = {};
      failure = '';
    });
  });

  $effect(() => {
    saving = save.isPending || share.isPending || keep.isPending;
  });

  // Who else lives at the address (its page's data), and whether a change reaches them
  const detail = createQuery(() => ({
    ...addressQuery(stay?.address_id ?? 0),
    enabled: Boolean(stay)
  }));
  const others = $derived(
    (detail.data?.currentResidents ?? []).filter((r) => r.uuid !== person?.uuid)
  );
  const point = $derived(stay ? pointOf(stay) : null);
  const onMap = $derived(resolve('/map') + (stay ? `?at=${addressPlaceId(stay.address_id)}` : ''));

  // A new address starts in the street field, also when chosen in the open sheet
  $effect(() => {
    if (isNew && !same && streetInput) streetInput.focus();
  });

  const shortcuts = $derived(isNew ? sameAddressHints(family, own) : []);

  // A new address searches what is already there, once the typing pauses.
  let typed = $state('');
  $effect(() => {
    const q = street.trim();
    if (!isNew) return;
    const timer = setTimeout(() => (typed = q), 250);
    return () => clearTimeout(timer);
  });
  const found = createQuery(() => ({
    ...addressSearchQuery(typed),
    enabled: isNew && typed.length >= 2
  }));
  const matches = $derived.by((): Found[] => {
    if (!isNew || street.trim().length < 2) return [];
    const list: { id: number; line: string; names: string[] }[] = [];
    for (const r of found.data?.results ?? []) {
      // Where the person lives already is not offered
      if (own.includes(r.address_id) || r.uuid === person?.uuid) continue;
      let entry = list.find((a) => a.id === r.address_id);
      if (!entry) {
        entry = { id: r.address_id, line: addressLine(r), names: [] };
        list.push(entry);
      }
      entry.names.push(r.first_name);
    }
    return list.map((a) => ({ id: a.id, line: a.line, names: formatList(a.names) }));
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
    if (error instanceof ApiError && error.fields?.moved_out_at) {
      errors = { moved_out_at: t('addresses.stay.outBeforeIn') };
    } else if (error instanceof ApiError && error.fields) errors = fieldErrors(error);
    else if (error instanceof ApiError && error.status === 409) failure = t('addresses.livesThere');
    else failure = t('people.edit.failed', { reason: errorText(error) });
  }

  const values = () => ({
    street,
    postal_code: postalCode || null,
    city: city || null,
    country: country || null
  });

  /** The person's part of a new address. */
  const newStay = (): NewStay => ({
    ...(kind.trim() ? { label: kind.trim() } : {}),
    ...(movedIn ? { moved_in_at: movedIn } : {}),
    ...(hasHome && !makePrimary ? { is_primary: false } : {})
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    try {
      if (isNew && person) {
        const line = same?.line ?? addressLine({ street, postal_code: postalCode, city });
        const id = same
          ? (await share.mutateAsync({ uuid: person.uuid, addressId: same.id, stay: newStay() }),
            same.id)
          : await save.mutateAsync({ uuid: person.uuid, values: values(), stay: newStay() });
        toast(t('addresses.sameDone', { name: person.first_name, street: line }), { tone: 'ok' });
        ondone(id);
        return;
      }
      if (!fields) return;
      if (movedIn && movedOut && movedOut < movedIn) {
        errors = { moved_out_at: t('addresses.stay.outBeforeIn') };
        return;
      }
      const changed =
        street !== (fields.street ?? '') ||
        postalCode !== (fields.postal_code ?? '') ||
        city !== (fields.city ?? '') ||
        country !== (fields.country ?? '');
      if (changed) {
        await save.mutateAsync({
          uuid: person?.uuid,
          addressId: fields.address_id,
          values: values()
        });
      }
      if (stay) {
        const dates: {
          label?: string | null;
          moved_in_at?: string | null;
          moved_out_at?: string | null;
        } = {};
        if (kind.trim() !== kindOf(stay.label)) dates.label = kind.trim() || null;
        if ((movedIn || null) !== stay.moved_in_at) dates.moved_in_at = movedIn || null;
        // An earlier stay's end; a current one ends with «Flyttet herfra»
        if (!current && movedOut && movedOut !== stay.moved_out_at) dates.moved_out_at = movedOut;
        if (Object.keys(dates).length) await keep.mutateAsync({ linkId: stay.link_id, dates });
      }
      if (person) toast(t('people.edit.saved'), { tone: 'ok' });
      ondone(fields.address_id);
    } catch (error) {
      fail(error as Error);
    }
  }

  function startEnd() {
    endDate = isoToday();
    ending = true;
  }

  function end() {
    if (!stay || !person) return;
    const link = stay.link_id;
    const name = person.first_name;
    const where = stay.street ?? '';
    keep.mutate(
      { linkId: link, dates: { moved_out_at: endDate || isoToday() } },
      {
        onSuccess: () =>
          toast(t('addresses.sheet.ended', { name, street: where }), {
            action: {
              label: t('ui.undo'),
              run: () => keep.mutate({ linkId: link, dates: { moved_out_at: null } })
            }
          }),
        onError: fail
      }
    );
  }

  function moveBack() {
    if (!stay || !person) return;
    const name = person.first_name;
    const where = stay.street ?? '';
    keep.mutate(
      { linkId: stay.link_id, dates: { moved_out_at: null } },
      {
        onSuccess: () =>
          toast(t('addresses.movedBackDone', { name, street: where }), { tone: 'ok' }),
        onError: fail
      }
    );
  }

  function toPrimary() {
    if (!stay) return;
    const where = stay.street ?? '';
    keep.mutate(
      { linkId: stay.link_id, dates: { is_primary: true } },
      {
        onSuccess: () => toast(t('addresses.sheet.madePrimary', { street: where }), { tone: 'ok' }),
        onError: fail
      }
    );
  }

  /** «Finn adresse og telefon»: 1881 in a new tab; the extension brings the hits back. */
  function find1881() {
    const name = person
      ? fullName({ first_name: person.first_name, last_name: person.last_name ?? null })
      : '';
    window.open(`https://www.1881.no/?query=${encodeURIComponent(name)}`, '_blank', 'noopener');
  }
</script>

<form id={formId} class="form" onsubmit={submit} novalidate>
  <FormError message={failure} />

  {#if stay && person}
    <div class="head">
      <div class="tags">
        {#if primary}<Tag tone="primary" icon={Star}>{t('addresses.sheet.primary')}</Tag>{/if}
        {#if kindOf(stay.label)}<Tag>{kindOf(stay.label)}</Tag>{/if}
        {#if !current}<Tag>{stayText(stay) || t('addresses.sheet.earlier')}</Tag>{/if}
      </div>
      <div class="tools">
        {#if current && !primary}
          <Button size="sm" icon={Star} onclick={toPrimary} disabled={keep.isPending}>
            {t('addresses.sheet.makePrimary')}
          </Button>
        {/if}
        {#if current && !ending}
          <Button size="sm" icon={LogOut} onclick={startEnd} disabled={keep.isPending}>
            {t('people.edit.movedOut')}
          </Button>
        {:else if !current}
          <Button size="sm" icon={Undo2} onclick={moveBack} disabled={keep.isPending}>
            {t('addresses.moveBack')}
          </Button>
        {/if}
      </div>
      {#if ending}
        <div class="end">
          <DateInput
            label={t('addresses.sheet.endWhen', { name: person.first_name })}
            bind:value={endDate}
            hint={t('addresses.sheet.endHint')}
            min={stay.moved_in_at ?? undefined}
          />
          <div class="end-buttons">
            <Button variant="ghost" onclick={() => (ending = false)}>{t('ui.cancel')}</Button>
            <Button variant="primary" icon={LogOut} onclick={end} loading={keep.isPending}>
              {t('people.edit.movedOut')}
            </Button>
          </div>
        </div>
      {/if}
    </div>
  {/if}

  {#if isNew && shortcuts.length && !same}
    <List label={t('addresses.sheet.sameAs')} inset>
      {#each shortcuts as hint (hint.address_id)}
        <Row
          title={t('people.home.same', { names: hint.names })}
          sub={hint.line}
          onclick={() => (same = { id: hint.address_id, line: hint.line, names: hint.names })}
          compact
        >
          {#snippet start()}<IconTile icon={House} size="sm" />{/snippet}
          {#snippet end()}<Plus class="mark" />{/snippet}
        </Row>
      {/each}
    </List>
  {/if}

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
  {:else if isNew}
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
      autofocus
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
      hint={others.length ? t('people.edit.addressShared') : undefined}
      required
      autocomplete="street-address"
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

  {#if person}
    <div class="kind">
      <Input
        label={t('addresses.sheet.kind')}
        bind:value={kind}
        hint={t('addresses.sheet.kindHint')}
        error={errors.label}
        optional
        autocomplete="off"
      />
      <div class="kinds">
        {#each addressKinds() as k (k)}
          <Chip label={k} active={kind === k} onclick={() => (kind = kind === k ? '' : k)} />
        {/each}
      </div>
    </div>
    <FieldRow>
      <DateInput
        label={t('addresses.stay.movedIn')}
        bind:value={movedIn}
        error={errors.moved_in_at}
        optional
      />
      {#if stay && !current}
        <DateInput
          label={t('addresses.stay.movedOut')}
          bind:value={movedOut}
          error={errors.moved_out_at}
          min={movedIn ?? undefined}
        />
      {/if}
    </FieldRow>
    {#if isNew && hasHome}
      <Toggle
        label={t('addresses.sheet.primary')}
        hint={t('addresses.sheet.primaryHint', { name: person.first_name })}
        bind:checked={makePrimary}
      />
    {/if}
  {/if}

  {#if isNew}
    <div class="find">
      <Button variant="ghost" icon={Search} onclick={find1881}>
        {t('people.import.findContact')}
      </Button>
    </div>
  {/if}

  {#if stay}
    {#if point}
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
      <a class="map" href={onMap} title={t('map.showOnMap')}>
        <MapView
          markers={[
            {
              id: addressPlaceId(stay.address_id),
              ...point,
              label: addressLine(stay),
              text: '',
              shape: 'dot'
            }
          ]}
          label={t('map.showOnMap')}
          interactive={false}
        />
      </a>
    {/if}
    <div class="others">
      <span class="label">{t('addresses.sheet.others')}</span>
      {#if others.length}
        <List label={t('addresses.sheet.others')}>
          {#each others as other (other.link_id)}
            <Row
              title={fullName(other)}
              sub={stayText(other) || undefined}
              href={resolve('/contacts/[uuid=uuid]', { uuid: other.uuid })}
              compact
            >
              {#snippet start()}
                <Avatar name={fullName(other)} src={mediaUrl(other.avatar)} size="sm" />
              {/snippet}
            </Row>
          {/each}
        </List>
      {:else if detail.isSuccess}
        <span class="quiet">{t('addresses.sheet.nobodyElse')}</span>
      {/if}
      <a class="page-link" href={resolve('/addresses/[id=int]', { id: String(stay.address_id) })}>
        {t('addresses.sheet.openPage')}
      </a>
    </div>
  {/if}
</form>

<style>
  .form {
    display: grid;
    gap: var(--s4);
    min-width: 0;
  }

  .head {
    display: grid;
    gap: var(--s3);
  }

  .tags,
  .tools,
  .kinds,
  .end-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .tags:empty {
    display: none;
  }

  .end {
    display: grid;
    gap: var(--s3);
    padding: var(--s3);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .end-buttons {
    justify-content: flex-end;
  }

  .kind {
    display: grid;
    gap: var(--s2);
  }

  .find {
    display: flex;
  }

  .picked,
  .others {
    display: grid;
    gap: var(--s2);
  }

  .label {
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .quiet {
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .page-link {
    color: var(--text-2);
    font-size: var(--t-sm);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .page-link:hover {
    color: var(--primary);
  }

  .map {
    display: block;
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

  .form :global(.mark) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
  }
</style>
