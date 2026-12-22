<!--
  «Bor» in «Om»: where the person lives now (a link to the address's page), with a small still
  map that opens Kart, and the
  faces of those who live there too. The rest is behind «Vis mer»: everyone in the household
  by name, other addresses, earlier addresses, and adding one. Husstand and Adresser were two
  cards before (8 December). Without an address it says so, with «Legg til adresse» and the
  closest family's address one click away («Samme adresse som Siv-Anita og Kjetil»); with one,
  the partner and children who have none are offered («Bor også her? + Amalie»), as v1's
  shortcut did (home-hints.ts).
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import { resolve } from '$app/paths';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import House from '@lucide/svelte/icons/house';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import type { ContactAddress, FamilyHome, PersonRef } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { shareAddress } from '#lib/api/queries/contacts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Fact from '#lib/ui/Fact.svelte';
  import { formatMonthYear, parseDay } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import MapView from '#lib/ui/MapView.svelte';
  import Row from '#lib/ui/Row.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { kindOf } from './addresses.ts';
  import { errorText } from './error-text.ts';
  import { homeHints } from './home-hints.ts';
  import { fullName } from './people.ts';
  import { addressPlaceId, pointOf } from './places.ts';

  let {
    person,
    addresses,
    household,
    family = [],
    canEdit = true,
    onaddress
  }: {
    person: { uuid: string; first_name: string };
    /** Current first, as the profile sends them. */
    addresses: readonly ContactAddress[];
    /** Others at the current addresses, each with the address they share. */
    household: readonly (PersonRef & { avatar: string | null; address_id: number })[];
    /** The closest family and where they live (the profile's family_homes). */
    family?: readonly FamilyHome[];
    /** False when the role may not change this person: no shortcuts. */
    canEdit?: boolean;
    /** Opens AddressSheet on an address, or on a new one. */
    onaddress: (start: ContactAddress | 'new') => void;
  } = $props();

  let more = $state(false);

  const current = $derived(addresses.filter((a) => !a.moved_out_at));
  const earlier = $derived(addresses.filter((a) => a.moved_out_at));
  const home = $derived(current.find((a) => a.is_primary) ?? current[0]);
  const others = $derived(current.filter((a) => a !== home));
  // The faces are those at the address shown; someone at another current address (a second
  // home) is listed under «Vis mer» with that address, not under this one.
  const atHome = $derived(household.filter((h) => h.address_id === home?.address_id));
  const whereElse = (id: number) => {
    const at = current.find((a) => a.address_id === id);
    return at && at !== home ? addressText(at) : undefined;
  };
  const point = $derived(home ? pointOf(home) : null);
  const onMap = $derived(
    home ? resolve('/map') + `?at=${addressPlaceId(home.address_id)}` : resolve('/map')
  );
  const toPerson = (uuid: string) => resolve('/contacts/[uuid=uuid]', { uuid });

  const hints = $derived(canEdit ? homeHints(family, Boolean(home)) : { join: [], moveIn: [] });
  const share = createMutation(() => shareAddress);
  /** The shortcut being saved, so only its button spins. */
  let busy = $state<string | null>(null);

  function link(key: string, who: { uuid: string; first_name: string }, id: number, line: string) {
    busy = key;
    share.mutate(
      { uuid: who.uuid, addressId: id },
      {
        onSuccess: () =>
          toast(t('addresses.sameDone', { name: who.first_name, street: line }), { tone: 'ok' }),
        onError: (error) =>
          toast(t('people.edit.failed', { reason: errorText(error) }), { tone: 'bad' }),
        onSettled: () => (busy = null)
      }
    );
  }

  function addressText(a: ContactAddress): string {
    const place = [a.postal_code, a.city].filter(Boolean).join(' ');
    return [a.street, place].filter(Boolean).join(', ');
  }

  function earlierText(a: ContactAddress): string {
    const until = a.moved_out_at ? formatMonthYear(parseDay(a.moved_out_at)) : '';
    return until ? t('people.home.until', { date: until }) : t('people.home.earlier');
  }
</script>

<Fact icon={House} label={t('people.profile.lives')}>
  {#snippet end()}
    <span class="toggle">
      <IconButton
        icon={ChevronDown}
        size="sm"
        label={more ? t('people.home.less') : t('people.home.more')}
        aria-expanded={more}
        onclick={() => (more = !more)}
      />
    </span>
  {/snippet}
  {#if home}
    <a class="address" href={resolve('/addresses/[id=int]', { id: String(home.address_id) })}>
      {addressText(home)}
    </a>
    {#if point}
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
      <a class="map" href={onMap} title={t('map.showOnMap')}>
        <MapView
          markers={[
            {
              id: addressPlaceId(home.address_id),
              ...point,
              label: addressText(home),
              text: '',
              shape: 'dot'
            }
          ]}
          label={t('map.showOnMap')}
          interactive={false}
        />
      </a>
    {/if}
  {:else}
    <div class="quiet">{t('people.home.none')}</div>
    {#if canEdit}
      <div class="hints">
        {#each hints.join as hint (hint.address_id)}
          <button
            type="button"
            class="join"
            disabled={busy !== null}
            onclick={() => link(`join-${hint.address_id}`, person, hint.address_id, hint.line)}
          >
            <Plus class="plus" />
            <span class="text">
              <span class="title">{t('people.home.same', { names: hint.names })}</span>
              <span class="sub">{hint.line}</span>
            </span>
          </button>
        {/each}
        <Button size="sm" variant="ghost" icon={Plus} onclick={() => onaddress('new')}>
          {t('people.edit.addAddress')}
        </Button>
      </div>
    {/if}
  {/if}
  {#if home && hints.moveIn.length}
    <div class="move-in">
      <span class="quiet">{t('people.home.alsoHere')}</span>
      {#each hints.moveIn as other (other.uuid)}
        <Button
          size="sm"
          variant="secondary"
          icon={Plus}
          loading={busy === other.uuid}
          disabled={busy !== null && busy !== other.uuid}
          aria-label={t('people.home.addHere', { name: other.first_name })}
          onclick={() => link(other.uuid, other, home.address_id, addressText(home))}
        >
          {other.first_name}
        </Button>
      {/each}
    </div>
  {/if}
  {#if atHome.length && !more}
    <ul class="faces" aria-label={t('people.profile.livesWith')}>
      {#each atHome as other (other.uuid)}
        <li>
          <a href={resolve('/contacts/[uuid=uuid]', { uuid: other.uuid })} title={fullName(other)}>
            <Avatar name={fullName(other)} src={mediaUrl(other.avatar)} size="sm" />
            <span>{other.first_name}</span>
          </a>
        </li>
      {/each}
    </ul>
  {/if}
  {#if more}
    <div class="more">
      {#if household.length}
        <List label={t('people.profile.livesWith')}>
          {#each household as other (`${other.uuid}-${other.address_id}`)}
            <Row
              title={fullName(other)}
              sub={whereElse(other.address_id)}
              href={toPerson(other.uuid)}
              compact
            >
              {#snippet start()}
                <Avatar name={fullName(other)} src={mediaUrl(other.avatar)} size="sm" />
              {/snippet}
            </Row>
          {/each}
        </List>
      {/if}
      <List label={t('addresses.title')}>
        {#each [...(home ? [home] : []), ...others] as address (address.link_id)}
          <Row
            title={addressText(address)}
            sub={kindOf(address.label) || undefined}
            onclick={() => onaddress(address)}
            compact
          >
            {#snippet end()}<Pencil class="mark" />{/snippet}
          </Row>
        {/each}
        {#each earlier as address (address.link_id)}
          <Row
            title={addressText(address)}
            sub={earlierText(address)}
            onclick={() => onaddress(address)}
            compact
          >
            {#snippet end()}<Pencil class="mark" />{/snippet}
          </Row>
        {/each}
        <Row title={t('people.edit.addAddress')} onclick={() => onaddress('new')} compact>
          {#snippet end()}<Plus class="mark" />{/snippet}
        </Row>
      </List>
    </div>
  {/if}
</Fact>

<style>
  .map {
    display: block;
    margin-top: var(--s2);
  }

  .address {
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--border-strong);
    text-underline-offset: 3px;
  }

  .address:hover {
    color: var(--primary);
    text-decoration-color: currentColor;
  }

  .quiet {
    color: var(--text-3);
  }

  .faces {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s3);
    margin: var(--s2) 0 0;
    padding: 0;
    list-style: none;
  }

  .faces a {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .faces a:hover span {
    color: var(--text);
    text-decoration: underline;
  }

  .hints {
    display: grid;
    justify-items: start;
    gap: var(--s1);
    margin-top: var(--s2);
  }

  .join {
    display: flex;
    align-items: flex-start;
    gap: var(--s2);
    width: 100%;
    padding: var(--s2) var(--s3);
    border: 1px dashed var(--border-strong);
    border-radius: var(--r-md);
    background: none;
    color: inherit;
    text-align: start;
    cursor: pointer;
  }

  .join:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .join:hover:not(:disabled) {
    border-color: var(--primary);
    background: var(--surface-2);
  }

  .join .text {
    display: grid;
  }

  .join .title {
    font-weight: 500;
  }

  .join .sub {
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .join :global(.plus) {
    flex: none;
    width: var(--icon-sm);
    height: var(--icon-sm);
    margin-top: var(--s1);
    color: var(--primary);
  }

  .move-in {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    margin-top: var(--s2);
    font-size: var(--t-sm);
  }

  .more {
    display: grid;
    gap: var(--s2);
    margin: var(--s2) calc(-1 * var(--s3)) 0;
  }

  .toggle :global([aria-expanded='true'] .lucide) {
    rotate: 180deg;
  }

  .more :global(.mark) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
  }
</style>
