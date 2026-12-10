<!--
  Ønskelister: what the family wishes for, then the wishlists kept for others (a nephew's
  list from his mother), in one column as wide as the page. A wish can be a shop link, which
  becomes a product with picture and price. «Del» (on the page or on a list) makes a link
  that shows the lists without a login, for grandparents; how many links there are stands on
  «Del», and the links themselves (copy, change, stop) are in its sheet. A press on a wish
  opens it in a panel (WishPeek), with its product and everything to change on the wish.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import Plus from '@lucide/svelte/icons/plus';
  import Share from '@lucide/svelte/icons/share-2';
  import type { WishlistItem, WishlistShareList } from '#contracts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { familyQuery, sharesQuery, wishlistsQuery } from '#lib/api/queries/gifts.ts';
  import { shareFor } from '#lib/domain/gifts.ts';
  import GiftsNav from '#lib/domain/GiftsNav.svelte';
  import PersonPicker from '#lib/domain/PersonPicker.svelte';
  import type { Picked } from '#lib/domain/people.ts';
  import WishlistCard from '#lib/domain/WishlistCard.svelte';
  import WishlistShareSheet from '#lib/domain/WishlistShareSheet.svelte';
  import WishPeek, { type WishAt } from '#lib/domain/WishPeek.svelte';
  import WishSheet from '#lib/domain/WishSheet.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';

  type Person = {
    uuid: string;
    first_name: string;
    last_name: string | null;
    avatar: string | null;
  };

  type ShareLink = WishlistShareList['shares'][number];

  const family = createQuery(() => familyQuery());
  const lists = createQuery(() => wishlistsQuery());
  const shares = createQuery(() => sharesQuery());
  const links = $derived(shares.data?.shares ?? []);

  /** Each person's own list: the default one, or the first. */
  const listOf = $derived.by(() => {
    // A plain map built for each change, not state.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const map = new Map<string, string>();
    for (const w of lists.data?.wishlists ?? []) {
      if (!map.has(w.contact_uuid) || w.is_default) map.set(w.contact_uuid, w.uuid);
    }
    return map;
  });

  const ours = $derived(
    (family.data?.members ?? []).flatMap((m): Person[] =>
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
  const others = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const seen = new Set(ours.map((p) => p.uuid));
    const list: Person[] = [];
    for (const w of lists.data?.wishlists ?? []) {
      if (seen.has(w.contact_uuid)) continue;
      seen.add(w.contact_uuid);
      list.push({
        uuid: w.contact_uuid,
        first_name: w.first_name,
        last_name: w.last_name,
        avatar: null
      });
    }
    return list.sort((a, b) => a.first_name.localeCompare(b.first_name, 'nb'));
  });

  // The sheets: a new wish, or picking whose new list it is; and the panel with a wish.
  let wishOpen = $state(false);
  let wishPerson = $state<Person>({ uuid: '', first_name: '', last_name: null, avatar: null });
  let peeked = $state<WishAt | null>(null);
  let pickOpen = $state(false);
  let picked = $state<Picked | null>(null);

  const directory = createQuery(() => ({ ...directoryQuery(), enabled: pickOpen }));

  function addWish(person: Person) {
    wishPerson = person;
    wishOpen = true;
  }
  function openWish(person: Person, wish: WishlistItem, bought: boolean) {
    const list = listOf.get(person.uuid);
    if (list) peeked = { list, bought, person, wish };
  }

  // Sharing: a link that exists, or a new one for these people.
  let shareOpen = $state(false);
  let shareEdit = $state<ShareLink | null>(null);
  let sharePeople = $state<string[]>([]);

  function openShare(link: ShareLink | null, people: string[] = []) {
    shareEdit = link;
    sharePeople = people;
    shareOpen = true;
  }

  $effect(() => {
    if (!picked) return;
    const choice = picked;
    picked = null;
    if ('person' in choice) addWish(choice.person);
  });
</script>

<GiftsNav current="wishlists" />
<PageHeader title={t('gifts.wishlists')} phoneTitle={t('gifts.title')} showOnPhone>
  {#snippet actions()}
    <Button icon={Share} badge={links.length || undefined} onclick={() => openShare(null)}>
      {t('gifts.sharing.button')}
    </Button>
    <Button icon={Plus} onclick={() => (pickOpen = true)}>{t('gifts.plan.newList')}</Button>
  {/snippet}
</PageHeader>

{#if !family.data || !lists.data}
  <Skeleton lines={6} />
{:else}
  {@render section(t('gifts.plan.ourWishes'), ours)}
  {#if others.length}
    {@render section(t('gifts.plan.otherWishes'), others)}
  {/if}
{/if}

{#snippet section(title: string, people: Person[])}
  <section class="section">
    <h2>{title}</h2>
    <div class="grid">
      {#each people as person (person.uuid)}
        <WishlistCard
          {person}
          list={listOf.get(person.uuid) ?? null}
          shared={Boolean(shareFor(person.uuid, links))}
          current={peeked?.person.uuid === person.uuid ? peeked.wish.id : null}
          onadd={() => addWish(person)}
          onopen={(wish: WishlistItem, bought: boolean) => openWish(person, wish, bought)}
          onshare={() => openShare(shareFor(person.uuid, links) ?? null, [person.uuid])}
        />
      {/each}
    </div>
  </section>
{/snippet}

<WishSheet bind:open={wishOpen} person={wishPerson} list={listOf.get(wishPerson.uuid) ?? null} />

<WishPeek bind:at={peeked} />

<WishlistShareSheet
  bind:open={shareOpen}
  people={[...ours, ...others]}
  share={shareEdit}
  {links}
  preselect={sharePeople}
/>

<Sheet bind:open={pickOpen} title={t('gifts.plan.newList')}>
  <PersonPicker
    label={t('gifts.plan.listFor')}
    people={directory.data?.people ?? []}
    exclude={[...listOf.keys()]}
    allowNew={false}
    bind:value={picked}
    autofocus
  />
</Sheet>

<style>
  .section + .section {
    margin-top: var(--s6);
  }

  h2 {
    margin-bottom: var(--s3);
    font-size: var(--t-lg);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  /* One column, a list going down, as wide as the page (the owner's notes, 8 Dec). */
  .grid {
    display: grid;
    gap: var(--s4);
  }
</style>
