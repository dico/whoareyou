<!--
  Where a person lives and lived, in one large Sheet: their addresses on the left (where they
  live now, the main home first, then earlier ones with when they ended, and «+ Ny adresse»),
  and the chosen one on the right (AddressEditor: fields, kind, dates, map, who else lives
  there, «Gjør til hovedadresse», «Flyttet herfra»). «Slett adressen» is in the footer, for an
  address that was wrong; ending a stay keeps it as history. On a phone it is a list that
  opens one address, with «Alle adresser» back. Opened on the list (`start` left out), on an
  address, or on a new one (`start="new"`).
  Without `person` it changes one address alone (`address`, the address page).
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import { untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import History from '@lucide/svelte/icons/history';
  import House from '@lucide/svelte/icons/house';
  import Plus from '@lucide/svelte/icons/plus';
  import type { ContactAddress, FamilyHome } from '#contracts';
  import { leaveAddress } from '#lib/api/queries/contacts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import IconTile from '#lib/ui/IconTile.svelte';
  import List from '#lib/ui/List.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import AddressEditor from './AddressEditor.svelte';
  import { kindOf, stayText, type EditAddress } from './addresses.ts';
  import { addressLine } from './places.ts';

  let {
    open = $bindable(false),
    person,
    addresses = [],
    family = [],
    start,
    address,
    shared = false
  }: {
    open: boolean;
    /** Whose addresses. Missing: the address alone (needs `address`). */
    person?: { uuid: string; first_name: string; last_name?: string | null };
    /** The person's addresses, as the profile sends them (current first). */
    addresses?: readonly ContactAddress[];
    /** The closest family and where they live («Samme adresse som …»). */
    family?: readonly FamilyHome[];
    /** Where it opens: an address, a new one, or (left out) the list. */
    start?: ContactAddress | 'new';
    /** Without `person`: the address to change. */
    address?: EditAddress;
    /** Without `person`: others live there, so say a change is theirs too. */
    shared?: boolean;
  } = $props();

  const phone = new MediaQuery('(width <= 767px)');
  const leave = createMutation(() => leaveAddress);

  const current = $derived(addresses.filter((a) => !a.moved_out_at));
  const earlier = $derived(addresses.filter((a) => a.moved_out_at));
  const home = $derived(current.find((a) => a.is_primary) ?? current[0]);

  /** The stay shown on the right (its link id), a new address, or none (the phone's list). */
  let chosen = $state<number | 'new' | null>(null);
  /** A new address just saved: chosen once the profile has it. */
  let pending = $state<number | null>(null);
  let saving = $state(false);
  /** How many times it has opened: each opening starts the form again. */
  let opened = $state(0);

  /** What a phone or a computer shows when nothing in particular is asked for. */
  const fallback = () => (phone.current ? null : (home?.link_id ?? 'new'));

  $effect(() => {
    if (!open) return;
    untrack(() => {
      opened += 1;
      pending = null;
      chosen = start === 'new' ? 'new' : start ? start.link_id : fallback();
    });
  });

  const stay = $derived(
    typeof chosen === 'number' ? addresses.find((a) => a.link_id === chosen) : undefined
  );

  // A deleted stay is gone from the list; a saved new one appears in it
  $effect(() => {
    if (typeof chosen === 'number' && !stay) untrack(() => (chosen = fallback()));
  });
  $effect(() => {
    if (pending === null) return;
    const added = current.find((a) => a.address_id === pending);
    if (added) {
      untrack(() => {
        chosen = added.link_id;
        pending = null;
      });
    }
  });

  const showList = $derived(Boolean(person) && (!phone.current || chosen === null));
  const showEditor = $derived(!person || chosen !== null);

  function done(addressId: number) {
    if (!person) open = false;
    else if (chosen === 'new') pending = addressId;
  }

  async function drop() {
    if (!stay || !person) return;
    const ok = await confirmDialog({
      title: t('people.edit.removeAddress', { street: stay.street ?? '', name: person.first_name }),
      text: t('addresses.sheet.deleteText', { name: person.first_name }),
      confirmLabel: t('addresses.sheet.delete'),
      danger: true
    });
    if (ok) {
      leave.mutate({ uuid: person.uuid, addressId: stay.address_id, how: 'remove' });
    }
  }

  function sub(a: ContactAddress): string | undefined {
    if (a.moved_out_at) return stayText(a) || t('addresses.sheet.earlier');
    const parts = [a === home ? t('addresses.sheet.primary') : '', kindOf(a.label)];
    return parts.filter(Boolean).join(' · ') || undefined;
  }
</script>

{#snippet rows(list: readonly ContactAddress[])}
  {#each list as a (a.link_id)}
    <Row
      title={addressLine(a) || t('addresses.title')}
      sub={sub(a)}
      onclick={() => (chosen = a.link_id)}
      current={chosen === a.link_id}
      compact
    >
      {#snippet start()}
        <IconTile
          icon={a.moved_out_at ? History : House}
          size="sm"
          tone={a.moved_out_at ? 'grey' : 'primary'}
        />
      {/snippet}
      {#snippet end()}
        {#if phone.current}<ChevronRight class="mark" />{/if}
      {/snippet}
    </Row>
  {/each}
{/snippet}

<Sheet
  bind:open
  size={person ? 'lg' : 'md'}
  title={person
    ? t('addresses.sheet.title', { name: person.first_name })
    : t('people.edit.addressEdit')}
  description={!person && shared ? t('people.edit.addressShared') : undefined}
  remove={stay && showEditor
    ? {
        label: t('addresses.sheet.delete'),
        onclick: () => void drop(),
        loading: leave.isPending
      }
    : undefined}
>
  <div class="layout" class:split={showList && showEditor}>
    {#if showList}
      <nav class="list" aria-label={t('addresses.title')}>
        {#if current.length}
          <h3 class="heading">{t('addresses.sheet.now')}</h3>
          <List label={t('addresses.sheet.now')}>{@render rows(current)}</List>
        {:else}
          <p class="quiet">{t('addresses.sheet.empty')}</p>
        {/if}
        {#if earlier.length}
          <h3 class="heading">{t('addresses.sheet.earlier')}</h3>
          <List label={t('addresses.sheet.earlier')}>{@render rows(earlier)}</List>
        {/if}
        <List>
          <Row
            title={t('addresses.sheet.new')}
            onclick={() => (chosen = 'new')}
            current={chosen === 'new'}
            compact
          >
            {#snippet start()}<IconTile icon={Plus} size="sm" tone="grey" />{/snippet}
          </Row>
        </List>
      </nav>
    {/if}
    {#if showEditor}
      <div class="detail">
        {#if person && phone.current}
          <div class="back">
            <Button variant="ghost" size="sm" icon={ChevronLeft} onclick={() => (chosen = null)}>
              {t('addresses.sheet.back')}
            </Button>
          </div>
        {/if}
        {#if person && chosen === 'new'}
          <h3 class="title">{t('addresses.sheet.new')}</h3>
        {:else if stay}
          <h3 class="title">{addressLine(stay) || t('addresses.title')}</h3>
        {/if}
        <AddressEditor
          {person}
          {stay}
          {address}
          primary={Boolean(stay && stay === home)}
          hasHome={current.length > 0}
          {family}
          own={current.map((a) => a.address_id)}
          formId="address-form"
          {opened}
          bind:saving
          ondone={done}
        />
      </div>
    {/if}
  </div>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>
      {person ? t('ui.close') : t('ui.cancel')}
    </Button>
    {#if showEditor}
      <Button variant="primary" type="submit" form="address-form" loading={saving}>
        {t('people.edit.save')}
      </Button>
    {/if}
  {/snippet}
</Sheet>

<style>
  .layout {
    display: grid;
    gap: var(--s5);
  }

  .split {
    grid-template-columns: minmax(0, 13rem) minmax(0, 1fr);
    align-items: start;
  }

  .list {
    display: grid;
    gap: var(--s1);
    margin: 0 calc(-1 * var(--s3));
  }

  .split .list {
    position: sticky;
    top: 0;
  }

  .heading {
    margin: var(--s2) var(--s3) 0;
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .quiet {
    margin: var(--s2) var(--s3);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .detail {
    display: grid;
    gap: var(--s3);
    min-width: 0;
  }

  .back {
    display: flex;
    margin-left: calc(-1 * var(--s2));
  }

  .title {
    font-size: var(--t-lg);
    font-weight: 600;
  }

  .list :global(.mark) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
  }
</style>
