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
  import Pencil from '@lucide/svelte/icons/pencil';
  import Phone from '@lucide/svelte/icons/phone';
  import Star from '@lucide/svelte/icons/star';
  import StickyNote from '@lucide/svelte/icons/sticky-note';
  import UserX from '@lucide/svelte/icons/user-x';
  import Users from '@lucide/svelte/icons/users';
  import type { ContactAddress, ContactField } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { followPerson, profileQuery } from '#lib/api/queries/contacts.ts';
  import FamilySummary from '#lib/domain/FamilySummary.svelte';
  import { groupIcon } from '#lib/domain/groups.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import { contextText, fullName } from '#lib/domain/people.ts';
  import { hasMessage, t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { ageOn, formatAgo, formatLongDate, nextBirthday } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';

  const uuid = $derived(page.params.uuid ?? '');
  const profile = createQuery(() => profileQuery(uuid));
  const follow = createMutation(() => followPerson);

  const data = $derived(profile.data);
  const person = $derived(data?.person);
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
</script>

{#if person && data}
  <PageHeader title={name} {back} hero>
    {#snippet lead()}
      <Avatar {name} src={mediaUrl(person.avatar)} size="xxl" />
    {/snippet}
    {#if line}<p class="line">{line}</p>{/if}
    {#if birthday}<p class="next"><Cake />{birthday}</p>{/if}
    {#snippet actions()}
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
          { label: t('people.profile.edit'), icon: Pencil, href: v1Page },
          { label: t('shell.v1.open'), icon: Link2, href: v1Page }
        ]}
      >
        {#snippet trigger(props)}
          <IconButton icon={Ellipsis} label={t('people.profile.more', { name })} {...props} />
        {/snippet}
      </Menu>
    {/snippet}
  </PageHeader>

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
            <Button size="sm" variant="ghost" href={v1Page} data-sveltekit-reload>
              {t('people.profile.all', { count: data.counts.posts })}
            </Button>
          {/snippet}
          <List>
            {#each data.recent_posts as post (post.uuid)}
              <Row>
                <span class="post">{post.body}</span>
                <span class="post-meta">
                  {[formatAgo(post.post_date), post.author].filter(Boolean).join(' · ')}
                </span>
              </Row>
            {/each}
          </List>
        </Card>
      {/if}

      {#if birthdayText || home || currentGroups.length || data.fields.length || person.notes}
        <Card title={t('people.profile.about', { name: person.first_name })}>
          <List>
            {#if birthdayText}
              <Row title={birthdayText} sub={t('people.profile.birthday')}>
                {#snippet start()}<span class="tile grey"><Cake /></span>{/snippet}
              </Row>
            {/if}
            {#if home}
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
              <Row title={field.value} sub={fieldLabel(field)} href={fieldHref(field)}>
                {#snippet start()}
                  <span class="tile grey">
                    {#if field.type === 'phone'}<Phone />{:else if field.type === 'email'}<Mail
                      />{:else}<Link2 />{/if}
                  </span>
                {/snippet}
              </Row>
            {/each}
          </List>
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
            <Button
              size="sm"
              variant="ghost"
              icon={Network}
              href={v2Path(`/tree?person=${person.uuid}`)}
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

  @media (width <= 1099px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
