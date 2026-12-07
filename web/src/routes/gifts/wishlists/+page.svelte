<!--
  Ønskelister: what the family wishes for, then the wishlists kept for others (a nephew's
  list from his mother). A wish can be a shop link, which becomes a product with picture and
  price. «Del» (on the page or on a list) makes a link that shows the lists without a login,
  for grandparents; the links that are shared are listed last, with one tap to copy.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import Copy from '@lucide/svelte/icons/copy';
  import Link from '@lucide/svelte/icons/link';
  import Plus from '@lucide/svelte/icons/plus';
  import Share from '@lucide/svelte/icons/share-2';
  import type { WishlistItem, WishlistShareList } from '#contracts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { familyQuery, sharesQuery, wishlistsQuery } from '#lib/api/queries/gifts.ts';
  import { shareFor, shareUrl } from '#lib/domain/gifts.ts';
  import GiftsNav from '#lib/domain/GiftsNav.svelte';
  import PersonPicker from '#lib/domain/PersonPicker.svelte';
  import type { Picked } from '#lib/domain/people.ts';
  import WishlistCard from '#lib/domain/WishlistCard.svelte';
  import WishlistShareSheet from '#lib/domain/WishlistShareSheet.svelte';
  import WishSheet from '#lib/domain/WishSheet.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { copyText } from '#lib/ui/clipboard.ts';
  import { formatList, formatLongDate } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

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

  // Sharing: a link that exists, or a new one for these people.
  let shareOpen = $state(false);
  let shareEdit = $state<ShareLink | null>(null);
  let sharePeople = $state<string[]>([]);

  function openShare(link: ShareLink | null, people: string[] = []) {
    shareEdit = link;
    sharePeople = people;
    shareOpen = true;
  }

  async function copy(link: ShareLink) {
    if (await copyText(shareUrl(link.token))) toast(t('gifts.sharing.copied'), { tone: 'ok' });
    else toast(t('gifts.sharing.copyFailed'), { tone: 'bad' });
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
    <Button icon={Share} onclick={() => openShare(null)}>{t('gifts.sharing.button')}</Button>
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
          shared={Boolean(shareFor(person.uuid, links))}
          onadd={() => addWish(person)}
          onedit={(wish: WishlistItem) => editWish(person, wish)}
          onshare={() => openShare(shareFor(person.uuid, links) ?? null, [person.uuid])}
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
            shared={Boolean(shareFor(person.uuid, links))}
            onadd={() => addWish(person)}
            onedit={(wish: WishlistItem) => editWish(person, wish)}
            onshare={() => openShare(shareFor(person.uuid, links) ?? null, [person.uuid])}
          />
        {/each}
      </div>
    </section>
  {/if}

  {#if links.length}
    <section class="section">
      <Card title={t('gifts.sharing.links')} icon={Link} flush>
        <List>
          {#each links as link (link.uuid)}
            <Row
              title={formatList(link.contacts.map((c) => c.first_name))}
              sub={t('gifts.sharing.since', { date: formatLongDate(new Date(link.created_at)) })}
            >
              {#snippet end()}
                <IconButton
                  icon={Copy}
                  size="sm"
                  label={t('gifts.sharing.copy')}
                  onclick={() => void copy(link)}
                />
                <Button size="sm" variant="ghost" onclick={() => openShare(link)}>
                  {t('gifts.sharing.change')}
                </Button>
              {/snippet}
            </Row>
          {/each}
        </List>
      </Card>
    </section>
  {/if}
{/if}

<WishSheet
  bind:open={wishOpen}
  person={wishPerson}
  list={listOf.get(wishPerson.uuid) ?? null}
  wish={wishEdit}
/>

<WishlistShareSheet
  bind:open={shareOpen}
  people={[...ours, ...others]}
  share={shareEdit}
  preselect={sharePeople}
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
</style>
