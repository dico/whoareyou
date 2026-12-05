<!--
  Ønskelister: what the family wishes for, then the wishlists kept for others (a nephew's
  list from his mother). A wish can be a shop link, which becomes a product with picture and
  price. Sharing a list by link is still done in v1 (open item).
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import Plus from '@lucide/svelte/icons/plus';
  import type { WishlistItem } from '#contracts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { familyQuery, wishlistsQuery } from '#lib/api/queries/gifts.ts';
  import GiftsNav from '#lib/domain/GiftsNav.svelte';
  import PersonPicker from '#lib/domain/PersonPicker.svelte';
  import type { Picked } from '#lib/domain/people.ts';
  import V1Link from '#lib/domain/V1Link.svelte';
  import WishlistCard from '#lib/domain/WishlistCard.svelte';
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

  const family = createQuery(() => familyQuery());
  const lists = createQuery(() => wishlistsQuery());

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

  // The sheets: a wish, or picking whose new list it is.
  let wishOpen = $state(false);
  let wishPerson = $state<Person>({ uuid: '', first_name: '', last_name: null, avatar: null });
  let wishEdit = $state<WishlistItem | null>(null);
  let pickOpen = $state(false);
  let picked = $state<Picked | null>(null);

  const directory = createQuery(() => ({ ...directoryQuery(), enabled: pickOpen }));

  function addWish(person: Person) {
    wishPerson = person;
    wishEdit = null;
    wishOpen = true;
  }
  function editWish(person: Person, wish: WishlistItem) {
    wishPerson = person;
    wishEdit = wish;
    wishOpen = true;
  }

  $effect(() => {
    if (!picked) return;
    const choice = picked;
    picked = null;
    if ('person' in choice) addWish(choice.person);
  });
</script>

<PageHeader
  eyebrow={t('gifts.title')}
  title={t('gifts.wishlists')}
  phoneTitle={t('gifts.title')}
  showOnPhone
>
  {#snippet actions()}
    <Button icon={Plus} onclick={() => (pickOpen = true)}>{t('gifts.plan.newList')}</Button>
  {/snippet}
</PageHeader>

<GiftsNav current="wishlists" />

{#if !family.data || !lists.data}
  <Skeleton lines={6} />
{:else}
  <section class="section">
    <h2>{t('gifts.plan.ourWishes')}</h2>
    <div class="grid">
      {#each ours as person (person.uuid)}
        <WishlistCard
          {person}
          list={listOf.get(person.uuid) ?? null}
          onadd={() => addWish(person)}
          onedit={(wish: WishlistItem) => editWish(person, wish)}
        />
      {/each}
    </div>
  </section>

  {#if others.length}
    <section class="section">
      <h2>{t('gifts.plan.otherWishes')}</h2>
      <div class="grid">
        {#each others as person (person.uuid)}
          <WishlistCard
            {person}
            list={listOf.get(person.uuid) ?? null}
            onadd={() => addWish(person)}
            onedit={(wish: WishlistItem) => editWish(person, wish)}
          />
        {/each}
      </div>
    </section>
  {/if}

  <div class="v1">
    <V1Link path="/gifts/wishlists" label={t('gifts.plan.shareInV1')} />
  </div>
{/if}

<WishSheet
  bind:open={wishOpen}
  person={wishPerson}
  list={listOf.get(wishPerson.uuid) ?? null}
  wish={wishEdit}
/>

<Sheet bind:open={pickOpen} title={t('gifts.plan.newList')}>
  <PersonPicker
    label={t('gifts.plan.listFor')}
    people={directory.data?.people ?? []}
    exclude={[...listOf.keys()]}
    allowNew={false}
    bind:value={picked}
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

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
    gap: var(--s4);
    align-items: start;
  }

  .v1 {
    margin-top: var(--s6);
  }
</style>
