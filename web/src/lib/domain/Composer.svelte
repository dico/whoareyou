<!--
  Writing a post, laid out like v1's composer in v2's look: you and who it is for («Kari
  Nordby → Ella»), who sees it and the day as chips (and «Sensitivt» when it is), a big text
  field where «@» suggests people (whom you tag most first, then your household and closest
  family, then «Nære» and «Følg»: suggestPeople) and groups (tag the group itself, or
  «Velg medlemmer …» to tick its members one by one) in a list at the caret that stays above a
  phone's keyboard (Floating), a card for the first link in the text,
  the photos, documents and people on it, and a toolbar for photos, documents, people, the
  group's members (in a group), place and «Sensitivt», with «Del». A dialog on a desktop; on
  a phone the whole screen, with «Del» at the top where the keyboard cannot cover it. Opened
  from Hjem, the + sheet, a person's page (about them) and a group's page (in the group), or
  with files dropped on a timeline (`files`). With `edit` it changes a shared post (from its
  ⋯ through PostSheets): the same form filled in, its photos and files with × to take them
  away, and «Lagre», which sends only what changed.
  Mentions are saved as v1's @[uuid:Name], so v1 shows them too.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import CalendarDays from '@lucide/svelte/icons/calendar-days';
  import Camera from '@lucide/svelte/icons/camera';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import ImagePlus from '@lucide/svelte/icons/image-plus';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import Paperclip from '@lucide/svelte/icons/paperclip';
  import RotateCw from '@lucide/svelte/icons/rotate-cw';
  import Search from '@lucide/svelte/icons/search';
  import UserPlus from '@lucide/svelte/icons/user-plus';
  import Users from '@lucide/svelte/icons/users';
  import X from '@lucide/svelte/icons/x';
  import type { DirectoryGroup, DirectoryPerson, TimelinePost } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { myCirclesQuery } from '#lib/api/queries/circles.ts';
  import { groupMemberHistoryQuery } from '#lib/api/queries/groups.ts';
  import { isNetworkError, newKey } from '#lib/api/client.ts';
  import {
    linkPreviewQuery,
    savePost,
    sharePost,
    ShareStopped,
    type NewPost,
    type PostChange
  } from '#lib/api/queries/posts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { caretBox } from '#lib/ui/caret.ts';
  import Chip from '#lib/ui/Chip.svelte';
  import Combobox from '#lib/ui/Combobox.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import Floating from '#lib/ui/Floating.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Input from '#lib/ui/Input.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PhotoInput from '#lib/ui/PhotoInput.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import { formatLongDate, parseDay } from '#lib/ui/format.ts';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import DocumentRow from './DocumentRow.svelte';
  import LinkCard from './LinkCard.svelte';
  import { groupIcon, isoToday, typeLabel } from './groups.ts';
  import { contextText, fold, fullName } from './people.ts';
  import {
    audienceChange,
    audienceItems as menuOfAudience,
    audienceOf,
    audienceShown,
    dayOfPost,
    fromMarkup,
    linkChange,
    sameAudience,
    sameSet,
    tagsOf,
    type Audience
  } from './post-edit.ts';
  import {
    DOCUMENT_ACCEPT,
    dayLabel,
    fileName,
    isDocument,
    isVideo,
    everyoneToTag,
    firstUrl,
    membersOn,
    mentionAt,
    notThenText,
    mentionsIn,
    peopleOnPost,
    sortFiles,
    suggestGroups,
    suggestPeople,
    toMarkup,
    type ComposerStart,
    type Mention,
    type TaggableGroup,
    type TaggableMember
  } from './posts.ts';
  import { sensitiveModeOn } from './settings.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    about,
    group,
    start = 'text',
    files: dropped,
    edit
  }: {
    open: boolean;
    /** The person the post is about (opened from their page). */
    about?: { uuid: string; first_name: string; last_name: string | null };
    /** The group the post is in (opened from its page). */
    group?: { uuid: string; name: string };
    /** What to start with: writing, the photos («Bilder») or the place. */
    start?: ComposerStart;
    /** Files to start with (dropped on a timeline). */
    files?: readonly File[];
    /** A shared post to change instead of writing a new one. */
    edit?: TimelinePost;
  } = $props();

  const formId = $props.id();
  const share = createMutation(() => sharePost);
  const save = createMutation(() => savePost);
  const pending = $derived(share.isPending || save.isPending);
  const me = createQuery(meQuery);
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open }));
  const circleList = createQuery(() => ({ ...myCirclesQuery(), enabled: open }));
  /** A group picked with «@» and «Velg medlemmer …»; otherwise the members are the post's group's. */
  let memberGroup = $state<{ uuid: string; name: string } | null>(null);
  const pickerGroup = $derived(memberGroup ?? group ?? null);
  // A post in a group can tag its members (v1's «Tagg medlemmer»): who is or was in it, with
  // when, so the list and «Merk alle» follow the post's day.
  const memberHistory = createQuery(() => ({
    ...groupMemberHistoryQuery(pickerGroup?.uuid ?? ''),
    enabled: open && Boolean(pickerGroup)
  }));
  const people: DirectoryPerson[] = $derived(directory.data?.people ?? []);
  const user = $derived(me.data?.user);
  const myName = $derived(user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : '');

  let text = $state('');
  let mentions = $state<Mention[]>([]);
  let tags = $state<Mention[]>([]);
  /** Groups tagged as groups (post_groups): never turned into their members. */
  let groupTags = $state<TaggableGroup[]>([]);
  let files = $state<File[]>([]);
  /** PDFs and other files that are not photos (v1's «Legg ved dokument»). */
  let documents = $state<File[]>([]);
  let place = $state('');
  let placeOpen = $state(false);
  let tagOpen = $state(false);
  let tagQuery = $state('');
  let membersOpen = $state(false);
  /** The link the card is for, a moment after typing stops; and the cards taken away. */
  let linkUrl = $state<string | null>(null);
  let linkRemoved = $state<string[]>([]);
  let memberQuery = $state('');
  let audience = $state<Audience>({ visibility: 'shared' });
  /** Hidden unless sensitive content is on (v1's «Sensitivt»). */
  let sensitive = $state(false);
  let day = $state('');
  let today = $state(isoToday());
  let failure = $state('');
  /** The failure was no answer from the server: «Prøv igjen» sends the same again. */
  let retryable = $state(false);
  /** Which file is being sent, of how many. */
  let uploading = $state<{ at: number; count: number } | null>(null);
  // Keys that make «Del» safe to send again (sharePost): the post's for this draft, and one per
  // file, so «Prøv igjen» goes on with the same post and files instead of making new ones
  let shareKey: string | null = null;
  const fileKeys = new WeakMap<File, string>();
  function fileKey(file: File): string {
    const known = fileKeys.get(file);
    if (known) return known;
    const key = newKey(12);
    fileKeys.set(file, key);
    return key;
  }
  let typing = $state<{ start: number; query: string } | null>(null);
  let active = $state(0);
  let dragging = $state(false);
  let form = $state<HTMLFormElement>();
  let area = $state<HTMLTextAreaElement>();
  let suggestBox = $state<HTMLDivElement>();
  let placeInput = $state<HTMLInputElement>();
  let dayInput = $state<HTMLInputElement>();
  let docInput = $state<HTMLInputElement>();
  let tagRow = $state<HTMLDivElement>();
  /** What the toolbar asks of the photo field (its exported functions). */
  type PhotoField = {
    pick(): void;
    shoot(): void;
    add(list: FileList | readonly File[] | null | undefined): void;
  };
  let photos = $state<PhotoField>();
  /** Edit mode: the post's photos and files taken away (removed when saving). */
  let removed = $state<number[]>([]);
  /** Edit mode: who was on the post and when, as the form was filled, to send only changes. */
  let initial = $state.raw<{
    people: string[];
    groups: string[];
    audience: Audience;
    day: string;
  }>();

  // A card for the first link in the text, as v1 showed while writing; it can be removed
  const wantLink = $derived.by(() => {
    const url = linkUrl;
    return open && url !== null && !linkRemoved.includes(url);
  });
  const linkCard = createQuery(() => ({
    ...linkPreviewQuery(linkUrl ?? ''),
    enabled: wantLink
  }));
  /** The card on the post being changed: kept until the text has another link, or it is removed. */
  const stored = $derived(edit?.link_preview ?? null);
  const link = $derived.by(() => {
    if (wantLink && linkCard.data?.title) return linkCard.data;
    if (stored && !linkRemoved.includes(stored.url) && (linkUrl === null || linkUrl === stored.url))
      return stored;
    return null;
  });
  const keptPhotos = $derived(
    (edit?.media ?? []).filter((m) => !isDocument(m) && !removed.includes(m.id))
  );
  const keptDocuments = $derived(
    (edit?.media ?? []).filter((m) => isDocument(m) && !removed.includes(m.id))
  );

  // A fresh form each time it opens, before the sheet shows it; then the right place in focus.
  $effect.pre(() => {
    if (!open) return;
    untrack(() => {
      text = '';
      mentions = [];
      tags = [];
      groupTags = [];
      files = [];
      documents = [];
      removed = [];
      if (dropped?.length) {
        const sorted = sortFiles(dropped);
        files = sorted.photos;
        documents = sorted.documents;
      }
      place = '';
      placeOpen = start === 'place';
      tagOpen = false;
      tagQuery = '';
      membersOpen = false;
      memberGroup = null;
      memberQuery = '';
      linkUrl = null;
      linkRemoved = [];
      audience = { visibility: 'shared' };
      sensitive = false;
      day = '';
      today = isoToday();
      failure = '';
      retryable = false;
      uploading = null;
      shareKey = null;
      typing = null;
      dragging = false;
      initial = undefined;
      if (edit) fill(edit);
      void tick().then(() => {
        // Straight to the photos, as v1 did; the browser allows it while the tap is fresh
        if (edit) caretTo(text.length);
        else if (start === 'photos' && !dropped?.length) photos?.pick();
        else if (start === 'place') placeInput?.focus();
        else area?.focus();
      });
    });
  });

  // The address is looked up when typing pauses, not at every letter of it
  $effect(() => {
    const found = firstUrl(text);
    const wait = setTimeout(() => (linkUrl = found), 600);
    return () => clearTimeout(wait);
  });

  const named = $derived(mentionsIn(text, mentions));
  const onPost = $derived(peopleOnPost(named, tags, about?.uuid));
  const others = $derived(people.filter((p) => p.uuid !== about?.uuid));
  /**
   * What «@» offers: people, then each matching group twice: the group itself (tagged as a
   * group) and «Velg medlemmer …» (its members, one by one). Never all members at once.
   */
  type Suggestion =
    | { kind: 'person'; key: string; person: DirectoryPerson }
    | { kind: 'group' | 'members'; key: string; group: DirectoryGroup };
  const suggestions: Suggestion[] = $derived.by(() => {
    if (!typing) return [];
    const found: Suggestion[] = suggestPeople(others, typing.query).map((person) => ({
      kind: 'person',
      key: person.uuid,
      person
    }));
    for (const g of suggestGroups(directory.data?.groups ?? [], typing.query)) {
      found.push({ kind: 'group', key: `g-${g.uuid}`, group: g });
      found.push({ kind: 'members', key: `m-${g.uuid}`, group: g });
    }
    return found;
  });
  const tagOptions = $derived(
    tagQuery.trim()
      ? suggestPeople(
          others.filter((p) => !onPost.some((m) => m.uuid === p.uuid)),
          tagQuery
        )
      : []
  );
  /** The post's day: «Merk alle» tags who was in the group, and alive, then. */
  const postDay = $derived(day || today);
  const members = $derived(
    pickerGroup ? membersOn(memberHistory.data?.members ?? [], postDay, today) : []
  );
  const everyone = $derived(everyoneToTag(members));
  const postDayText = $derived(formatLongDate(parseDay(postDay)));
  const isTagged = (uuid: string) => onPost.some((m) => m.uuid === uuid);
  const allTagged = $derived(everyone.length > 0 && everyone.every((p) => isTagged(p.uuid)));
  const shownMembers = $derived.by(() => {
    const q = fold(memberQuery.trim());
    return q ? members.filter((p) => fold(fullName(p)).includes(q)) : members;
  });
  const target = $derived(about?.first_name ?? group?.name ?? null);
  const placeholder = $derived(
    about
      ? t('timeline.composer.placeholderAbout', { name: about.first_name })
      : group
        ? t('timeline.composer.placeholderGroup', { name: group.name })
        : t('timeline.composer.placeholder')
  );
  /** Opened for photos and none chosen yet: the photo box comes first. */
  const photosFirst = $derived(start === 'photos' && files.length === 0 && !edit);
  const dayText = $derived(dayLabel(day || null));

  /** Edit mode: what changed since the form was filled, as PUT /api/posts/:uuid takes it. */
  const change: PostChange = $derived.by(() => {
    if (!edit || !initial) return {};
    const out: PostChange = {};
    const body = toMarkup(text, named).trim();
    if (body !== edit.body.trim()) out.body = body;
    const people = onPost.map((m) => m.uuid);
    if (!sameSet(people, initial.people)) out.contact_uuids = people;
    const groups = groupTags.map((g) => g.uuid);
    if (!sameSet(groups, initial.groups)) out.group_uuids = groups;
    if (place.trim() !== (edit.place ?? '')) out.place = place.trim() || null;
    if (!sameAudience(audience, initial.audience)) Object.assign(out, audienceChange(audience));
    if (sensitive !== edit.is_sensitive) out.is_sensitive = sensitive;
    if (day !== initial.day) out.post_date = day || today;
    const card = linkChange(edit.link_preview, link);
    if (card !== undefined) out.link_preview = card;
    return out;
  });
  const dirty = $derived(
    edit
      ? Object.keys(change).length > 0 ||
          files.length > 0 ||
          documents.length > 0 ||
          removed.length > 0
      : text.trim() !== '' || files.length > 0 || documents.length > 0
  );

  const avatarOf = (uuid: string) => mediaUrl(people.find((p) => p.uuid === uuid)?.avatar);

  // Who sees it (v1's visibility picker): everyone, the family, only you, or a circle.
  const circles = $derived(circleList.data?.circles ?? []);
  const audienceItems: MenuItem[] = $derived(
    menuOfAudience(audience, circles, (picked) => (audience = picked))
  );
  const shown = $derived(audienceShown(audience));

  /** The form filled from the post being changed. */
  function fill(post: TimelinePost) {
    const written = fromMarkup(post.body);
    text = written.text;
    mentions = written.mentions;
    tags = tagsOf(post.people, written.mentions);
    groupTags = post.groups.map((g) => ({
      uuid: g.uuid,
      name: g.name,
      type: g.type,
      logo: g.logo
    }));
    place = post.place ?? '';
    placeOpen = place !== '';
    audience = audienceOf(post);
    sensitive = post.is_sensitive;
    day = dayOfPost(post.post_date);
    linkUrl = firstUrl(text);
    initial = {
      people: peopleOnPost(mentionsIn(text, mentions), tags, about?.uuid).map((m) => m.uuid),
      groups: groupTags.map((g) => g.uuid),
      audience,
      day
    };
  }

  function unkeep(id: number) {
    removed = [...removed, id];
  }

  /** The name written after @: the first name, unless someone else has it too. */
  function mentionName(person: DirectoryPerson): string {
    const same = people.filter((p) => p.first_name === person.first_name).length;
    return same > 1 ? fullName(person) : person.first_name;
  }

  function track() {
    if (!area) return;
    typing = mentionAt(area.value, area.selectionStart);
    active = 0;
  }

  /** The «@» list stands at the line with the caret, from where the «@» is. */
  function mentionSpot() {
    if (!area || !typing) return null;
    const line = caretBox(area, area.selectionStart);
    return { ...line, left: caretBox(area, typing.start).left };
  }

  // The list stays open when the field loses focus (on a phone the keyboard going down does
  // that): it closes on Escape, a press outside it and the field, or when the «@word» ends.
  $effect(() => {
    if (!suggestions.length) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (area?.contains(target) || suggestBox?.contains(target)) return;
      typing = null;
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  });

  function pick(person: DirectoryPerson) {
    if (!typing || !area) return;
    const name = mentionName(person);
    const caret = area.selectionStart;
    text = `${text.slice(0, typing.start)}@${name} ${text.slice(caret)}`;
    if (!mentions.some((m) => m.uuid === person.uuid)) {
      mentions = [...mentions, { uuid: person.uuid, name }];
    }
    const at = typing.start + name.length + 2;
    typing = null;
    caretTo(at);
  }

  function caretTo(at: number) {
    const element = area;
    if (!element) return;
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(at, at);
    });
  }

  /** «@fosen» → the group's name in the text, and the group on the post as a group. */
  function pickGroup(g: DirectoryGroup) {
    if (!typing || !area) return;
    const caret = area.selectionStart;
    text = `${text.slice(0, typing.start)}${g.name} ${text.slice(caret)}`;
    if (!groupTags.some((x) => x.uuid === g.uuid)) {
      groupTags = [
        ...groupTags,
        { uuid: g.uuid, name: g.name, type: g.type, logo: g.logo ?? null }
      ];
    }
    const at = typing.start + g.name.length + 1;
    typing = null;
    caretTo(at);
  }

  /** «Velg medlemmer …»: the «@fosen» goes, and the group's members open to tick one by one. */
  function pickMembers(g: DirectoryGroup) {
    if (!typing || !area) return;
    const caret = area.selectionStart;
    text = `${text.slice(0, typing.start)}${text.slice(caret)}`;
    const at = typing.start;
    typing = null;
    memberGroup = { uuid: g.uuid, name: g.name };
    memberQuery = '';
    membersOpen = true;
    caretTo(at);
  }

  function choose(s: Suggestion) {
    if (s.kind === 'person') pick(s.person);
    else if (s.kind === 'group') pickGroup(s.group);
    else pickMembers(s.group);
  }

  function untagGroup(uuid: string) {
    groupTags = groupTags.filter((g) => g.uuid !== uuid);
  }

  function keys(event: KeyboardEvent) {
    // Ctrl/Cmd+Enter shares (v1)
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      form?.requestSubmit();
      return;
    }
    if (!suggestions.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = (active + step + suggestions.length) % suggestions.length;
      void tick().then(() =>
        suggestBox?.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
      );
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      const choice = suggestions[active];
      if (!choice) return;
      event.preventDefault();
      choose(choice);
    } else if (event.key === 'Escape') {
      // Closes the list, not the sheet
      event.preventDefault();
      event.stopPropagation();
      typing = null;
    }
  }

  function untag(uuid: string) {
    mentions = mentions.filter((m) => m.uuid !== uuid);
    tags = tags.filter((m) => m.uuid !== uuid);
  }

  function tag(person: { uuid: string; first_name: string; last_name: string | null }) {
    if (!tags.some((m) => m.uuid === person.uuid)) {
      tags = [...tags, { uuid: person.uuid, name: fullName(person) }];
    }
    tagQuery = '';
  }

  function toggleMember(person: TaggableMember) {
    if (isTagged(person.uuid)) untag(person.uuid);
    else tag(person);
  }

  /** «Merk alle», or «Fjern alle» once everyone is on. */
  function tagEveryone() {
    if (allTagged) {
      const off = new Set(everyone.map((p) => p.uuid));
      mentions = mentions.filter((m) => !off.has(m.uuid));
      tags = tags.filter((m) => !off.has(m.uuid));
    } else {
      for (const person of everyone) if (!isTagged(person.uuid)) tag(person);
    }
  }

  /** The toolbar's «Merk medlemmer»: the members of the group the post is in. */
  function toggleMembers() {
    const other = memberGroup !== null;
    memberGroup = null;
    membersOpen = other || !membersOpen;
  }

  function closeMembers() {
    membersOpen = false;
    memberGroup = null;
  }

  async function toggleTag() {
    tagOpen = !tagOpen;
    if (!tagOpen) return;
    await tick();
    tagRow?.querySelector('input')?.focus();
  }

  async function showPlace() {
    placeOpen = true;
    await tick();
    placeInput?.focus();
  }

  function removePlace() {
    place = '';
    placeOpen = false;
  }

  /** The browser's own date picker, which is the best one on phones. */
  function pickDay() {
    try {
      dayInput?.showPicker();
    } catch {
      dayInput?.focus();
    }
  }

  // Photos dropped anywhere on the form (a desktop)
  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
  function dragOver(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragging = true;
  }
  function dragLeave(event: DragEvent) {
    const into = event.relatedTarget;
    if (!(into instanceof Node) || !form?.contains(into)) dragging = false;
  }
  function drop(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragging = false;
    addFiles(event.dataTransfer?.files);
  }

  /** Dropped or attached files: photos to the photos, documents to the list, the rest refused. */
  function addFiles(list: FileList | null | undefined) {
    const sorted = sortFiles(Array.from(list ?? []));
    if (sorted.photos.length) photos?.add(sorted.photos);
    if (sorted.documents.length) documents = [...documents, ...sorted.documents];
    failure = sorted.refused.length
      ? t('timeline.composer.refused', { names: sorted.refused.map((f) => f.name).join(', ') })
      : '';
  }

  function attached(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    addFiles(input.files);
    input.value = '';
  }

  /** Before closing by hand: written text and chosen photos are not thrown away by mistake. */
  async function mayClose(): Promise<boolean> {
    if (pending) return false;
    if (!dirty) return true;
    return confirmDialog(
      edit
        ? {
            title: t('timeline.composer.discardEditTitle'),
            text: t('timeline.composer.discardEditText'),
            confirmLabel: t('posts.discard'),
            danger: true
          }
        : {
            title: t('posts.discardTitle'),
            text: t('posts.discardConfirm'),
            confirmLabel: t('posts.discard'),
            danger: true
          }
    );
  }

  /** «Lagre» in edit mode: only what changed, then photos and files out and in. */
  function saveEdit(post: TimelinePost) {
    if (!dirty) {
      open = false;
      return;
    }
    const added = [...files, ...documents];
    save.mutate(
      {
        uuid: post.uuid,
        change,
        removed,
        files: added,
        keyOf: (file) => `${post.uuid}.${fileKey(file)}`,
        progress: (at, count) => (uploading = { at, count })
      },
      {
        onSuccess: ({ photosError }) => {
          open = false;
          if (photosError) {
            toast(t('timeline.composer.savedFilesFailed', { reason: errorText(photosError) }), {
              tone: 'bad'
            });
          } else {
            toast(t('timeline.composer.saved'), { tone: 'ok' });
          }
        },
        onError: (error) => {
          retryable = isNetworkError(error);
          showFailure(t('timeline.composer.saveFailed', { reason: errorText(error) }));
        },
        onSettled: () => (uploading = null)
      }
    );
  }

  /** The failure, scrolled into view: on a phone it is under the text, far from «Del». */
  function showFailure(text: string) {
    failure = text;
    void tick().then(() =>
      form?.querySelector('.failure')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    );
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (pending) return;
    failure = '';
    retryable = false;
    const body = toMarkup(text, named).trim();
    const kept = keptPhotos.length + keptDocuments.length;
    if (!body && !files.length && !documents.length && !kept) {
      failure = t('timeline.composer.empty');
      area?.focus();
      return;
    }
    if (edit) {
      saveEdit(edit);
      return;
    }
    const post: NewPost = {
      body,
      contact_uuids: onPost.map((m) => m.uuid),
      place: place.trim() || null,
      visibility: audience.visibility
    };
    if (audience.visibility === 'circle') post.circle_uuid = audience.circle.uuid;
    if (about) post.about_contact_uuid = about.uuid;
    if (group) post.company_uuid = group.uuid;
    if (groupTags.length) post.group_uuids = groupTags.map((g) => g.uuid);
    if (day && day !== today) post.post_date = day;
    if (sensitive) post.is_sensitive = true;
    if (link) post.link_preview = link;
    if (!body) post.has_media = true;
    const withDocuments = documents.length > 0;
    shareKey ??= newKey();
    const key = shareKey;
    share.mutate(
      {
        post,
        files: [...files, ...documents],
        keys: { post: key, file: (file) => `${key}.${fileKey(file)}` },
        progress: (at, count) => (uploading = { at, count })
      },
      {
        onSuccess: ({ photosError }) => {
          open = false;
          if (photosError) {
            const key = withDocuments
              ? 'timeline.composer.attachmentsFailed'
              : 'timeline.composer.photosFailed';
            toast(t(key, { reason: errorText(photosError) }), { tone: 'bad' });
          } else if (post.is_sensitive && !sensitiveModeOn(user)) {
            // It is hidden from the timeline here, so say where it went
            toast(t('timeline.composer.sharedSensitive'), { tone: 'ok' });
          } else {
            toast(t('timeline.composer.shared'), { tone: 'ok' });
          }
        },
        onError: (error) => {
          const stopped = error instanceof ShareStopped ? error : null;
          // Taken back: nothing is shared, so a new try is a new post
          if (stopped?.takenBack) shareKey = null;
          retryable = isNetworkError(stopped ? stopped.cause : error);
          showFailure(
            stopped && !stopped.takenBack
              ? `${t(
                  withDocuments
                    ? 'timeline.composer.partlyAttachments'
                    : 'timeline.composer.partlyPhotos',
                  { missing: stopped.missing, count: stopped.count }
                )} ${errorText(stopped.cause)}`
              : t('timeline.composer.failed', {
                  reason: errorText(stopped ? stopped.cause : error)
                })
          );
        },
        onSettled: () => (uploading = null)
      }
    );
  }
</script>

<Sheet
  bind:open
  full
  size="lg"
  title={edit ? t('timeline.composer.editTitle') : t('timeline.composer.title')}
  beforeClose={mayClose}
>
  {#snippet action()}
    <span class="narrow">
      <Button variant="primary" size="sm" type="submit" form={formId} loading={pending}>
        {edit ? t('timeline.composer.save') : t('timeline.composer.share')}
      </Button>
    </span>
  {/snippet}

  <form
    bind:this={form}
    id={formId}
    class="form"
    class:dragging
    onsubmit={submit}
    ondragover={dragOver}
    ondragleave={dragLeave}
    ondrop={drop}
    novalidate
  >
    <div class="author">
      <Avatar name={myName || '?'} src={mediaUrl(user?.avatar)} size="lg" />
      <div class="who">
        <p class="name">
          <span>{myName}</span>
          {#if target}
            <ArrowRight aria-hidden="true" />
            <span class="sr-only">{t('timeline.composer.to')}</span>
            <span>{target}</span>
          {/if}
        </p>
        <div class="settings">
          {#if edit && !edit.can_change_visibility}
            <!-- Who sees someone else's post is theirs (or an admin's) to change -->
            <Chip
              label={shown.label}
              icon={shown.icon}
              active={audience.visibility !== 'shared'}
              title={t('timeline.composer.audienceLocked')}
              aria-label={t('timeline.composer.audienceNow', { who: shown.label })}
            />
          {:else}
            <Menu
              label={t('timeline.composer.audience')}
              items={audienceItems}
              align="start"
              inSheet
            >
              {#snippet trigger(props)}
                <Chip
                  label={shown.label}
                  icon={shown.icon}
                  iconEnd={ChevronDown}
                  active={audience.visibility !== 'shared'}
                  aria-label={t('timeline.composer.audienceNow', { who: shown.label })}
                  {...props}
                />
              {/snippet}
            </Menu>
          {/if}
          <span class="day" class:set={day !== ''}>
            <Chip
              label={dayText}
              icon={CalendarDays}
              iconEnd={day ? undefined : ChevronDown}
              active={day !== ''}
              aria-label={t('timeline.composer.dayNow', { day: dayText })}
              onclick={pickDay}
              onremove={day ? () => (day = '') : undefined}
            />
            <input
              bind:this={dayInput}
              bind:value={day}
              class="day-input"
              type="date"
              max={today}
              tabindex="-1"
              aria-hidden="true"
              onchange={() => {
                if (day === today) day = '';
              }}
            />
          </span>
          {#if sensitive}
            <Chip
              label={t('timeline.composer.sensitive')}
              icon={EyeOff}
              active
              onremove={() => (sensitive = false)}
            />
          {/if}
        </div>
      </div>
    </div>

    <div class="write">
      <Textarea
        bare
        label={t('timeline.composer.text')}
        {placeholder}
        bind:value={text}
        bind:element={area}
        rows={4}
        oninput={track}
        onclick={track}
        onkeydown={keys}
      />
      <Floating
        open={suggestions.length > 0}
        anchor={mentionSpot}
        width={360}
        bind:element={suggestBox}
      >
        <ul class="suggestions" aria-label={t('timeline.composer.suggestions')}>
          {#each suggestions as choice, i (choice.key)}
            <li>
              <button
                type="button"
                class="suggestion"
                class:active={i === active}
                class:under={choice.kind === 'members'}
                onmousedown={(event) => event.preventDefault()}
                onclick={() => choose(choice)}
              >
                {#if choice.kind === 'person'}
                  {@const person = choice.person}
                  <Avatar name={fullName(person)} src={mediaUrl(person.avatar)} size="sm" />
                  <span class="person">
                    <span class="person-name">{fullName(person)}</span>
                    {#if person.context}<span class="sub">{contextText(person.context)}</span>{/if}
                  </span>
                {:else if choice.kind === 'group'}
                  <IconTile
                    icon={groupIcon(choice.group.type)}
                    src={mediaUrl(choice.group.logo)}
                    size="sm"
                  />
                  <span class="person">
                    <span class="person-name">{choice.group.name}</span>
                    <span class="sub">
                      {t('timeline.composer.groupTag', { type: typeLabel(choice.group.type) })}
                    </span>
                  </span>
                {:else}
                  <span class="pick-icon"><Users /></span>
                  <span class="person">
                    <span class="person-name">{t('timeline.composer.groupMembers')}</span>
                  </span>
                {/if}
              </button>
            </li>
          {/each}
        </ul>
      </Floating>
    </div>

    <div class="photos" class:first={photosFirst}>
      <PhotoInput
        bind:this={photos}
        bind:files
        label={t('timeline.composer.photos')}
        bare={!photosFirst}
        kept={keptPhotos.map((m) => ({
          key: m.id,
          src: mediaUrl(isVideo(m) ? m.thumbnail_path : (m.thumbnail_path ?? m.file_path)),
          video: isVideo(m) ? mediaUrl(m.file_path) : null,
          name: fileName(m)
        }))}
        onunkeep={(key) => unkeep(Number(key))}
      />
    </div>

    {#if link}
      <LinkCard {link} onremove={() => (linkRemoved = [...linkRemoved, link.url])} />
    {/if}

    {#if documents.length || keptDocuments.length}
      <List inset label={t('timeline.composer.documents')}>
        {#each keptDocuments as doc (doc.id)}
          <DocumentRow name={fileName(doc)} onremove={() => unkeep(doc.id)} />
        {/each}
        {#each documents as file, i (file)}
          <DocumentRow
            name={file.name}
            onremove={() => (documents = documents.filter((_, j) => j !== i))}
          />
        {/each}
      </List>
    {/if}
    <input
      bind:this={docInput}
      type="file"
      accept={DOCUMENT_ACCEPT}
      multiple
      hidden
      onchange={attached}
    />

    {#if onPost.length || groupTags.length}
      <div class="chips" role="group" aria-label={t('timeline.composer.people')}>
        {#each onPost as m (m.uuid)}
          <Chip
            label={m.name}
            avatar={{ name: m.name, src: avatarOf(m.uuid) }}
            onremove={() => untag(m.uuid)}
          />
        {/each}
        {#each groupTags as g (g.uuid)}
          <Chip
            label={g.name}
            icon={groupIcon(g.type)}
            avatar={g.logo ? { name: g.name, src: mediaUrl(g.logo) } : undefined}
            onremove={() => untagGroup(g.uuid)}
          />
        {/each}
      </div>
    {/if}

    {#if tagOpen}
      <div class="row" bind:this={tagRow}>
        <div class="grow">
          <Combobox
            label={t('timeline.composer.tag')}
            hideLabel
            placeholder={t('timeline.composer.tagSearch')}
            icon={UserPlus}
            bind:query={tagQuery}
            items={tagOptions}
            key={(p: DirectoryPerson) => p.uuid}
            text={fullName}
            onselect={tag}
          >
            {#snippet item(person: DirectoryPerson)}
              <span class="option">
                <Avatar name={fullName(person)} src={mediaUrl(person.avatar)} size="sm" />
                <span class="person">
                  <span class="person-name">{fullName(person)}</span>
                  {#if person.context}<span class="sub">{contextText(person.context)}</span>{/if}
                </span>
              </span>
            {/snippet}
          </Combobox>
        </div>
        <IconButton icon={X} label={t('ui.close')} onclick={() => (tagOpen = false)} />
      </div>
    {/if}

    {#if membersOpen && pickerGroup}
      {@const title =
        postDay === today
          ? t('timeline.composer.membersOf', { name: pickerGroup.name })
          : t('timeline.composer.membersThen', { name: pickerGroup.name, date: postDayText })}
      <section class="members" aria-label={title}>
        <div class="members-head">
          <span class="members-title">{title}</span>
          {#if everyone.length}
            <Button
              size="sm"
              variant="tinted"
              title={t('timeline.composer.membersAllHint', { date: postDayText })}
              onclick={tagEveryone}
            >
              {allTagged
                ? t('timeline.composer.membersClear')
                : t('timeline.composer.membersAll', { count: everyone.length })}
            </Button>
          {/if}
          <IconButton icon={X} size="sm" label={t('ui.close')} onclick={closeMembers} />
        </div>
        {#if members.length > 12}
          <Input
            label={t('timeline.composer.membersFilter')}
            hideLabel
            placeholder={t('timeline.composer.membersFilter')}
            icon={Search}
            bind:value={memberQuery}
            autocomplete="off"
            onkeydown={(event: KeyboardEvent) => {
              if (event.key === 'Enter') event.preventDefault();
            }}
          />
        {/if}
        {#if memberHistory.isPending}
          <p class="quiet">{t('ui.loading')}</p>
        {:else if !members.length}
          <p class="quiet">{t('timeline.composer.membersEmpty')}</p>
        {:else}
          <div class="chips">
            {#each shownMembers as person (person.uuid)}
              {@const note = notThenText(person.notThen)}
              <Chip
                label={fullName(person)}
                {note}
                avatar={{ name: fullName(person), src: mediaUrl(person.avatar) }}
                active={isTagged(person.uuid)}
                aria-pressed={isTagged(person.uuid)}
                aria-label={note ? `${fullName(person)}, ${note}` : undefined}
                onclick={() => toggleMember(person)}
              />
            {/each}
          </div>
        {/if}
      </section>
    {/if}

    {#if placeOpen}
      <Input
        label={t('timeline.composer.place')}
        hideLabel
        placeholder={t('timeline.composer.placeHint')}
        icon={MapPin}
        bind:value={place}
        bind:element={placeInput}
        maxlength={200}
        autocomplete="off"
        onkeydown={(event: KeyboardEvent) => {
          // Enter here is not «Del»
          if (event.key === 'Enter') event.preventDefault();
        }}
      >
        {#snippet end()}
          <IconButton
            icon={X}
            size="sm"
            label={t('timeline.composer.placeRemove')}
            onclick={removePlace}
          />
        {/snippet}
      </Input>
    {/if}

    {#if uploading && pending}
      <p class="uploading" role="status">
        {t('timeline.composer.uploading', { n: uploading.at, count: uploading.count })}
      </p>
    {/if}
    {#if failure}
      <div class="failure">
        <FormError message={failure} />
        {#if retryable}
          <Button
            size="sm"
            icon={RotateCw}
            disabled={pending}
            onclick={() => form?.requestSubmit()}
          >
            {t('ui.retry')}
          </Button>
        {/if}
      </div>
    {/if}
  </form>

  {#snippet footer()}
    <div class="toolbar">
      <div class="tools">
        <IconButton
          icon={ImagePlus}
          label={t('timeline.composer.addPhotos')}
          onclick={() => photos?.pick()}
        />
        <span class="touch">
          <IconButton
            icon={Camera}
            label={t('ui.photoInput.camera')}
            onclick={() => photos?.shoot()}
          />
        </span>
        <IconButton
          icon={Paperclip}
          label={t('timeline.composer.addDocument')}
          onclick={() => docInput?.click()}
        />
        <IconButton
          icon={UserPlus}
          label={t('timeline.composer.tag')}
          aria-pressed={tagOpen}
          onclick={toggleTag}
        />
        {#if group}
          <IconButton
            icon={Users}
            label={t('timeline.composer.members')}
            aria-pressed={membersOpen && memberGroup === null}
            onclick={toggleMembers}
          />
        {/if}
        <IconButton
          icon={MapPin}
          label={t('timeline.composer.addPlace')}
          aria-pressed={placeOpen}
          onclick={showPlace}
        />
        <IconButton
          icon={EyeOff}
          label={t('timeline.composer.sensitiveMark')}
          aria-pressed={sensitive}
          onclick={() => (sensitive = !sensitive)}
        />
      </div>
      <span class="wide">
        <Button variant="primary" type="submit" form={formId} loading={pending}>
          {edit ? t('timeline.composer.save') : t('timeline.composer.share')}
        </Button>
      </span>
    </div>
  {/snippet}
</Sheet>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    border-radius: var(--radius-md);
    transition:
      background var(--fast),
      outline-color var(--fast);
    outline: 2px dashed transparent;
    outline-offset: var(--s2);
  }

  .form.dragging {
    outline-color: var(--primary);
    background: var(--primary-subtle);
  }

  /* You, who it is for, and the two settings that change how it is shown */
  .author {
    display: flex;
    align-items: flex-start;
    gap: var(--s3);
    order: -2;
  }

  .who {
    display: grid;
    gap: var(--s1);
    min-width: 0;
  }

  .name {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s1);
    font-weight: 600;
    line-height: var(--leading-tight);
  }

  .name :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
  }

  .settings {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .day {
    position: relative;
    display: inline-flex;
  }

  /* The browser's date picker opens from here, under the chip */
  .day-input {
    position: absolute;
    bottom: 0;
    left: 0;
    width: 1px;
    height: 1px;
    padding: 0;
    border: 0;
    opacity: 0;
    pointer-events: none;
  }

  /* On a touch screen the tap goes to the date field itself, unseen over the chip (all but
     its ×): iOS opens its picker only for a tap on the field, not for showPicker() */
  @media (pointer: coarse) {
    .day-input {
      top: 0;
      right: 0;
      width: auto;
      height: auto;

      /* 16 px or more, or iOS zooms in on the field */
      font-size: var(--t-lg);
      pointer-events: auto;
      appearance: none;
    }

    /* Clear of the × (22 px and the chip's edge) */
    .day.set .day-input {
      right: calc(var(--s6) + var(--s1));
    }
  }

  .write {
    display: grid;
    gap: var(--s2);
  }

  .uploading {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .failure {
    display: grid;
    justify-items: start;
    gap: var(--s2);
  }

  .failure > :global(.form-error) {
    justify-self: stretch;
  }

  .photos.first {
    order: -1;
  }

  .suggestions {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .suggestion {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: var(--tap);
    padding: var(--s1) var(--s3);
    border-radius: var(--radius-md);
    text-align: left;
  }

  .suggestion:hover,
  .suggestion.active {
    background: var(--surface-hover);
  }

  /* «Velg medlemmer …» belongs to the group above it */
  .suggestion.under {
    /* Under the name: past the 30px tile and the gap after it */
    padding-left: calc(var(--s3) + var(--s8) + var(--s2));
    color: var(--text-2);
  }

  .pick-icon {
    display: inline-flex;
    color: var(--text-3);
  }

  .pick-icon :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .option {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-width: 0;
  }

  .person {
    display: grid;
    min-width: 0;
  }

  .person-name {
    font-weight: 550;
  }

  .sub {
    overflow: hidden;
    color: var(--text-3);
    font-size: var(--t-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  /* A group's members to tag, one tap each or all at once */
  .members {
    display: grid;
    gap: var(--s2);
    padding: var(--s3);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
  }

  .members-head {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .members-title {
    flex: 1;
    min-width: 0;
    color: var(--text-2);
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .quiet {
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .grow {
    flex: 1;
    min-width: 0;
  }

  /* The toolbar: tools on the left, «Del» on the right (in the header on a phone) */
  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
  }

  .tools {
    display: flex;
    align-items: center;
    gap: var(--s1);
    margin-left: calc(-1 * var(--s2));
  }

  .narrow,
  .touch {
    display: none;
  }

  /* «Ta bilde» only where there is a camera to open */
  @media (hover: none) and (pointer: coarse) {
    .touch {
      display: contents;
    }
  }

  @media (width <= 767px) {
    .narrow {
      display: contents;
    }

    .wide {
      display: none;
    }
  }
</style>
