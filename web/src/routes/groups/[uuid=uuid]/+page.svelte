<!--
  A group (draft 07): a class is families, not a flat list. The children with the parents you
  actually talk to, yours first; birthdays and the group's own dates («Juleavslutning») coming
  up; a note («Bursdager: hele klassen …»); the posts in it (Tidslinje, and «Innlegg» to write
  one); and «Følg», which makes everyone in it close. Groups that are not about children (a
  workplace) open on «Personer». «Vis familier» in GroupSheet overrides that. A person (a
  member, a child or parent, a birthday) opens the quick view (PersonPeek), so the group stays
  open; ⌘/Ctrl-click and «Åpne siden» in it go to the person's page.
  The logo opens large (GroupLogo), to upload or fit one. Who is a child and whose parent comes
  from the backend (domain/groups/families.ts); the words and order from lib/domain/groups.ts.
  Subgroups stand in a card of their own, each with «Ta ut av …»; ⋯ adds one (new, or one
  that is there, SubgroupSheet) or moves this group out of its parent. «Om <gruppe>» shows the
  org number, industry, address (with a small map), website, phone and email when there are
  any; a member's ⋯ changes their role and dates (MembershipSheet); and Bilder shows the photos
  from the posts in it, as on a person's page.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import CalendarPlus from '@lucide/svelte/icons/calendar-plus';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import FolderOutput from '@lucide/svelte/icons/folder-output';
  import FolderTree from '@lucide/svelte/icons/folder-tree';
  import Globe from '@lucide/svelte/icons/globe';
  import Hash from '@lucide/svelte/icons/hash';
  import Landmark from '@lucide/svelte/icons/landmark';
  import ImageIcon from '@lucide/svelte/icons/image';
  import LogOut from '@lucide/svelte/icons/log-out';
  import Mail from '@lucide/svelte/icons/mail';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Phone from '@lucide/svelte/icons/phone';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import Star from '@lucide/svelte/icons/star';
  import StickyNote from '@lucide/svelte/icons/sticky-note';
  import Table2 from '@lucide/svelte/icons/table-2';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import UserPlus from '@lucide/svelte/icons/user-plus';
  import UsersRound from '@lucide/svelte/icons/users-round';
  import type { GroupDate, GroupPerson, GroupRef } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import {
    deleteGroup,
    endMembership,
    followThisGroup,
    groupDirectoryQuery,
    groupGalleryQuery,
    groupPageQuery,
    moveGroup
  } from '#lib/api/queries/groups.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { graphQuery } from '#lib/api/queries/relationships.ts';
  import BrregSheet from '#lib/domain/BrregSheet.svelte';
  import Composer from '#lib/domain/Composer.svelte';
  import ComposerPrompt from '#lib/domain/ComposerPrompt.svelte';
  import FamilyCard from '#lib/domain/FamilyCard.svelte';
  import {
    comingSub,
    comingTitle,
    comingUp,
    pastDates,
    type Coming
  } from '#lib/domain/group-dates.ts';
  import GroupDateSheet from '#lib/domain/GroupDateSheet.svelte';
  import GroupLogo from '#lib/domain/GroupLogo.svelte';
  import GroupSheet from '#lib/domain/GroupSheet.svelte';
  import {
    familyCards,
    findFamilies,
    groupIcon,
    hereText,
    isoToday,
    isYours,
    membersText,
    ORGANISATION_TYPES,
    parentsOf,
    personLine,
    sortPeople,
    typeLabel,
    yoursSince,
    UPCOMING_DAYS
  } from '#lib/domain/groups.ts';
  import MemberRow from '#lib/domain/MemberRow.svelte';
  import MemberSheet from '#lib/domain/MemberSheet.svelte';
  import MembershipSheet from '#lib/domain/MembershipSheet.svelte';
  import PhotoGallery from '#lib/domain/PhotoGallery.svelte';
  import { groupPlaceId } from '#lib/domain/places.ts';
  import SubgroupSheet from '#lib/domain/SubgroupSheet.svelte';
  import { overviewHref } from '#lib/domain/overview.ts';
  import { peekLink } from '#lib/domain/peek.svelte.ts';
  import { fold, fullName, type PickPerson } from '#lib/domain/people.ts';
  import { allowed, deniedText } from '#lib/domain/permissions.ts';
  import type { ComposerStart } from '#lib/domain/posts.ts';
  import RelationSheet from '#lib/domain/RelationSheet.svelte';
  import Timeline from '#lib/domain/Timeline.svelte';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import DateBadge from '#lib/ui/DateBadge.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Fact from '#lib/ui/Fact.svelte';
  import { formatMonthYear } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Input from '#lib/ui/Input.svelte';
  import List from '#lib/ui/List.svelte';
  import MapView from '#lib/ui/MapView.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toolbar from '#lib/ui/Toolbar.svelte';

  const uuid = $derived(page.params.uuid ?? '');
  const query = createQuery(() => groupPageQuery(uuid));
  const follow = createMutation(() => followThisGroup(uuid));
  const remove = createMutation(() => deleteGroup);
  const me = createQuery(() => meQuery());
  const end = createMutation(() => endMembership);
  const move = createMutation(() => moveGroup);
  const gallery = createQuery(() => groupGalleryQuery(uuid));
  const images = $derived(gallery.data?.images ?? []);

  const data = $derived(query.data);
  const group = $derived(data?.group);
  const back = $derived({ href: resolve('/groups'), label: t('groups.title') });
  const notFound = $derived(query.error instanceof ApiError && query.error.status === 404);

  /** «Klasse · Ella går her · Fra august 2024» */
  const line = $derived.by(() => {
    if (!data || !group) return '';
    const members = data.people.filter((p) => isYours(p) && p.member && !p.member.group);
    const since = yoursSince(data);
    return [
      typeLabel(group.type),
      hereText(group.type, members),
      since ? t('groups.page.since', { date: formatMonthYear(since) }) : ''
    ]
      .filter(Boolean)
      .join(' · ');
  });

  // Tabs live in the URL (?tab=); a group about children opens on its families.
  type Tab = 'families' | 'people' | 'timeline' | 'photos' | 'events';
  const tab: Tab = $derived.by(() => {
    const wanted = page.url.searchParams.get('tab');
    if (
      wanted === 'people' ||
      wanted === 'timeline' ||
      wanted === 'photos' ||
      wanted === 'events'
    ) {
      return wanted;
    }
    return data?.families ? 'families' : 'people';
  });
  const tabHref = (to: Tab) => `${resolve('/groups/[uuid=uuid]', { uuid })}?tab=${to}`;

  const cards = $derived(data ? familyCards(data) : []);
  const childrenOf = $derived(data ? parentsOf(data) : new Map<string, string[]>());
  const people = $derived(data ? sortPeople(data.people) : []);
  const coming = $derived(data ? comingUp(data) : []);
  const allComing = $derived(data ? comingUp(data, new Date(), 366, Infinity) : []);
  const past = $derived(data ? pastDates(data) : []);
  const others = $derived(
    data?.others
      .map((u) => data.people.find((p) => p.uuid === u))
      .filter((p): p is GroupPerson => Boolean(p)) ?? []
  );

  const tabs = $derived([
    ...(data?.families
      ? [
          {
            href: tabHref('families'),
            label: t('groups.page.families'),
            count: cards.length,
            current: tab === 'families'
          }
        ]
      : []),
    {
      href: tabHref('people'),
      label: t('groups.page.people'),
      count: people.length,
      current: tab === 'people'
    },
    // Only with posts in it, as on a person's page
    ...(data && (data.post_count > 0 || tab === 'timeline')
      ? [
          {
            href: tabHref('timeline'),
            label: t('timeline.tabs.timeline'),
            count: data.post_count,
            current: tab === 'timeline'
          }
        ]
      : []),
    // Only with photos in its posts, as on a person's page
    ...(images.length > 0 || tab === 'photos'
      ? [
          {
            href: tabHref('photos'),
            label: t('timeline.tabs.photos'),
            count: images.length,
            current: tab === 'photos'
          }
        ]
      : []),
    {
      href: tabHref('events'),
      label: t('groups.page.events'),
      count: allComing.length,
      current: tab === 'events'
    }
  ]);

  // «Søk etter barn eller forelder» and «Søk etter navn»: one box, for the tab that is open.
  let find = $state('');
  let showAll = $state(false);
  $effect(() => {
    void uuid;
    find = '';
    showAll = false;
  });
  const FIRST_CARDS = 12;
  const foundCards = $derived(findFamilies(cards, find));
  const shownCards = $derived(
    showAll || find.trim() ? foundCards : foundCards.slice(0, FIRST_CARDS)
  );
  const foundPeople = $derived.by(() => {
    const words = fold(find.trim()).split(/\s+/).filter(Boolean);
    return people.filter((p) => words.every((w) => fold(fullName(p)).includes(w)));
  });

  const toPerson = (other: string) => resolve('/contacts/[uuid=uuid]', { uuid: other });

  // A post in the group: from «Innlegg», the ⋯ menu or the Tidslinje tab.
  let composing = $state(false);
  let start = $state<ComposerStart>('text');
  /** Files dropped on the timeline, for the new post. */
  let dropped = $state<File[]>([]);
  function compose(at: ComposerStart = 'text', files: File[] = []) {
    start = at;
    dropped = files;
    composing = true;
  }
  /** A post a link pointed to: shown marked. */
  const focusPost = $derived(page.url.searchParams.get('post'));

  // Sheets
  let sheetMode = $state<'edit' | 'note'>('edit');
  let groupOpen = $state(false);
  let logoOpen = $state(false);
  let brregOpen = $state(false);
  let memberOpen = $state(false);
  let memberFamily = $state(false);
  let relationOpen = $state(false);
  let relationChild = $state<GroupPerson | null>(null);
  let dateOpen = $state(false);
  let editing = $state<GroupDate | null>(null);
  let pickWanted = $state(false);
  const graph = createQuery(() => ({ ...graphQuery(), enabled: pickWanted }));
  const pickable: PickPerson[] = $derived(graph.data?.people ?? []);
  let subOpen = $state(false);
  let membershipOpen = $state(false);
  let membershipOf = $state<GroupPerson | null>(null);
  // Every group, for «Legg til undergruppe → Finnes fra før»: loaded when that sheet opens.
  const directory = createQuery(() => ({ ...groupDirectoryQuery(), enabled: subOpen }));
  const parentGroup = $derived(group?.path.at(-1));

  // «Om <gruppe>»: what is known about a company or a club, as on a person's page.
  type ContactLine = {
    icon: typeof Globe;
    label: string;
    href: string;
    text: string;
    external: boolean;
  };
  const contact = $derived.by((): ContactLine[] => {
    if (!group) return [];
    const site = group.website && /^https?:\/\//i.test(group.website) ? group.website : null;
    const lines: ContactLine[] = [];
    if (site) {
      const text = site.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
      lines.push({
        icon: Globe,
        label: t('groups.info.website'),
        href: site,
        text,
        external: true
      });
    }
    if (group.phone) {
      const href = `tel:${group.phone.replace(/[^\d+]/g, '')}`;
      lines.push({
        icon: Phone,
        label: t('groups.info.phone'),
        href,
        text: group.phone,
        external: false
      });
    }
    if (group.email) {
      lines.push({
        icon: Mail,
        label: t('groups.info.email'),
        href: `mailto:${group.email}`,
        text: group.email,
        external: false
      });
    }
    return lines;
  });
  const hasInfo = $derived(
    Boolean(group?.address || group?.org_number || group?.industry || contact.length)
  );
  // «Hent fra Brønnøysund»: a company, an association or a club, or anything with an org number
  const canBrreg = $derived(
    Boolean(group && (ORGANISATION_TYPES.includes(group.type) || group.org_number))
  );
  const brregLabel = $derived(
    group?.org_number ? t('groups.brreg.update') : t('groups.brreg.fetch')
  );
  const onMap = $derived(`${resolve('/map')}?at=${group ? groupPlaceId(group.uuid) : ''}`);
  /** 912345678 as «912 345 678». */
  const orgNumberText = (nr: string) =>
    /^\d{9}$/.test(nr) ? nr.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') : nr;

  function openGroup(mode: 'edit' | 'note') {
    sheetMode = mode;
    groupOpen = true;
  }

  /** A date of the group's own: a new one, or one to change or remove. */
  function openDate(event: GroupDate | null) {
    editing = event;
    dateOpen = true;
  }

  function openMember(family: boolean) {
    pickWanted = true;
    memberFamily = family;
    memberOpen = true;
  }

  function addParent(child: GroupPerson) {
    pickWanted = true;
    relationChild = child;
    relationOpen = true;
  }

  function toggleFollow() {
    if (!group) return;
    const now = !group.is_followed;
    const name = group.name;
    follow.mutate(
      { uuid: group.uuid, follow: now },
      {
        onSuccess: () =>
          toast(t(now ? 'groups.followed' : 'groups.unfollowed', { name }), {
            action: {
              label: t('ui.undo'),
              run: () => follow.mutate({ uuid, follow: !now })
            }
          })
      }
    );
  }

  async function removeGroup() {
    if (!group) return;
    const name = group.name;
    const ok = await confirmDialog({
      title: t('groups.page.deleteConfirm', { name }),
      text: group.children.length
        ? t('groups.deleteWithSubgroupsConfirm', { name, count: group.children.length })
        : t('groups.page.deleteText'),
      confirmLabel: t('groups.page.deleteOk'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: group.uuid },
      {
        onSuccess: () => {
          toast(t('groups.page.deleted', { name }), { tone: 'ok' });
          void goto(resolve('/groups'));
        }
      }
    );
  }

  /**
   * Takes `child` out of `from` and puts it one level up (`to`, null: at the top), with
   * «Angre» back. «Flytt ut av …» moves this group; «Ta ut av …» one of its subgroups.
   */
  function moveOutOf(child: { uuid: string; name: string }, from: GroupRef, to: string | null) {
    move.mutate(
      { uuid: child.uuid, parent: to },
      {
        onSuccess: () =>
          toast(t('groups.sub.movedOut', { name: child.name, parent: from.name }), {
            tone: 'ok',
            action: {
              label: t('ui.undo'),
              run: () => move.mutate({ uuid: child.uuid, parent: from.uuid })
            }
          })
      }
    );
  }

  function moveOut() {
    if (group && parentGroup) moveOutOf(group, parentGroup, group.path.at(-2)?.uuid ?? null);
  }

  function detach(child: GroupRef) {
    if (group) moveOutOf(child, group, parentGroup?.uuid ?? null);
  }

  function editMembership(p: GroupPerson) {
    membershipOf = p;
    membershipOpen = true;
  }

  function memberMenu(p: GroupPerson): MenuItem[] {
    const link = p.member;
    if (!link || !group) return [];
    const groupName = link.group?.name ?? group.name;
    return [
      { label: t('groups.membership.edit'), icon: Pencil, onselect: () => editMembership(p) },
      {
        label: t('groups.endMembership'),
        icon: LogOut,
        onselect: () =>
          end.mutate(
            { linkId: link.link_id, today: isoToday() },
            {
              onSuccess: () =>
                toast(t('groups.page.ended', { name: p.first_name, group: groupName }), {
                  tone: 'ok'
                })
            }
          )
      }
    ];
  }

  const menu: MenuItem[] = $derived([
    { label: t('timeline.composer.title'), icon: PenLine, onselect: () => compose() },
    { label: t('groups.page.edit'), icon: Pencil, onselect: () => openGroup('edit') },
    { label: t('groups.logo.menu'), icon: ImageIcon, onselect: () => (logoOpen = true) },
    ...(canBrreg
      ? [{ label: brregLabel, icon: Landmark, onselect: () => (brregOpen = true) }]
      : []),
    { label: t('groups.addMember'), icon: UserPlus, onselect: () => openMember(false) },
    ...(data?.families
      ? [
          {
            label: t('groups.page.addFamily'),
            icon: UsersRound,
            onselect: () => openMember(true)
          }
        ]
      : []),
    { label: t('groups.page.noteAdd'), icon: StickyNote, onselect: () => openGroup('note') },
    { label: t('groupDates.add'), icon: CalendarPlus, onselect: () => openDate(null) },
    { label: t('groups.sub.add'), icon: FolderTree, onselect: () => (subOpen = true) },
    ...(parentGroup
      ? [
          {
            label: t('groups.sub.moveOut', { name: parentGroup.name }),
            icon: FolderOutput,
            onselect: moveOut
          }
        ]
      : []),
    {
      label: t('people.table.showAsTable'),
      icon: Table2,
      href: overviewHref([
        { type: 'group', uuid, ...(group?.name && { name: group.name }), subgroups: true }
      ])
    },
    { separator: true },
    // Groups do not record who made them: all or nothing (lib/domain/permissions.ts)
    allowed(me.data?.permissions, 'groups.delete')
      ? { label: t('groups.page.delete'), icon: Trash2, danger: true, onselect: removeGroup }
      : { label: t('groups.page.delete'), icon: Trash2, disabled: true, hint: deniedText() }
  ]);
</script>

{#snippet personRow(p: GroupPerson, withMenu: boolean)}
  <MemberRow
    person={p}
    href={toPerson(p.uuid)}
    sub={personLine(p, childrenOf.get(p.uuid))}
    menu={withMenu ? memberMenu(p) : []}
  />
{/snippet}

{#snippet comingRow(c: Coming)}
  {#if c.kind === 'date' && c.event.group}
    <!-- A parent group's date: changed on that group's page -->
    <Row
      title={comingTitle(c)}
      sub={comingSub(c)}
      href={`${resolve('/groups/[uuid=uuid]', { uuid: c.event.group.uuid })}?tab=events`}
    >
      {#snippet start()}<DateBadge date={c.date} />{/snippet}
    </Row>
  {:else if c.kind === 'date'}
    <Row title={comingTitle(c)} sub={comingSub(c)} onclick={() => openDate(c.event)}>
      {#snippet start()}<DateBadge date={c.date} />{/snippet}
    </Row>
  {:else}
    <Row
      title={comingTitle(c)}
      sub={comingSub(c)}
      href={toPerson(c.birthday.person.uuid)}
      onclick={peekLink(c.birthday.person.uuid)}
    >
      {#snippet start()}<DateBadge date={c.date} />{/snippet}
    </Row>
  {/if}
{/snippet}

{#if group && data}
  <PageHeader
    title={group.name}
    {back}
    hero
    eyebrow={group.path.map((g) => g.name).join(' › ') || undefined}
  >
    {#snippet lead()}
      <button
        type="button"
        class="logo"
        aria-label={t('groups.logo.open', { name: group.name })}
        onclick={() => (logoOpen = true)}
      >
        <IconTile icon={groupIcon(group.type)} src={mediaUrl(group.logo)} size="xl" />
      </button>
    {/snippet}
    {#if line}<p class="line">{line}</p>{/if}
    {#if group.description}<p class="desc">{group.description}</p>{/if}
    {#snippet actions()}
      <Button variant="tinted" icon={PenLine} onclick={() => compose()}>
        {t('timeline.composer.button')}
      </Button>
      <Button
        icon={Star}
        pressed={group.is_followed}
        title={t('groups.followHint')}
        onclick={toggleFollow}
      >
        {group.is_followed ? t('groups.following') : t('groups.follow')}
      </Button>
      <Menu label={t('groups.page.more', { name: group.name })} items={menu}>
        {#snippet trigger(props)}
          <IconButton
            icon={Ellipsis}
            label={t('groups.page.more', { name: group.name })}
            {...props}
          />
        {/snippet}
      </Menu>
    {/snippet}
  </PageHeader>

  <div class="tabs"><Tabs label={t('groups.page.tabs')} items={tabs} /></div>

  <div class="layout">
    <div class="main">
      {#if tab === 'families' || tab === 'people'}
        {@const findText = tab === 'families' ? t('groups.page.find') : t('groups.page.findPerson')}
        <Toolbar>
          {#snippet search()}
            <Input
              label={findText}
              hideLabel
              type="search"
              icon={Search}
              placeholder={findText}
              bind:value={find}
            />
          {/snippet}
          {#if tab === 'families'}
            <Button icon={UserPlus} onclick={() => openMember(true)}>
              {t('groups.page.addFamily')}
            </Button>
          {:else}
            <Button icon={UserPlus} onclick={() => openMember(false)}>
              {t('groups.addMember')}
            </Button>
          {/if}
        </Toolbar>
      {/if}

      {#if tab === 'families'}
        {#if cards.length === 0}
          <Card>
            <EmptyState
              icon={UsersRound}
              title={t('groups.page.noMembers')}
              text={t('groups.page.noMembersText')}
            />
          </Card>
        {:else if foundCards.length === 0}
          <Card><EmptyState icon={Search} title={t('groups.page.noMatch', { q: find })} /></Card>
        {:else}
          <div class="fams">
            {#each shownCards as card (card.child.uuid)}
              <FamilyCard {card} hrefFor={toPerson} onaddparent={addParent} />
            {/each}
          </div>
          {#if shownCards.length < foundCards.length}
            <div class="more">
              <Button variant="ghost" iconEnd={ChevronDown} onclick={() => (showAll = true)}>
                {t('groups.page.showAllFamilies', { count: foundCards.length })}
              </Button>
            </div>
          {/if}
        {/if}
        {#if others.length && !find.trim()}
          <Card title={t('groups.page.others')} count={others.length}>
            <ul class="rows">
              {#each others as p (p.uuid)}{@render personRow(p, true)}{/each}
            </ul>
          </Card>
        {/if}
      {:else if tab === 'people'}
        {#if people.length === 0}
          <Card>
            <EmptyState
              icon={UsersRound}
              title={t('groups.page.noMembers')}
              text={t('groups.page.noMembersText')}
            >
              {#snippet action()}
                <Button variant="primary" icon={UserPlus} onclick={() => openMember(false)}>
                  {t('groups.addMember')}
                </Button>
              {/snippet}
            </EmptyState>
          </Card>
        {:else if foundPeople.length === 0}
          <Card><EmptyState icon={Search} title={t('groups.page.noMatch', { q: find })} /></Card>
        {:else}
          <div class="list">
            <Card>
              <ul class="rows" aria-label={t('groups.page.people')}>
                {#each foundPeople as p (p.uuid)}{@render personRow(p, true)}{/each}
              </ul>
              {#snippet footer()}
                <span class="quiet">
                  {membersText(people.filter((p) => p.member).length)}{#if data.former_count}
                    · {t('groups.page.former', { count: data.former_count })}{/if}
                </span>
              {/snippet}
            </Card>
          </div>
        {/if}
      {:else if tab === 'timeline'}
        <Timeline
          group={group.uuid}
          scope="all"
          showScope={false}
          focus={focusPost}
          ondropfiles={(files: File[]) => compose('photos', files)}
        >
          {#snippet composer()}
            <ComposerPrompt
              onopen={compose}
              text={t('timeline.composer.placeholderGroup', { name: group.name })}
            />
          {/snippet}
        </Timeline>
      {:else if tab === 'photos'}
        {#if images.length}
          <PhotoGallery
            {images}
            title={t('timeline.tabs.photos')}
            postHref={(post) => `${tabHref('timeline')}&post=${post}`}
          />
        {:else if gallery.isSuccess}
          <Card><EmptyState title={t('timeline.photosEmpty')} /></Card>
        {/if}
      {:else}
        <Card title={t('groups.page.events')}>
          {#snippet action()}
            <Button size="sm" variant="ghost" icon={CalendarPlus} onclick={() => openDate(null)}>
              {t('groupDates.add')}
            </Button>
          {/snippet}
          {#if allComing.length}
            <List>
              {#each allComing as c (c.key)}{@render comingRow(c)}{/each}
            </List>
          {:else}
            <EmptyState compact title={t('groupDates.none')} text={t('groupDates.noneText')} />
          {/if}
        </Card>
        {#if past.length}
          <Card title={t('groupDates.past')} count={past.length}>
            <List>
              {#each past as c (c.key)}{@render comingRow(c)}{/each}
            </List>
          </Card>
        {/if}
      {/if}
    </div>

    <aside class="side">
      <Card title={t('groups.page.upcoming')}>
        {#snippet action()}
          <IconButton
            icon={CalendarPlus}
            label={t('groupDates.add')}
            size="sm"
            onclick={() => openDate(null)}
          />
        {/snippet}
        {#if coming.length}
          <List>
            {#each coming as c (c.key)}{@render comingRow(c)}{/each}
          </List>
        {:else}
          <p class="empty">{t('groupDates.noUpcoming', { days: UPCOMING_DAYS })}</p>
        {/if}
      </Card>
      <Card title={t('groups.page.note')}>
        {#snippet action()}
          {#if group.notes}
            <Button size="sm" variant="ghost" onclick={() => openGroup('note')}>
              {t('groups.page.noteEdit')}
            </Button>
          {/if}
        {/snippet}
        {#if group.notes}
          <p class="note">{group.notes}</p>
        {:else}
          <button type="button" class="note empty-note" onclick={() => openGroup('note')}>
            <StickyNote />
            <span>
              <b>{t('groups.page.noteAdd')}</b>
              <span>{t('groups.page.noteEmpty')}</span>
            </span>
          </button>
        {/if}
      </Card>
      {#if hasInfo || ORGANISATION_TYPES.includes(group.type)}
        <Card title={t('groups.info.title', { name: group.name })}>
          {#snippet action()}
            {#if hasInfo}
              <IconButton
                icon={Pencil}
                size="sm"
                label={t('groups.page.edit')}
                onclick={() => openGroup('edit')}
              />
            {/if}
          {/snippet}
          {#if hasInfo}
            <div class="facts">
              {#if group.address}
                <Fact icon={MapPin} label={t('groups.info.address')}>
                  {group.address}
                  {#if group.latitude !== null && group.longitude !== null}
                    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved -->
                    <a class="map" href={onMap} title={t('groups.info.map', { name: group.name })}>
                      <MapView
                        markers={[
                          {
                            id: groupPlaceId(group.uuid),
                            lat: group.latitude,
                            lng: group.longitude,
                            label: group.name,
                            text: '',
                            shape: 'dot'
                          }
                        ]}
                        label={t('groups.info.map', { name: group.name })}
                        interactive={false}
                      />
                    </a>
                  {/if}
                </Fact>
              {/if}
              {#if group.org_number}
                <Fact icon={Hash} label={t('groups.info.orgNumber')}>
                  {orgNumberText(group.org_number)}
                </Fact>
              {/if}
              {#if group.industry}
                <Fact icon={groupIcon('company')} label={t('groups.info.industry')}>
                  {group.industry}
                </Fact>
              {/if}
              {#each contact as c (c.href)}
                <Fact icon={c.icon} label={c.label}>
                  <!-- eslint-disable svelte/no-navigation-without-resolve -- tel:, mailto: or another site -->
                  <a
                    class="contact"
                    href={c.href}
                    target={c.external ? '_blank' : undefined}
                    rel={c.external ? 'noopener noreferrer' : undefined}
                  >
                    {c.text}
                  </a>
                  <!-- eslint-enable svelte/no-navigation-without-resolve -->
                </Fact>
              {/each}
            </div>
          {/if}
          {#if !hasInfo || canBrreg}
            <div class="info-actions">
              {#if !hasInfo}
                <button type="button" class="add-info" onclick={() => openGroup('edit')}>
                  <Plus />{t('groups.info.add')}
                </button>
              {/if}
              {#if canBrreg}
                <button type="button" class="add-info" onclick={() => (brregOpen = true)}>
                  <Landmark />{brregLabel}
                </button>
              {/if}
            </div>
          {/if}
        </Card>
      {/if}
      {#if group.children.length}
        <Card title={t('groups.childGroups')} count={group.children.length}>
          {#snippet action()}
            <IconButton
              icon={Plus}
              size="sm"
              label={t('groups.sub.add')}
              onclick={() => (subOpen = true)}
            />
          {/snippet}
          <List>
            {#each group.children as child (child.uuid)}
              <Row
                title={child.name}
                sub={membersText(child.member_count)}
                href={resolve('/groups/[uuid=uuid]', { uuid: child.uuid })}
                compact
              >
                {#snippet start()}
                  <IconTile icon={groupIcon(child.type)} src={mediaUrl(child.logo)} size="sm" />
                {/snippet}
                {#snippet menu()}
                  <Menu
                    label={t('groups.sub.actions', { name: child.name })}
                    items={[
                      {
                        label: t('groups.sub.moveOut', { name: group.name }),
                        icon: FolderOutput,
                        onselect: () => detach(child)
                      }
                    ]}
                  >
                    {#snippet trigger(props)}
                      <IconButton
                        icon={Ellipsis}
                        size="sm"
                        label={t('groups.sub.actions', { name: child.name })}
                        {...props}
                      />
                    {/snippet}
                  </Menu>
                {/snippet}
              </Row>
            {/each}
          </List>
        </Card>
      {/if}
    </aside>
  </div>

  <GroupSheet bind:open={groupOpen} mode={sheetMode} {group} />
  <GroupLogo bind:open={logoOpen} {group} />
  {#if canBrreg}<BrregSheet bind:open={brregOpen} {group} />{/if}
  <SubgroupSheet
    bind:open={subOpen}
    parent={group}
    groups={directory.data?.groups ?? []}
    exclude={[group.uuid, ...group.path.map((g) => g.uuid), ...group.children.map((c) => c.uuid)]}
  />
  {#if membershipOf?.member}
    <MembershipSheet
      bind:open={membershipOpen}
      person={membershipOf}
      group={membershipOf.member.group ?? group}
      link={membershipOf.member}
    />
  {/if}
  <Composer
    bind:open={composing}
    {start}
    group={{ uuid: group.uuid, name: group.name }}
    files={dropped}
  />
  <GroupDateSheet bind:open={dateOpen} group={group.uuid} event={editing} />
  <MemberSheet
    bind:open={memberOpen}
    {group}
    family={memberFamily}
    people={pickable}
    exclude={data.people.filter((p) => p.member).map((p) => p.uuid)}
  />
  {#if relationChild}
    <RelationSheet
      bind:open={relationOpen}
      person={relationChild}
      kind="parent"
      people={pickable}
      exclude={cards
        .find((c) => c.child.uuid === relationChild?.uuid)
        ?.parents.map((p) => p.uuid) ?? []}
    />
  {/if}
{:else if notFound}
  <PageHeader title={t('groups.page.notFound')} {back} />
  <Card>
    <EmptyState
      icon={UsersRound}
      title={t('groups.page.notFound')}
      text={t('groups.page.notFoundText')}
    >
      {#snippet action()}
        <Button href={back.href} icon={UsersRound}>{t('groups.title')}</Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else if query.isError}
  <PageHeader title={t('groups.title')} {back} />
  <Card>
    <EmptyState title={errorText(query.error)}>
      {#snippet action()}
        <Button onclick={() => query.refetch()}>{t('ui.retry')}</Button>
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
  .logo {
    padding: 0;
    border: 0;
    border-radius: var(--radius-xl);
    background: none;
    cursor: pointer;
  }

  .logo:hover {
    opacity: 0.92;
  }

  .line {
    color: var(--text-2);
  }

  .desc {
    max-width: 40rem;
    margin-top: var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .tabs {
    margin: calc(-1 * var(--s2)) 0 var(--s6);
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

  /* Families: as many across as fit with room for a name (three on a wide screen, two beside
     the right column on a laptop), one on a phone */
  .fams {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
    gap: var(--s3);
  }

  .more {
    margin-top: calc(-1 * var(--s1));
  }

  .rows {
    margin: 0;
    padding: 0 0 var(--s1);
    list-style: none;
  }

  .quiet,
  .empty {
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .empty {
    padding: var(--s2) var(--card-pad) var(--card-pad);
  }

  .note {
    margin: var(--s2) var(--card-pad) var(--card-pad);
    padding: var(--s3) var(--s4);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-size: var(--t-sm);
    line-height: var(--leading);
    white-space: pre-line;
  }

  .empty-note {
    display: flex;
    gap: var(--s3);
    width: calc(100% - 2 * var(--card-pad));
    color: var(--text-2);
    text-align: left;
  }

  .empty-note:hover {
    color: var(--text);
  }

  .empty-note b {
    display: block;
    color: var(--primary);
  }

  .empty-note :global(svg) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
    margin-top: calc(var(--s1) / 2);
  }

  .facts {
    display: grid;
    gap: var(--s4);
    padding: var(--s2) var(--card-pad) var(--card-pad);
  }

  .map {
    display: block;
    margin-top: var(--s2);
  }

  .contact {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .info-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    padding: var(--s1) var(--card-pad) var(--card-pad);
  }

  .facts + .info-actions {
    margin-top: calc(-1 * var(--s2));
  }

  .add-info {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    min-height: var(--control-h-sm);
    padding: 0 var(--s3);
    border: var(--hairline) dashed var(--border-strong);
    border-radius: var(--radius-full);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .add-info:hover {
    border-color: var(--primary);
    background: var(--surface-2);
    color: var(--text);
  }

  .add-info :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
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

    /* Coming up and the note before the families, as in the draft */
    .side {
      order: -1;
    }
  }

  @media (width <= 767px) {
    .tabs {
      margin: 0 calc(-1 * var(--s4)) var(--s4);
      padding: 0 var(--s2);
    }

    .fams {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--s2);
    }

    .list :global(.card) {
      margin: 0 calc(-1 * var(--s4));
      border-right: 0;
      border-left: 0;
      border-radius: 0;
    }
  }
</style>
