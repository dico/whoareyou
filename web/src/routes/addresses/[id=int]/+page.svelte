<!--
  An address (v1's /addresses/<id>): who lives there now and who lived there before, with
  when they moved in and out, the map, and changing the address (for everyone who lives
  there). Built like a group's page: the address as the header, the people in the main
  column (a name opens the quick view, ⋯ changes the dates), and the map beside them, kept in
  view. On a phone the map comes first. From «Bor» on a person's page and from the map.
-->
<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import CalendarDays from '@lucide/svelte/icons/calendar-days';
  import History from '@lucide/svelte/icons/history';
  import House from '@lucide/svelte/icons/house';
  import LogOut from '@lucide/svelte/icons/log-out';
  import MapIcon from '@lucide/svelte/icons/map';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import Undo2 from '@lucide/svelte/icons/undo-2';
  import UserPlus from '@lucide/svelte/icons/user-plus';
  import type { AddressStay } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { addressQuery, saveStay } from '#lib/api/queries/addresses.ts';
  import { directoryQuery, leaveAddress } from '#lib/api/queries/contacts.ts';
  import AddressSheet from '#lib/domain/AddressSheet.svelte';
  import { placeText, residentsText, stayText } from '#lib/domain/addresses.ts';
  import { isoToday } from '#lib/domain/groups.ts';
  import MemberRow from '#lib/domain/MemberRow.svelte';
  import { withoutBase } from '#lib/domain/nav.ts';
  import { fullName } from '#lib/domain/people.ts';
  import { addressPlaceId, pointOf } from '#lib/domain/places.ts';
  import ResidentSheet from '#lib/domain/ResidentSheet.svelte';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import MapView from '#lib/ui/MapView.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const id = $derived(Number(page.params.id));
  const query = createQuery(() => addressQuery(id));
  const directory = createQuery(() => directoryQuery());
  const stay = createMutation(() => saveStay);
  const leave = createMutation(() => leaveAddress);

  const data = $derived(query.data);
  const address = $derived(data?.address);
  const notFound = $derived(query.error instanceof ApiError && query.error.status === 404);

  // Back to the person you came from (their «Bor»), otherwise to the map.
  let cameFrom = $state<string | null>(null);
  afterNavigate(({ from }) => {
    if (!from?.url) return;
    const match = /^\/contacts\/([^/]+)$/.exec(withoutBase(from.url.pathname));
    cameFrom = match?.[1] ?? null;
  });
  const back = $derived.by(() => {
    const person = cameFrom && directory.data?.people.find((p) => p.uuid === cameFrom);
    return person
      ? { href: resolve('/contacts/[uuid=uuid]', { uuid: person.uuid }), label: fullName(person) }
      : { href: resolve('/map'), label: t('map.title') };
  });

  // Family and «you» from the person list, for the tags on the rows
  const known = $derived(new Map(directory.data?.people.map((p) => [p.uuid, p]) ?? []));
  const self = $derived(directory.data?.self_uuid ?? null);
  const withTags = (s: AddressStay) => ({
    ...s,
    family: known.get(s.uuid)?.family ?? false,
    is_self: s.uuid === self,
    deceased: Boolean(known.get(s.uuid)?.deceased_date)
  });

  const point = $derived(address ? pointOf(address) : null);
  const onMap = $derived(resolve('/map') + `?at=${addressPlaceId(id)}`);
  const toPerson = (uuid: string) => resolve('/contacts/[uuid=uuid]', { uuid });

  // Sheets
  let addressOpen = $state(false);
  let residentOpen = $state(false);
  let editing = $state<AddressStay | undefined>(undefined);

  function openResident(s?: AddressStay) {
    editing = s;
    residentOpen = true;
  }

  /** Moved out today, or back again: at once, with «Angre». */
  function moveOut(s: AddressStay) {
    stay.mutate(
      { linkId: s.link_id, dates: { moved_out_at: isoToday() } },
      {
        onSuccess: () =>
          toast(t('addresses.page.movedOut', { name: s.first_name }), {
            action: {
              label: t('ui.undo'),
              run: () => stay.mutate({ linkId: s.link_id, dates: { moved_out_at: null } })
            }
          }),
        onError: (error) => toast(t('ui.failed', { reason: errorText(error) }), { tone: 'bad' })
      }
    );
  }

  function moveBack(s: AddressStay) {
    stay.mutate(
      { linkId: s.link_id, dates: { moved_out_at: null } },
      {
        onSuccess: () =>
          toast(t('addresses.page.movedBack', { name: s.first_name }), {
            action: {
              label: t('ui.undo'),
              run: () => stay.mutate({ linkId: s.link_id, dates: { moved_out_at: s.moved_out_at } })
            }
          }),
        onError: (error) =>
          toast(
            error instanceof ApiError && error.status === 409
              ? t('addresses.livesThere')
              : t('ui.failed', { reason: errorText(error) }),
            { tone: 'bad' }
          )
      }
    );
  }

  async function remove(s: AddressStay) {
    const street = address?.street ?? '';
    const ok = await confirmDialog({
      title: t('people.edit.removeAddress', { street, name: s.first_name }),
      text: t('addresses.stay.removeText'),
      confirmLabel: t('people.edit.remove'),
      danger: true
    });
    if (ok) leave.mutate({ uuid: s.uuid, addressId: id, how: 'remove' });
  }

  function menuFor(s: AddressStay, now: boolean): MenuItem[] {
    return [
      { label: t('addresses.stay.editDates'), icon: CalendarDays, onselect: () => openResident(s) },
      now
        ? { label: t('addresses.moveOut'), icon: LogOut, onselect: () => moveOut(s) }
        : { label: t('addresses.page.livesAgain'), icon: Undo2, onselect: () => moveBack(s) },
      { separator: true },
      {
        label: t('addresses.stay.remove'),
        icon: Trash2,
        danger: true,
        onselect: () => void remove(s)
      }
    ];
  }
</script>

{#snippet resident(s: AddressStay, now: boolean)}
  <MemberRow
    person={withTags(s)}
    href={toPerson(s.uuid)}
    sub={stayText(s) || undefined}
    menu={menuFor(s, now)}
  />
{/snippet}

{#if address && data}
  <PageHeader title={address.street ?? t('addresses.title')} {back} hero>
    {#snippet lead()}
      <IconTile icon={House} size="xl" />
    {/snippet}
    {#if placeText(address)}<p class="line">{placeText(address)}</p>{/if}
    <p class="count">{residentsText(data)}</p>
    {#snippet actions()}
      <Button variant="tinted" icon={UserPlus} onclick={() => openResident()}>
        {t('addresses.addResident')}
      </Button>
      <Button icon={Pencil} onclick={() => (addressOpen = true)}>
        {t('addresses.page.edit')}
      </Button>
    {/snippet}
  </PageHeader>

  <div class="layout">
    <div class="main">
      <Card title={t('addresses.page.now')} count={data.currentResidents.length || undefined}>
        {#snippet action()}
          <IconButton
            icon={UserPlus}
            label={t('addresses.addResident')}
            size="sm"
            onclick={() => openResident()}
          />
        {/snippet}
        {#if data.currentResidents.length}
          <ul class="rows" aria-label={t('addresses.page.now')}>
            {#each data.currentResidents as s (s.link_id)}{@render resident(s, true)}{/each}
          </ul>
        {:else}
          <EmptyState
            compact
            icon={House}
            title={t('addresses.page.nobody')}
            text={t('addresses.page.nobodyText')}
          >
            {#snippet action()}
              <Button icon={UserPlus} onclick={() => openResident()}>
                {t('addresses.addResident')}
              </Button>
            {/snippet}
          </EmptyState>
        {/if}
      </Card>
      {#if data.previousResidents.length}
        <Card
          title={t('addresses.page.before')}
          icon={History}
          count={data.previousResidents.length}
        >
          <ul class="rows" aria-label={t('addresses.page.before')}>
            {#each data.previousResidents as s (s.link_id)}{@render resident(s, false)}{/each}
          </ul>
        </Card>
      {/if}
    </div>

    <aside class="side" aria-label={t('addresses.page.where')}>
      <Card flush>
        {#if point}
          <div class="map">
            <MapView
              markers={[
                {
                  id: addressPlaceId(id),
                  ...point,
                  label: address.street ?? '',
                  text: '',
                  shape: 'dot'
                }
              ]}
              label={t('addresses.page.mapOf', { street: address.street ?? '' })}
              zoom={16}
            />
          </div>
          <div class="where">
            <div class="lines">
              <span class="street">{address.street}</span>
              {#if placeText(address)}<span class="place">{placeText(address)}</span>{/if}
            </div>
            <Button size="sm" icon={MapIcon} href={onMap}>{t('map.showOnMap')}</Button>
          </div>
        {:else}
          <EmptyState
            compact
            icon={MapPin}
            title={t('addresses.page.noMap')}
            text={t('addresses.page.noMapText')}
          >
            {#snippet action()}
              <Button icon={Pencil} onclick={() => (addressOpen = true)}>
                {t('addresses.page.edit')}
              </Button>
            {/snippet}
          </EmptyState>
        {/if}
      </Card>
    </aside>
  </div>

  <AddressSheet
    bind:open={addressOpen}
    address={{ ...address, address_id: address.id }}
    shared={data.currentResidents.length > 1}
  />
  <ResidentSheet
    bind:open={residentOpen}
    address={{ id: address.id, street: address.street }}
    stay={editing}
    exclude={data.currentResidents.map((s) => s.uuid)}
  />
{:else if notFound || Number.isNaN(id)}
  <PageHeader title={t('addresses.page.notFound')} {back} />
  <EmptyState
    icon={House}
    title={t('addresses.page.notFound')}
    text={t('addresses.page.notFoundText')}
  >
    {#snippet action()}
      <Button href={resolve('/map')} icon={MapIcon}>{t('map.title')}</Button>
    {/snippet}
  </EmptyState>
{:else if query.isError}
  <PageHeader title={t('addresses.title')} {back} />
  <EmptyState title={errorText(query.error)}>
    {#snippet action()}
      <Button onclick={() => query.refetch()}>{t('ui.retry')}</Button>
    {/snippet}
  </EmptyState>
{:else}
  <div class="loading" aria-busy="true">
    <Skeleton shape="circle" size="var(--s16)" />
    <Skeleton lines={2} width="40%" />
  </div>
{/if}

<style>
  .line,
  .count {
    color: var(--text-2);
  }

  .count {
    margin-top: var(--s1);
    font-size: var(--t-sm);
  }

  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 22rem;
    align-items: start;
    gap: var(--s6);
  }

  .main {
    display: grid;
    gap: var(--s4);
    min-width: 0;
  }

  .side {
    position: sticky;
    top: var(--s6);
    min-width: 0;
  }

  .rows {
    margin: 0;
    padding: 0 0 var(--s1);
    list-style: none;
  }

  .map {
    height: 16rem;
  }

  .where {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s3);
    padding: var(--s3) var(--card-pad) var(--card-pad);
  }

  .lines {
    display: grid;
    min-width: 0;
  }

  .street {
    font-weight: 600;
  }

  .place {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .loading {
    display: flex;
    align-items: center;
    gap: var(--s6);
  }

  @media (width <= 1099px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }

    /* The map first, as the group page's side cards */
    .side {
      position: static;
      order: -1;
    }

    .map {
      height: 12rem;
    }
  }

  @media (width <= 767px) {
    .main :global(.card) {
      margin: 0 calc(-1 * var(--s4));
      border-right: 0;
      border-left: 0;
      border-radius: 0;
    }
  }
</style>
