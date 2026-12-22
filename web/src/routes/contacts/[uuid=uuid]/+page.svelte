<!--
  A person (draft 02, reworked after the owner's feedback on 8 December). The timeline is the
  page, as in v1: «Skriv noe om …» and their posts, with their life events as milestones.
  Beside it on a computer is a column that scrolls with the page (no scroll of its own, as
  wide as you drag it): «Om» with the facts and Kontaktinfo, Familie, and Gaver when gifts
  matter for them. On a phone and a tablet it is one column with the tabs Tidslinje, Om and
  Bilder. Bilder is there only when their posts have photos. Life events, reminders, labels
  and the rest are added from the ⋯ menu; a reminder shows only while it is active. Which
  sections have something is decided by the backend (domain/contacts/profile.ts).
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import { MediaQuery } from 'svelte/reactivity';
  import { innerHeight } from 'svelte/reactivity/window';
  import Bell from '@lucide/svelte/icons/bell';
  import BellRing from '@lucide/svelte/icons/bell-ring';
  import Cake from '@lucide/svelte/icons/cake';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import House from '@lucide/svelte/icons/house';
  import ImageIcon from '@lucide/svelte/icons/image';
  import Lock from '@lucide/svelte/icons/lock';
  import Mail from '@lucide/svelte/icons/mail';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import Milestone from '@lucide/svelte/icons/milestone';
  import Network from '@lucide/svelte/icons/network';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Phone from '@lucide/svelte/icons/phone';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import Star from '@lucide/svelte/icons/star';
  import PanelRightClose from '@lucide/svelte/icons/panel-right-close';
  import PanelRightOpen from '@lucide/svelte/icons/panel-right-open';
  import TagIcon from '@lucide/svelte/icons/tag';
  import Trash from '@lucide/svelte/icons/trash-2';
  import UserX from '@lucide/svelte/icons/user-x';
  import Users from '@lucide/svelte/icons/users';
  import UsersRound from '@lucide/svelte/icons/users-round';
  import type {
    ContactAddress,
    ContactField,
    ContactGroupLink,
    ContactProfile,
    GroupType,
    ProfileLifeEvent,
    ProfileReminder,
    ProfileRelation
  } from '#contracts';
  import type { EditRelation } from '#lib/domain/relations.ts';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { deletePerson, followPerson, profileQuery } from '#lib/api/queries/contacts.ts';
  import { overridesQuery } from '#lib/api/queries/notifications.ts';
  import { groupDirectoryQuery } from '#lib/api/queries/groups.ts';
  import { galleryQuery } from '#lib/api/queries/posts.ts';
  import { graphQuery, removeRelation } from '#lib/api/queries/relationships.ts';
  import AddressSheet from '#lib/domain/AddressSheet.svelte';
  import Composer from '#lib/domain/Composer.svelte';
  import ComposerPrompt from '#lib/domain/ComposerPrompt.svelte';
  import ContactFieldSheet from '#lib/domain/ContactFieldSheet.svelte';
  import FamilySummary from '#lib/domain/FamilySummary.svelte';
  import LifeEventSheet from '#lib/domain/LifeEventSheet.svelte';
  import NotificationOverrideSheet from '#lib/domain/NotificationOverrideSheet.svelte';
  import PersonAbout from '#lib/domain/PersonAbout.svelte';
  import PersonGifts from '#lib/domain/PersonGifts.svelte';
  import PersonLabelsSheet from '#lib/domain/PersonLabelsSheet.svelte';
  import PersonSheet from '#lib/domain/PersonSheet.svelte';
  import PhotoGallery from '#lib/domain/PhotoGallery.svelte';
  import ProfilePhotos from '#lib/domain/ProfilePhotos.svelte';
  import MembershipSheet from '#lib/domain/MembershipSheet.svelte';
  import RelationSheet from '#lib/domain/RelationSheet.svelte';
  import ReminderLine from '#lib/domain/ReminderLine.svelte';
  import ReminderSheet from '#lib/domain/ReminderSheet.svelte';
  import Timeline from '#lib/domain/Timeline.svelte';
  import { fieldHref } from '#lib/domain/contact-info.ts';
  import { isoToday } from '#lib/domain/groups.ts';
  import { activeReminders } from '#lib/domain/life.ts';
  import { contextText, fullName, lifeYears, type PickPerson } from '#lib/domain/people.ts';
  import { allowed, deniedText } from '#lib/domain/permissions.ts';
  import type { ComposerStart } from '#lib/domain/posts.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { carriesPicture } from '#lib/ui/drop.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { ageOn, nextBirthday } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import { PanelHidden } from '#lib/ui/panel-hidden.svelte.ts';
  import Menu from '#lib/ui/Menu.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import ResizeHandle from '#lib/ui/ResizeHandle.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const uuid = $derived(page.params.uuid ?? '');
  const profile = createQuery(() => profileQuery(uuid));
  const follow = createMutation(() => followPerson);
  const remove = createMutation(() => deletePerson);

  const data = $derived(profile.data);
  const person = $derived(data?.person);
  // Changing or deleting the person is as the role allows: anyone, only people they added, or
  // nobody (lib/domain/permissions.ts). Addresses are not part of it. Relatives can be added
  // by anyone who may change people at all, also «Bare egne» (RelationSheet checks the rest).
  const me = createQuery(() => meQuery());
  const mayEdit = $derived(allowed(me.data?.permissions, 'contacts.edit', person?.mine));
  const mayRelate = $derived(allowed(me.data?.permissions, 'contacts.edit'));
  const mayDelete = $derived(allowed(me.data?.permissions, 'contacts.delete', person?.mine));
  const name = $derived(person ? fullName(person) : '');
  const back = $derived({ href: resolve('/contacts'), label: t('people.title') });
  const notFound = $derived(profile.error instanceof ApiError && profile.error.status === 404);

  const home: ContactAddress | undefined = $derived(
    data?.addresses.find((a) => !a.moved_out_at && a.is_primary) ??
      data?.addresses.find((a) => !a.moved_out_at)
  );

  /** «“Jonte” · Forelder til Line · 9 år · Trondheim» */
  const line = $derived.by(() => {
    if (!person) return '';
    const parts = [
      person.nickname ? `«${person.nickname}»` : '',
      person.is_self ? t('people.profile.you') : contextText(person.context)
    ];
    if (person.birth_year && !person.deceased_date) {
      parts.push(
        t('people.profile.age', {
          age: ageOn(person.birth_year, person.birth_month, person.birth_day)
        })
      );
    }
    parts.push(lifeYears(person));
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

  const today = isoToday();
  const reminders = $derived(activeReminders(data?.reminders ?? [], today));

  const phone = $derived(data?.fields.find((f) => f.type === 'phone'));
  const email = $derived(data?.fields.find((f) => f.type === 'email'));
  const familyRelations = $derived(data?.relations.filter((r) => r.category === 'family') ?? []);
  const toPerson = (other: string) => resolve('/contacts/[uuid=uuid]', { uuid: other });

  // The sheets, each opened from the ⋯ menu, «Om» or the timeline.
  let personOpen = $state(false);
  let fieldOpen = $state(false);
  let editField = $state<ContactField | undefined>();
  let addressOpen = $state(false);
  let editAddress = $state<ContactAddress | undefined>();
  let relationOpen = $state(false);
  let relationsWanted = $state(false);
  let lifeOpen = $state(false);
  let editLife = $state<ProfileLifeEvent | undefined>();
  let reminderOpen = $state(false);
  let editReminder = $state<ProfileReminder | undefined>();
  let labelsOpen = $state(false);
  let photosOpen = $state(false);
  let notifyOpen = $state(false);

  // A picture dragged from the desktop onto the big avatar becomes the profile picture
  // (fitted first, as in ProfilePhotos), for those who may change the person.
  let profilePhotos = $state<{ replace(file: File): void }>();
  let portraitOver = $state(false);

  function portraitDrag(event: DragEvent) {
    if (!mayEdit || !event.dataTransfer || !carriesPicture(event.dataTransfer.types, false)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    portraitOver = true;
  }

  function portraitDrop(event: DragEvent) {
    const file = event.dataTransfer?.files[0];
    if (!mayEdit || !file) return;
    event.preventDefault();
    portraitOver = false;
    profilePhotos?.replace(file);
  }

  function openField(field?: ContactField) {
    editField = field;
    fieldOpen = true;
  }

  function openAddress(address?: ContactAddress) {
    editAddress = address;
    addressOpen = true;
  }

  let editRelation = $state<EditRelation>();
  let editOther = $state<PickPerson>();

  function openRelation(relation?: ProfileRelation) {
    // Changing one: the row as stored, and who is at its other end. Adding clears both.
    editRelation = relation
      ? { id: relation.relationship_id, ...relation.stored, mine: relation.mine }
      : undefined;
    editOther = relation
      ? {
          uuid: relation.person.uuid,
          first_name: relation.person.first_name,
          last_name: relation.person.last_name,
          avatar: relation.person.avatar
        }
      : undefined;
    relationsWanted = true;
    relationOpen = true;
  }

  const mayChangeRelation = (r: ProfileRelation) =>
    allowed(me.data?.permissions, 'contacts.edit', r.mine);
  // ⋯ → «Fjern relasjonen» on the family card: both people stay.
  const unlink = createMutation(() => removeRelation);
  async function unlinkRelation(relation: ProfileRelation) {
    const ok = await confirmDialog({
      title: t('people.relation.removeConfirm', {
        a: person?.first_name ?? '',
        b: relation.person.first_name
      }),
      text: t('people.relation.removeText'),
      confirmLabel: t('people.relation.remove'),
      danger: true
    });
    if (!ok) return;
    unlink.mutate(
      { id: relation.relationship_id },
      { onSuccess: () => toast(t('people.relation.removed'), { tone: 'ok' }) }
    );
  }

  // A group or a job: «Legg til i gruppe» (⋯, or «+» on Jobb, Skole, Grupper) or the pencil.
  let membershipOpen = $state(false);
  let editMembership = $state<ContactGroupLink>();
  let membershipType = $state<GroupType>('company');
  const groupList = createQuery(() => ({ ...groupDirectoryQuery(), enabled: membershipOpen }));

  function openMembership(link?: ContactGroupLink, type: GroupType = 'company') {
    editMembership = link;
    membershipType = type;
    membershipOpen = true;
  }

  function openLife(event?: ProfileLifeEvent) {
    editLife = event;
    lifeOpen = true;
  }

  function openReminder(reminder?: ProfileReminder) {
    editReminder = reminder;
    reminderOpen = true;
  }

  // Who can be picked as a relative: everyone, yourself included. Loaded on first use.
  const graph = createQuery(() => ({ ...graphQuery(), enabled: relationsWanted }));
  const pickable: PickPerson[] = $derived(graph.data?.people ?? []);
  const PARTNER_TYPES = ['spouse', 'partner', 'cohabitant', 'boyfriend_girlfriend'];
  const partners: PickPerson[] = $derived(
    data?.relations.filter((r) => PARTNER_TYPES.includes(r.type)).map((r) => r.person) ?? []
  );

  // Exceptions for notifications about them (Varsler → Unntak), loaded when asked for.
  const overrides = createQuery(() => ({ ...overridesQuery(), enabled: notifyOpen }));
  const theirOverrides = $derived(
    overrides.data?.overrides.filter((o) => o.contact_uuid === uuid) ?? []
  );

  // A computer has the column beside the timeline; smaller screens have «Om» as a tab.
  const wide = new MediaQuery('(width >= 980px)');
  let sideWidth = $state(360);
  const sideFolded = new PanelHidden('person-side');
  let sideHeight = $state(0);
  /** Space above and below the column when it stays in view: --s6. */
  const GAP = 24;
  /** Where the column stops as the page scrolls: at the top, or once its end is in view. */
  const sideTop = $derived(Math.min(GAP, (innerHeight.current ?? 0) - sideHeight - GAP));

  // Tabs (in the URL, ?tab=): Tidslinje first, Om on smaller screens, Bilder with photos.
  const gallery = createQuery(() => galleryQuery(uuid));
  const images = $derived(gallery.data?.images ?? []);
  type Tab = 'timeline' | 'about' | 'photos';
  const tab: Tab = $derived.by(() => {
    const wanted = page.url.searchParams.get('tab');
    if (wanted === 'photos') return 'photos';
    if (wanted === 'about' && !wide.current) return 'about';
    return 'timeline';
  });
  const tabHref = (to: Tab) =>
    resolve('/contacts/[uuid=uuid]', { uuid }) + (to === 'timeline' ? '' : `?tab=${to}`);
  type TabLink = { href: string; label: string; count?: number; current: boolean };
  const tabs: TabLink[] = $derived.by(() => {
    if (!data) return [];
    const items: TabLink[] = [
      {
        href: tabHref('timeline'),
        label: t('timeline.tabs.timeline'),
        count: data.counts.posts || undefined,
        current: tab === 'timeline'
      }
    ];
    if (!wide.current) {
      items.push({
        href: tabHref('about'),
        label: t('people.tabs.about'),
        current: tab === 'about'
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

  // A post about them: from «Innlegg», the ⋯ menu or «Skriv noe om …».
  let composing = $state(false);
  let start = $state<ComposerStart>('text');
  /** Files dropped on the timeline, for the new post. */
  let dropped = $state<File[]>([]);
  function compose(at: ComposerStart = 'text', files: File[] = []) {
    start = at;
    dropped = files;
    composing = true;
  }
  /** A post a link pointed to (a notification, search, a photo in Bilder): shown marked. */
  const focusPost = $derived(page.url.searchParams.get('post'));

  async function drop() {
    if (!person) return;
    const ok = await confirmDialog({
      title: t('people.profile.deleteConfirm', { name }),
      text: t('people.profile.deleteText'),
      confirmLabel: t('people.profile.delete'),
      danger: true
    });
    if (!ok) return;
    const gone = name;
    remove.mutate(
      { uuid: person.uuid },
      {
        onSuccess: () => {
          toast(t('people.profile.deleted', { name: gone }), { tone: 'ok' });
          void goto(resolve('/contacts'));
        }
      }
    );
  }
</script>

{#snippet side(d: ContactProfile)}
  <div class="cards">
    <PersonAbout
      data={d}
      onedit={() => (personOpen = true)}
      canEdit={mayEdit}
      onfield={openField}
      onaddress={openAddress}
      onlabels={() => (labelsOpen = true)}
      onrelation={openRelation}
      permissions={me.data?.permissions}
      ongroup={openMembership}
    />
    {#if d.sections.family}
      <Card title={t('people.profile.family')} count={familyRelations.length}>
        {#snippet action()}
          <IconButton
            icon={Plus}
            label={t('people.relation.add')}
            size="sm"
            variant="ghost"
            disabled={!mayRelate}
            title={mayRelate ? undefined : deniedText()}
            onclick={() => openRelation()}
          />
          <Button
            size="sm"
            variant="ghost"
            icon={Network}
            href={resolve('/tree') + `?person=${d.person.uuid}`}
          >
            {t('people.tree')}
          </Button>
        {/snippet}
        <FamilySummary
          relations={familyRelations}
          hrefFor={toPerson}
          onedit={openRelation}
          onremove={unlinkRelation}
          mayChange={mayChangeRelation}
        />
      </Card>
    {/if}
    {#if d.sections.gifts}
      <PersonGifts uuid={d.person.uuid} />
    {/if}
  </div>
{/snippet}

{#if person && data}
  <PageHeader title={name} {back} hero>
    {#snippet lead()}
      <button
        type="button"
        class="portrait"
        class:over={portraitOver}
        aria-label={t('people.photos.open', { name })}
        onclick={() => (photosOpen = true)}
        ondragenter={portraitDrag}
        ondragover={portraitDrag}
        ondragleave={(e) => {
          if (!(e.currentTarget as Node).contains(e.relatedTarget as Node | null))
            portraitOver = false;
        }}
        ondrop={portraitDrop}
      >
        <Avatar {name} src={mediaUrl(person.avatar)} size="xxl" />
      </button>
    {/snippet}
    {#if line}<p class="line">{line}</p>{/if}
    {#if birthday || reminders.length || person.visibility === 'private' || person.is_sensitive}
      <div class="tags">
        {#if birthday}<span class="next"><Cake />{birthday}</span>{/if}
        <ReminderLine {reminders} {today} onopen={openReminder} />
        {#if person.visibility === 'private'}
          <Tag icon={Lock}>{t('people.edit.visPrivate')}</Tag>
        {/if}
        {#if person.is_sensitive}<Tag icon={EyeOff}>{t('people.edit.sensitive')}</Tag>{/if}
      </div>
    {/if}
    {#snippet actions()}
      {#if person.family || person.is_self}
        <Button variant="tinted" icon={PenLine} onclick={() => compose()}>
          {t('timeline.composer.button')}
        </Button>
      {/if}
      {#if !person.family && !person.is_self}
        {#if phone}
          <Button href={fieldHref(phone) ?? undefined} icon={Phone}>
            {t('people.profile.call')}
          </Button>
          <Button href={`sms:${phone.value.replace(/[^\d+]/g, '')}`} icon={MessageCircle}>
            {t('people.profile.sms')}
          </Button>
        {:else if email}
          <Button href={fieldHref(email) ?? undefined} icon={Mail}>
            {t('people.profile.email')}
          </Button>
        {/if}
        <Button
          icon={Star}
          pressed={person.is_favorite}
          onclick={() => follow.mutate({ uuid: person.uuid, follow: !person.is_favorite })}
        >
          {person.is_favorite ? t('people.profile.following') : t('people.profile.follow')}
        </Button>
      {/if}
      <!-- Lives up here so the column's cards line up with the timeline. -->
      {#if wide.current}
        <IconButton
          icon={sideFolded.hidden ? PanelRightOpen : PanelRightClose}
          label={sideFolded.hidden ? t('ui.showPanel') : t('ui.hidePanel')}
          onclick={() => sideFolded.set(!sideFolded.hidden)}
        />
      {/if}
      <Menu
        label={t('people.profile.more', { name })}
        items={[
          { label: t('timeline.composer.title'), icon: PenLine, onselect: () => compose() },
          mayEdit
            ? { label: t('people.profile.edit'), icon: Pencil, onselect: () => (personOpen = true) }
            : { label: t('people.profile.edit'), icon: Pencil, disabled: true, hint: deniedText() },
          { separator: true },
          { label: t('lifeEvents.add'), icon: Milestone, onselect: () => openLife() },
          { label: t('people.reminder.add'), icon: BellRing, onselect: () => openReminder() },
          mayEdit
            ? { label: t('people.edit.addField'), icon: Phone, onselect: () => openField() }
            : { label: t('people.edit.addField'), icon: Phone, disabled: true, hint: deniedText() },
          { label: t('people.edit.addAddress'), icon: House, onselect: () => openAddress() },
          // A search on 1881 in a new tab; the extension brings the hits back (/contacts/import)
          {
            label: t('people.import.findContact'),
            icon: Search,
            onselect: () =>
              void window.open(
                `https://www.1881.no/?query=${encodeURIComponent(name)}`,
                '_blank',
                'noopener'
              )
          },
          mayRelate
            ? { label: t('people.relation.add'), icon: Users, onselect: () => openRelation() }
            : { label: t('people.relation.add'), icon: Users, disabled: true, hint: deniedText() },
          {
            label: t('groups.membership.add'),
            icon: UsersRound,
            onselect: () => openMembership()
          },
          { label: t('people.labels.menu'), icon: TagIcon, onselect: () => (labelsOpen = true) },
          {
            label: t('photos.profilePhoto'),
            icon: ImageIcon,
            onselect: () => (photosOpen = true)
          },
          ...(person.is_self
            ? []
            : [
                {
                  label: t('notifications.contactMenu'),
                  icon: Bell,
                  onselect: () => (notifyOpen = true)
                }
              ]),
          ...(person.is_self
            ? []
            : [
                { separator: true as const },
                {
                  label: t('people.profile.delete'),
                  icon: Trash,
                  danger: true,
                  ...(mayDelete
                    ? { onselect: () => void drop() }
                    : { disabled: true, hint: deniedText() })
                }
              ])
        ]}
      >
        {#snippet trigger(props)}
          <IconButton icon={Ellipsis} label={t('people.profile.more', { name })} {...props} />
        {/snippet}
      </Menu>
    {/snippet}
  </PageHeader>

  <div class="layout" class:wide={wide.current}>
    <div class="main">
      {#if tabs.length > 1}
        <div class="tabs">
          <Tabs items={tabs} label={t('timeline.tabs.label', { name })} />
        </div>
      {/if}

      {#if tab === 'about'}
        {@render side(data)}
      {:else if tab === 'photos'}
        {#if images.length}
          <PhotoGallery
            {images}
            title={t('timeline.tabs.photos')}
            postHref={(post) => `${tabHref('timeline')}?post=${post}`}
          />
        {:else if gallery.isSuccess}
          <EmptyState title={t('timeline.photosEmpty')} />
        {/if}
      {:else}
        <Timeline
          contact={person.uuid}
          scope="all"
          showScope={false}
          lifeEvents={data.life_events}
          onlifeevent={openLife}
          focus={focusPost}
          ondropfiles={(files: File[]) => compose('photos', files)}
        >
          {#snippet composer()}
            <ComposerPrompt
              onopen={compose}
              text={t('people.profile.writeAbout', { name: person.first_name })}
            />
          {/snippet}
        </Timeline>
      {/if}
    </div>

    {#if wide.current && !sideFolded.hidden}
      <aside
        class="side"
        aria-label={t('people.profile.about', { name: person.first_name })}
        style:width="{sideWidth}px"
        style:top="{sideTop}px"
        bind:offsetHeight={sideHeight}
      >
        <ResizeHandle
          bind:width={sideWidth}
          initial={360}
          min={300}
          max={560}
          edge="left"
          from="tablet"
          label={t('ui.resize')}
          storageKey="person-side"
        />
        {@render side(data)}
      </aside>
    {/if}
  </div>

  <PersonSheet bind:open={personOpen} {person} />
  <Composer bind:open={composing} {start} about={person} files={dropped} />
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
    relation={editRelation}
    other={editOther}
    people={pickable}
    {partners}
    exclude={data.relations.map((r) => r.person.uuid)}
  />
  <MembershipSheet
    bind:open={membershipOpen}
    {person}
    group={editMembership
      ? { uuid: editMembership.company_uuid, name: editMembership.company_name }
      : undefined}
    link={editMembership}
    groups={groupList.data?.groups ?? []}
    exclude={data.groups.filter((g) => !g.end_date).map((g) => g.company_uuid)}
    newType={membershipType}
  />
  <LifeEventSheet bind:open={lifeOpen} {person} event={editLife} />
  <ReminderSheet bind:open={reminderOpen} {person} reminder={editReminder} />
  <PersonLabelsSheet bind:open={labelsOpen} {person} current={data.labels} />
  <ProfilePhotos
    bind:this={profilePhotos}
    bind:open={photosOpen}
    {person}
    {name}
    photos={data.photos}
  />
  {#if notifyOpen && overrides.isSuccess}
    <NotificationOverrideSheet
      bind:open={notifyOpen}
      person={{ uuid: person.uuid, name, avatar: person.avatar }}
      current={theirOverrides}
      closeness={person.is_self
        ? undefined
        : person.family
          ? 'family'
          : person.followed
            ? 'followed'
            : 'none'}
    />
  {/if}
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
    <EmptyState title={errorText(profile.error)}>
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

  .portrait {
    padding: 0;
    border: 0;
    border-radius: var(--radius-full);
    background: none;
    cursor: pointer;
  }

  .portrait:hover {
    opacity: 0.92;
  }

  /* A picture held over it: dropping it makes it the profile picture */
  .portrait.over {
    outline: 2px dashed var(--primary);
    outline-offset: var(--s1);
    opacity: 0.8;
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    margin-top: var(--s3);
  }

  .next {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    padding: var(--s1) var(--s3) var(--s1) var(--s2);
    border-radius: var(--radius-full);
    background: var(--accent-subtle);
    color: var(--accent);
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .next :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    flex-shrink: 0;
  }

  .layout {
    display: flex;
    align-items: flex-start;
    gap: var(--s6);
  }

  .main {
    flex: 1;
    min-width: 0;
    max-width: 42rem;
  }

  .layout.wide .main {
    max-width: none;
  }

  .side {
    position: sticky;
    flex-shrink: 0;
    min-width: 0;
  }

  .cards {
    display: grid;
    gap: var(--s4);
    min-width: 0;
  }

  .loading {
    display: flex;
    align-items: center;
    gap: var(--s6);
  }

  .tabs {
    margin-bottom: var(--s4);
  }

  @media (width <= 767px) {
    .tags {
      justify-content: center;
    }

    .tabs {
      margin: 0 calc(-1 * var(--s4)) var(--s4);
      padding: 0 var(--s2);
    }
  }
</style>
