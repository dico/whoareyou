<!--
  A person (drafts 02 and 02b). The page adapts to who they are: most people are
  acquaintances, so they get «Slik kjenner dere hverandre» and contact buttons; family gets
  the family card. Which sections exist is decided by the backend (domain/contacts/profile.ts),
  never guessed here, and empty sections are left out.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Cake from '@lucide/svelte/icons/cake';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Handshake from '@lucide/svelte/icons/handshake';
  import House from '@lucide/svelte/icons/house';
  import Link2 from '@lucide/svelte/icons/link-2';
  import Mail from '@lucide/svelte/icons/mail';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import Network from '@lucide/svelte/icons/network';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Phone from '@lucide/svelte/icons/phone';
  import Plus from '@lucide/svelte/icons/plus';
  import Star from '@lucide/svelte/icons/star';
  import StickyNote from '@lucide/svelte/icons/sticky-note';
  import UserX from '@lucide/svelte/icons/user-x';
  import Users from '@lucide/svelte/icons/users';
  import type { ContactAddress, ContactField } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { followPerson, profileQuery } from '#lib/api/queries/contacts.ts';
  import { galleryQuery } from '#lib/api/queries/posts.ts';
  import { graphQuery } from '#lib/api/queries/relationships.ts';
  import AddressSheet from '#lib/domain/AddressSheet.svelte';
  import Composer from '#lib/domain/Composer.svelte';
  import ComposerPrompt from '#lib/domain/ComposerPrompt.svelte';
  import ContactFieldSheet from '#lib/domain/ContactFieldSheet.svelte';
  import FamilySummary from '#lib/domain/FamilySummary.svelte';
  import PersonGifts from '#lib/domain/PersonGifts.svelte';
  import PersonSheet from '#lib/domain/PersonSheet.svelte';
  import type { PickPerson } from '#lib/domain/people.ts';
  import RelationSheet from '#lib/domain/RelationSheet.svelte';
  import Timeline from '#lib/domain/Timeline.svelte';
  import { groupIcon } from '#lib/domain/groups.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import { contextText, fullName } from '#lib/domain/people.ts';
  import { allowed, deniedText } from '#lib/domain/permissions.ts';
  import { addressPlaceId, pointOf } from '#lib/domain/places.ts';
  import type { ComposerStart } from '#lib/domain/posts.ts';
  import { hasMessage, t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { ageOn, formatAgo, formatLongDate, nextBirthday } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import MapView from '#lib/ui/MapView.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Photo from '#lib/ui/Photo.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';

  const uuid = $derived(page.params.uuid ?? '');
  const profile = createQuery(() => profileQuery(uuid));
  const follow = createMutation(() => followPerson);

  const data = $derived(profile.data);
  const person = $derived(data?.person);
  // Changing the person is as the role allows: anyone, only people they added, or nobody
  // (lib/domain/permissions.ts). Addresses and relations are not part of it.
  const me = createQuery(() => meQuery());
  const mayEdit = $derived(allowed(me.data?.permissions, 'contacts.edit', person?.mine));
  const name = $derived(person ? fullName(person) : '');
  const v1Page = $derived(`/contacts/${uuid}`);
  const back = $derived({ href: resolve('/contacts'), label: t('people.title') });
  const notFound = $derived(profile.error instanceof ApiError && profile.error.status === 404);

  const home: ContactAddress | undefined = $derived(
    data?.addresses.find((a) => !a.moved_out_at && a.is_primary) ??
      data?.addresses.find((a) => !a.moved_out_at)
  );

  /** «Forelder til Line · 9 år · Trondheim» */
  const line = $derived.by(() => {
    if (!person) return '';
    const parts = [person.is_self ? t('people.profile.you') : contextText(person.context)];
    if (person.birth_year && !person.deceased_date) {
      parts.push(
        t('people.profile.age', {
          age: ageOn(person.birth_year, person.birth_month, person.birth_day)
        })
      );
    }
    if (person.deceased_date) {
      const died = new Date(person.deceased_date).getFullYear();
      parts.push(person.birth_year ? `${person.birth_year}–${died}` : `† ${died}`);
    }
    if (home?.city) parts.push(home.city);
    return parts.filter(Boolean).join(' · ');
  });

  const birthday = $derived.by(() => {
    if (!person?.birth_day || !person.birth_month || person.deceased_date) return null;
    const next = nextBirthday(person.birth_day, person.birth_month, person.birth_year);
    const age = next.age;
    if (next.inDays === 0)
      return age ? t('people.profile.turnsToday', { age }) : t('people.profile.birthdayToday');
    if (next.inDays === 1)
      return age
        ? t('people.profile.turnsTomorrow', { age })
        : t('people.profile.birthdayTomorrow');
    return age
      ? t('people.profile.turns', { age, days: next.inDays })
      : t('people.profile.birthdayIn', { days: next.inDays });
  });

  const phone = $derived(data?.fields.find((f) => f.type === 'phone'));
  const email = $derived(data?.fields.find((f) => f.type === 'email'));
  const familyRelations = $derived(data?.relations.filter((r) => r.category === 'family') ?? []);
  const currentGroups = $derived(data?.groups.filter((g) => !g.end_date) ?? []);

  function fieldLabel(field: ContactField): string {
    const key = `fieldTypes.${field.type}`;
    return field.label || (hasMessage(key) ? t(key) : field.type);
  }

  function fieldHref(field: ContactField): string | undefined {
    if (!field.protocol) return undefined;
    const value = field.type === 'phone' ? field.value.replace(/\s+/g, '') : field.value;
    return field.protocol.includes(':') ? `${field.protocol}${value}` : value;
  }

  // A small still map under «Bor», when the home address has a position; it opens Kart.
  const homePoint = $derived(home ? pointOf(home) : null);
  const homeOnMap = $derived(
    home ? resolve('/map') + `?at=${addressPlaceId(home.address_id)}` : resolve('/map')
  );

  function addressText(a: ContactAddress): string {
    const place = [a.postal_code, a.city].filter(Boolean).join(' ');
    return [a.street, place].filter(Boolean).join(', ');
  }

  const birthdayText = $derived.by(() => {
    if (!person?.birth_day || !person.birth_month) {
      return person?.birth_year ? String(person.birth_year) : null;
    }
    const date = new Date(person.birth_year ?? 2000, person.birth_month - 1, person.birth_day);
    return formatLongDate(date, Boolean(person.birth_year));
  });

  const toPerson = (other: string) => resolve('/contacts/[uuid]', { uuid: other });

  // Editing: the «Om» card turns its rows into buttons, and each opens its sheet.
  let editing = $state(false);
  let personOpen = $state(false);
  let fieldOpen = $state(false);
  let editField = $state<ContactField | undefined>();
  let addressOpen = $state(false);
  let editAddress = $state<ContactAddress | undefined>();
  let relationOpen = $state(false);
  let relationsWanted = $state(false);

  const currentAddresses = $derived(data?.addresses.filter((a) => !a.moved_out_at) ?? []);

  function openField(field?: ContactField) {
    editField = field;
    fieldOpen = true;
  }

  function openAddress(address?: ContactAddress) {
    editAddress = address;
    addressOpen = true;
  }

  function openRelation() {
    relationsWanted = true;
    relationOpen = true;
  }

  // Who can be picked as a relative: everyone, yourself included. Loaded on first use.
  const graph = createQuery(() => ({ ...graphQuery(), enabled: relationsWanted }));
  const pickable: PickPerson[] = $derived(graph.data?.people ?? []);
  // Tabs (draft 02): only those with something in them. The tab is in the URL (?tab=).
  const gallery = createQuery(() => galleryQuery(uuid));
  const images = $derived(gallery.data?.images ?? []);
  type Tab = 'overview' | 'timeline' | 'photos';
  const tab: Tab = $derived.by(() => {
    const wanted = page.url.searchParams.get('tab');
    return wanted === 'timeline' || wanted === 'photos' ? wanted : 'overview';
  });
  const tabHref = (to: Tab) =>
    resolve('/contacts/[uuid]', { uuid }) + (to === 'overview' ? '' : `?tab=${to}`);
  type TabLink = { href: string; label: string; count?: number; current: boolean };
  const tabs: TabLink[] = $derived.by(() => {
    if (!data) return [];
    const items: TabLink[] = [
      { href: tabHref('overview'), label: t('timeline.tabs.overview'), current: tab === 'overview' }
    ];
    if (data.counts.posts > 0 || tab === 'timeline') {
      items.push({
        href: tabHref('timeline'),
        label: t('timeline.tabs.timeline'),
        count: data.counts.posts,
        current: tab === 'timeline'
      });
    }
    if (images.length > 0 || tab === 'photos') {
      items.push({
        href: tabHref('photos'),
        label: t('timeline.tabs.photos'),
        count: images.length,
        current: tab === 'photos'
      });
    }
    return items;
  });

  // A post about them: from «Innlegg», the ⋯ menu or the Tidslinje tab.
  let composing = $state(false);
  let start = $state<ComposerStart>('text');
  function compose(at: ComposerStart = 'text') {
    start = at;
    composing = true;
  }

  const PARTNER_TYPES = ['spouse', 'partner', 'cohabitant', 'boyfriend_girlfriend'];
  const partners: PickPerson[] = $derived(
    data?.relations.filter((r) => PARTNER_TYPES.includes(r.type)).map((r) => r.person) ?? []
  );
</script>

{#if person && data}
  <PageHeader title={name} {back} hero>
    {#snippet lead()}
      <Avatar {name} src={mediaUrl(person.avatar)} size="xxl" />
    {/snippet}
    {#if line}<p class="line">{line}</p>{/if}
    {#if birthday}<p class="next"><Cake />{birthday}</p>{/if}
    {#snippet actions()}
      {#if person.family || person.is_self}
        <Button variant="tinted" icon={PenLine} onclick={() => compose()}>
          {t('timeline.composer.button')}
        </Button>
      {/if}
      {#if !person.family && !person.is_self}
        {#if phone}
          <Button href={fieldHref(phone)} icon={Phone}>{t('people.profile.call')}</Button>
          <Button href={`sms:${phone.value.replace(/\s+/g, '')}`} icon={MessageCircle}>
            {t('people.profile.sms')}
          </Button>
        {:else if email}
          <Button href={fieldHref(email)} icon={Mail}>{t('people.profile.email')}</Button>
        {/if}
        <Button
          icon={Star}
          pressed={person.is_favorite}
          onclick={() => follow.mutate({ uuid: person.uuid, follow: !person.is_favorite })}
        >
          {person.is_favorite ? t('people.profile.following') : t('people.profile.follow')}
        </Button>
      {/if}
      <Menu
        label={t('people.profile.more', { name })}
        items={[
          { label: t('timeline.composer.title'), icon: PenLine, onselect: () => compose() },
          mayEdit
            ? { label: t('people.profile.edit'), icon: Pencil, onselect: () => (personOpen = true) }
            : { label: t('people.profile.edit'), icon: Pencil, disabled: true, hint: deniedText() },
          mayEdit
            ? { label: t('people.edit.addField'), icon: Phone, onselect: () => openField() }
            : { label: t('people.edit.addField'), icon: Phone, disabled: true, hint: deniedText() },
          { label: t('people.edit.addAddress'), icon: House, onselect: () => openAddress() },
          { label: t('people.relation.add'), icon: Users, onselect: openRelation },
          { separator: true },
          { label: t('shell.v1.open'), icon: Link2, href: v1Page }
        ]}
      >
        {#snippet trigger(props)}
          <IconButton icon={Ellipsis} label={t('people.profile.more', { name })} {...props} />
        {/snippet}
      </Menu>
    {/snippet}
  </PageHeader>

  {#if tabs.length > 1}
    <div class="tabs">
      <Tabs items={tabs} label={t('timeline.tabs.label', { name })} />
    </div>
  {/if}

  {#if tab === 'timeline'}
    <div class="tab-body">
      <Timeline contact={person.uuid} scope="all" showScope={false}>
        {#snippet composer()}
          <ComposerPrompt
            onopen={compose}
            text={t('timeline.composer.titleAbout', { name: person.first_name })}
          />
        {/snippet}
      </Timeline>
    </div>
  {:else if tab === 'photos'}
    {#if images.length}
      <ul class="gallery">
        {#each images as image (image.file_path)}
          <li>
            <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a photo file -->
            <a href={mediaUrl(image.file_path)} target="_blank" rel="noopener">
              <Photo
                src={mediaUrl(image.thumbnail_path ?? image.file_path)}
                alt={image.post_body ? image.post_body.slice(0, 120) : ''}
                ratio="1 / 1"
              />
            </a>
          </li>
        {/each}
      </ul>
    {:else if gallery.isSuccess}
      <EmptyState title={t('timeline.photosEmpty')} />
    {/if}
  {:else}
    <div class="layout">
      <div class="main">
        {#if data.sections.how_we_know}
          <Card title={t('people.profile.howWeKnow')}>
            {#if currentGroups.length}
              <List>
                {#each currentGroups as group (group.link_id)}
                  {@const Icon = groupIcon(group.company_type)}
                  <Row
                    title={group.company_name}
                    sub={group.title ?? undefined}
                    href={v2Path(`/groups/${group.company_uuid}`)}
                  >
                    {#snippet start()}<span class="tile"><Icon /></span>{/snippet}
                  </Row>
                {/each}
              </List>
            {/if}
            {#if person.how_we_met}
              <p class="met"><Handshake />{person.how_we_met}</p>
            {/if}
          </Card>
        {/if}

        {#if data.sections.timeline}
          <Card
            title={person.family || person.is_self
              ? t('people.profile.recent')
              : t('people.profile.mentioned')}
            count={data.counts.posts}
          >
            {#snippet action()}
              <Button size="sm" variant="ghost" href={tabHref('timeline')}>
                {t('people.profile.all', { count: data.counts.posts })}
              </Button>
            {/snippet}
            <List>
              {#each data.recent_posts as post (post.uuid)}
                <Row href={tabHref('timeline')}>
                  <span class="post">{post.body}</span>
                  <span class="post-meta">
                    {[formatAgo(post.post_date), post.author].filter(Boolean).join(' · ')}
                  </span>
                </Row>
              {/each}
            </List>
          </Card>
        {/if}

        {#if data.sections.gifts}
          <PersonGifts {uuid} />
        {/if}

        {#if editing || birthdayText || home || currentGroups.length || data.fields.length || person.notes}
          <Card title={t('people.profile.about', { name: person.first_name })}>
            {#snippet action()}
              <Button
                size="sm"
                variant="ghost"
                icon={editing ? undefined : Pencil}
                pressed={editing}
                disabled={!mayEdit && !editing}
                title={mayEdit ? undefined : deniedText()}
                onclick={() => (editing = !editing)}
              >
                {editing ? t('people.edit.done') : t('people.edit.edit')}
              </Button>
            {/snippet}
            <List>
              {#if birthdayText || editing}
                <Row
                  title={birthdayText ?? t('people.edit.birthday')}
                  sub={birthdayText ? t('people.profile.birthday') : undefined}
                  onclick={editing ? () => (personOpen = true) : undefined}
                >
                  {#snippet start()}<span class="tile grey"><Cake /></span>{/snippet}
                  {#snippet end()}{#if editing}<Pencil class="edit-mark" />{/if}{/snippet}
                </Row>
              {/if}
              {#if editing}
                {#each currentAddresses as address (address.address_id)}
                  <Row
                    title={addressText(address)}
                    sub={t('people.profile.lives')}
                    onclick={() => openAddress(address)}
                  >
                    {#snippet start()}<span class="tile grey"><House /></span>{/snippet}
                    {#snippet end()}<Pencil class="edit-mark" />{/snippet}
                  </Row>
                {/each}
              {:else if home}
                <Row title={addressText(home)} sub={t('people.profile.lives')}>
                  {#snippet start()}<span class="tile grey"><House /></span>{/snippet}
                </Row>
              {/if}
              {#if !data.sections.how_we_know}
                {#each currentGroups as group (group.link_id)}
                  {@const Icon = groupIcon(group.company_type)}
                  <Row
                    title={group.company_name}
                    sub={group.title ?? undefined}
                    href={v2Path(`/groups/${group.company_uuid}`)}
                  >
                    {#snippet start()}<span class="tile grey"><Icon /></span>{/snippet}
                  </Row>
                {/each}
              {/if}
              {#each data.fields as field (field.id)}
                <Row
                  title={field.value}
                  sub={fieldLabel(field)}
                  href={editing ? undefined : fieldHref(field)}
                  onclick={editing ? () => openField(field) : undefined}
                >
                  {#snippet start()}
                    <span class="tile grey">
                      {#if field.type === 'phone'}<Phone />{:else if field.type === 'email'}<Mail
                        />{:else}<Link2 />{/if}
                    </span>
                  {/snippet}
                  {#snippet end()}{#if editing}<Pencil class="edit-mark" />{/if}{/snippet}
                </Row>
              {/each}
              {#if editing}
                <Row title={t('people.edit.addField')} onclick={() => openField()}>
                  {#snippet start()}<span class="tile"><Plus /></span>{/snippet}
                </Row>
                <Row title={t('people.edit.addAddress')} onclick={() => openAddress()}>
                  {#snippet start()}<span class="tile"><Plus /></span>{/snippet}
                </Row>
                <Row title={t('people.profile.edit')} onclick={() => (personOpen = true)}>
                  {#snippet start()}<span class="tile"><Pencil /></span>{/snippet}
                </Row>
              {/if}
            </List>
            {#if home && homePoint && !editing}
              <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
              <a class="mini-map" href={homeOnMap} title={t('map.showOnMap')}>
                <MapView
                  markers={[
                    {
                      id: addressPlaceId(home.address_id),
                      ...homePoint,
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
            {#if person.notes}
              <div class="note">
                <StickyNote />
                <p>{person.notes}</p>
              </div>
            {/if}
          </Card>
        {/if}
      </div>

      <aside class="side">
        {#if data.sections.family}
          <Card title={t('people.profile.family')} count={familyRelations.length}>
            {#snippet action()}
              <IconButton
                icon={Plus}
                label={t('people.relation.add')}
                size="sm"
                variant="ghost"
                onclick={openRelation}
              />
              <Button
                size="sm"
                variant="ghost"
                icon={Network}
                href={resolve('/tree') + `?person=${person.uuid}`}
              >
                {t('people.tree')}
              </Button>
            {/snippet}
            <FamilySummary relations={familyRelations} hrefFor={toPerson} />
          </Card>
        {/if}
        {#if data.household.length}
          <Card title={t('people.profile.livesWith')}>
            <List>
              {#each data.household as other (other.uuid)}
                <Row title={fullName(other)} href={toPerson(other.uuid)} compact>
                  {#snippet start()}
                    <Avatar name={fullName(other)} src={mediaUrl(other.avatar)} size="sm" />
                  {/snippet}
                </Row>
              {/each}
            </List>
          </Card>
        {/if}
      </aside>
    </div>
  {/if}
  <PersonSheet bind:open={personOpen} {person} />
  <Composer bind:open={composing} {start} about={person} />
  <ContactFieldSheet bind:open={fieldOpen} uuid={person.uuid} field={editField} />
  <AddressSheet
    bind:open={addressOpen}
    {person}
    address={editAddress}
    shared={data.household.length > 0}
  />
  <RelationSheet
    bind:open={relationOpen}
    {person}
    people={pickable}
    {partners}
    exclude={data.relations.map((r) => r.person.uuid)}
  />
{:else if notFound}
  <PageHeader title={t('people.profile.notFound')} {back} />
  <Card>
    <EmptyState
      icon={UserX}
      title={t('people.profile.notFound')}
      text={t('people.profile.notFoundText')}
    >
      {#snippet action()}<Button href={back.href} icon={Users}>
          {t('people.title')}
        </Button>{/snippet}
    </EmptyState>
  </Card>
{:else if profile.isError}
  <PageHeader title={t('people.title')} {back} />
  <Card>
    <EmptyState title={t('ui.failed', { message: profile.error.message })}>
      {#snippet action()}
        <Button onclick={() => profile.refetch()}>{t('ui.retry')}</Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else}
  <div class="loading" aria-busy="true">
    <Skeleton shape="circle" size="var(--s16)" />
    <Skeleton lines={2} width="40%" />
  </div>
{/if}

<style>
  .line {
    color: var(--text-2);
  }

  .next {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    margin-top: var(--s3);
    padding: var(--s1) var(--s3) var(--s1) var(--s2);
    border-radius: var(--radius-full);
    background: var(--accent-subtle);
    color: var(--accent);
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .next :global(svg),
  .met :global(svg),
  .note :global(svg),
  .tile :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    flex-shrink: 0;
  }

  .layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 20rem;
    align-items: start;
    gap: var(--s6);
  }

  .main,
  .side {
    display: grid;
    gap: var(--s4);
    min-width: 0;
  }

  .tile {
    display: grid;
    place-items: center;
    width: var(--control-h-sm);
    height: var(--control-h-sm);
    border-radius: var(--radius-md);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .tile.grey {
    background: var(--surface-2);
    color: var(--text-2);
  }

  :global(.edit-mark) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
  }

  .mini-map {
    display: block;
    margin: var(--s1) var(--card-pad) var(--s3);
  }

  .met,
  .note {
    display: flex;
    gap: var(--s3);
    padding: var(--s3) var(--card-pad) var(--card-pad);
    color: var(--text-2);
    white-space: pre-line;
  }

  .met :global(svg),
  .note :global(svg) {
    margin-top: var(--s1);
  }

  .post {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .post-meta {
    display: block;
    margin-top: var(--s1);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .loading {
    display: flex;
    align-items: center;
    gap: var(--s6);
  }

  .tabs {
    margin-bottom: var(--s6);
  }

  .tab-body {
    max-width: 42rem;
  }

  .gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .gallery a {
    display: block;
    overflow: hidden;
    border-radius: var(--radius-md);
  }

  .gallery a:hover {
    opacity: 0.9;
  }

  @media (width <= 1099px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (width <= 767px) {
    .tabs {
      margin: 0 calc(-1 * var(--s4)) var(--s4);
      padding: 0 var(--s2);
    }

    .gallery {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--s1);
    }
  }
</style>
