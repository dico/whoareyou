<!--
  «Bor» in «Om»: where the person lives now (a link to the address's page), with a small still
  map that opens Kart, and the
  faces of those who live there too. The rest is behind «Vis mer»: everyone in the household
  by name, other addresses, earlier addresses, and adding one. Husstand and Adresser were two
  cards before (8 December).
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import House from '@lucide/svelte/icons/house';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import type { ContactAddress, PersonRef } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Fact from '#lib/ui/Fact.svelte';
  import { formatMonthYear } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import MapView from '#lib/ui/MapView.svelte';
  import Row from '#lib/ui/Row.svelte';
  import { fullName } from './people.ts';
  import { addressPlaceId, pointOf } from './places.ts';

  let {
    addresses,
    household,
    onaddress
  }: {
    /** Current first, as the profile sends them. */
    addresses: readonly ContactAddress[];
    household: readonly (PersonRef & { avatar: string | null })[];
    /** Opens AddressSheet: an address to change, or none for a new one. */
    onaddress: (address?: ContactAddress) => void;
  } = $props();

  let more = $state(false);

  const current = $derived(addresses.filter((a) => !a.moved_out_at));
  const earlier = $derived(addresses.filter((a) => a.moved_out_at));
  const home = $derived(current.find((a) => a.is_primary) ?? current[0]);
  const others = $derived(current.filter((a) => a !== home));
  const point = $derived(home ? pointOf(home) : null);
  const onMap = $derived(
    home ? resolve('/map') + `?at=${addressPlaceId(home.address_id)}` : resolve('/map')
  );
  const toPerson = (uuid: string) => resolve('/contacts/[uuid=uuid]', { uuid });

  function addressText(a: ContactAddress): string {
    const place = [a.postal_code, a.city].filter(Boolean).join(' ');
    return [a.street, place].filter(Boolean).join(', ');
  }

  function earlierText(a: ContactAddress): string {
    const until = a.moved_out_at ? formatMonthYear(new Date(a.moved_out_at)) : '';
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
  {/if}
  {#if household.length && !more}
    <ul class="faces" aria-label={t('people.profile.livesWith')}>
      {#each household as other (other.uuid)}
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
          {#each household as other (other.uuid)}
            <Row title={fullName(other)} href={toPerson(other.uuid)} compact>
              {#snippet start()}
                <Avatar name={fullName(other)} src={mediaUrl(other.avatar)} size="sm" />
              {/snippet}
            </Row>
          {/each}
        </List>
      {/if}
      <List label={t('addresses.title')}>
        {#each [...(home ? [home] : []), ...others] as address (address.address_id)}
          <Row
            title={addressText(address)}
            sub={address.label ?? undefined}
            onclick={() => onaddress(address)}
            compact
          >
            {#snippet end()}<Pencil class="mark" />{/snippet}
          </Row>
        {/each}
        {#each earlier as address (address.address_id)}
          <Row
            title={addressText(address)}
            sub={earlierText(address)}
            onclick={() => onaddress(address)}
            compact
          >
            {#snippet end()}<Pencil class="mark" />{/snippet}
          </Row>
        {/each}
        <Row title={t('people.edit.addAddress')} onclick={() => onaddress()} compact>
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
