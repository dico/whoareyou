<!--
  «Hent fra profil» (routes/contacts/import): what a LinkedIn or Facebook profile says, or a
  hit in a phone directory, read in the owner's own browser by the Chrome extension. It
  suggests who it is (`prefer`, then the profile's link in a contact field, then the name),
  lets the owner pick someone else or make a new person, and lists what the profile says next
  to what WhoareYou has: only what is new and does not clash is ticked. Facebook's family
  comes as relationships to tick. Saving opens the person. Read once: give it a new {#key}
  for another profile.
-->
<script lang="ts">
  import { untrack, type Component } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Briefcase from '@lucide/svelte/icons/briefcase';
  import Cake from '@lucide/svelte/icons/cake';
  import Check from '@lucide/svelte/icons/check';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import GraduationCap from '@lucide/svelte/icons/graduation-cap';
  import House from '@lucide/svelte/icons/house';
  import ImageIcon from '@lucide/svelte/icons/image';
  import Link from '@lucide/svelte/icons/link';
  import Mail from '@lucide/svelte/icons/mail';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import Phone from '@lucide/svelte/icons/phone';
  import UserPlus from '@lucide/svelte/icons/user-plus';
  import Users from '@lucide/svelte/icons/users';
  import type { ContactProfile } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery, fieldTypesQuery, profileQuery } from '#lib/api/queries/contacts.ts';
  import { groupDirectoryQuery } from '#lib/api/queries/groups.ts';
  import {
    addAddress,
    addField,
    addMembership,
    addPhotoFromUrl,
    addRelationship,
    createPerson,
    groupFinder,
    importProfile,
    profileLinksQuery,
    updateMembership,
    updatePerson,
    type ImportStep
  } from '#lib/api/queries/profile-import.ts';
  import { graphQuery, relationshipTypesQuery } from '#lib/api/queries/relationships.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import PersonPicker from '#lib/domain/PersonPicker.svelte';
  import { contextText, fullName, type PickPerson, type Picked } from '#lib/domain/people.ts';
  import {
    addressState,
    addressText,
    birthdayState,
    DIRECTORY_NAMES,
    contactState,
    endDate,
    familyChoice,
    groupKey,
    linkState,
    membershipState,
    nameMatches,
    placeState,
    related,
    schoolDates,
    startDate,
    type ImportedProfile,
    type RowState,
    type YearMonth
  } from '#lib/domain/profile-import.ts';
  import {
    choiceFromKey,
    choiceKey,
    choiceOptions,
    rowFor,
    splitName
  } from '#lib/domain/relations.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import Checkbox from '#lib/ui/Checkbox.svelte';
  import { formatList, formatLongDate, formatMonthYear } from '#lib/ui/format.ts';
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  type Props = {
    incoming: ImportedProfile;
    /** Who it is, when the page knows it already (a directory hit with their phone). */
    prefer?: PickPerson | null;
  };
  const props: Props = $props();
  // Read once: the page gives a new component for another profile
  const incoming = untrack(() => props.incoming);

  const site =
    incoming.source === 'facebook'
      ? 'Facebook'
      : incoming.source === 'linkedin'
        ? 'LinkedIn'
        : DIRECTORY_NAMES[incoming.source];
  const fromDirectory = incoming.source !== 'facebook' && incoming.source !== 'linkedin';
  const on = true;

  // The profile's link and its family's: who has them as a contact field
  const urls = incoming
    ? [incoming.url, ...incoming.family.flatMap((r) => (r.url ? [r.url] : []))]
    : [];

  const graph = createQuery(() => ({ ...graphQuery(), enabled: on }));
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: on }));
  const links = createQuery(() => ({ ...profileLinksQuery(urls), enabled: on }));
  const fieldTypes = createQuery(() => ({ ...fieldTypesQuery(), enabled: on }));
  const groups = createQuery(() => ({ ...groupDirectoryQuery(), enabled: on }));
  const types = createQuery(() => ({ ...relationshipTypesQuery(), enabled: on }));
  const save = createMutation(() => importProfile);

  /** Everyone you can see, yourself included (the graph has you; the person list does not). */
  const people = $derived<PickPerson[]>(
    (graph.data?.people ?? []).map((p) => ({
      uuid: p.uuid,
      first_name: p.first_name,
      last_name: p.last_name,
      avatar: p.avatar
    }))
  );
  const contextOf = (uuid: string) =>
    contextText(directory.data?.people.find((p) => p.uuid === uuid)?.context ?? null);
  // A failed lookup by link only means no match by link
  const ready = $derived(graph.isSuccess && !links.isPending);
  const linked = (url: string | null) =>
    url ? (links.data?.links.find((l) => l.url === url)?.people ?? []) : [];

  // ── Who ────────────────────────────────────────────────────────────────────

  type Candidate = PickPerson & { reason: 'link' | 'name' };

  const candidates = $derived.by((): Candidate[] => {
    const byLink = linked(incoming.url);
    if (byLink.length) return byLink.map((p) => ({ ...p, reason: 'link' as const }));
    return nameMatches(incoming.name, people)
      .slice(0, 6)
      .map((p) => ({ ...p, reason: 'name' as const }));
  });
  const suggested = $derived(
    candidates[0]?.reason === 'link' || candidates.length === 1 ? (candidates[0] ?? null) : null
  );

  /** The owner's choice; null follows the suggestion (or a new person when there is none). */
  let picked = $state<PickPerson | 'new' | null>(untrack(() => props.prefer ?? null));
  const target = $derived<PickPerson | 'new'>(picked ?? suggested ?? 'new');
  const targetUuid = $derived(target === 'new' ? null : target.uuid);

  const split = splitName(incoming.name ?? '');
  let firstName = $state(split.first_name);
  let lastName = $state(split.last_name ?? '');
  const nameError = $derived(
    target === 'new' && !firstName.trim() ? t('people.import.nameMissing') : undefined
  );

  /** The owner's ticks; a row not here follows its default. */
  let ticks = $state<Record<string, boolean>>({});

  function choose(next: PickPerson | 'new') {
    picked = next;
    ticks = {};
  }

  /** Shown in the list: the candidates, and someone picked with the search. */
  const shown = $derived.by((): Candidate[] => {
    const other = picked;
    if (!other || other === 'new' || candidates.some((c) => c.uuid === other.uuid)) {
      return candidates;
    }
    return [...candidates, { ...other, reason: 'name' }];
  });

  const current = createQuery(() => ({
    ...profileQuery(targetUuid ?? ''),
    enabled: !!targetUuid
  }));
  /** What WhoareYou has about them; null for a new person. */
  const have = $derived<ContactProfile | null>(targetUuid ? (current.data ?? null) : null);
  const loaded = $derived(ready && (!targetUuid || current.isSuccess));
  const targetName = $derived(
    target === 'new'
      ? [firstName.trim(), lastName.trim()].filter(Boolean).join(' ')
      : fullName(target)
  );

  // ── What ───────────────────────────────────────────────────────────────────

  type Group = (name: string, type: 'company' | 'school') => Promise<string>;
  /** A line added to the person's notes; the lines of one save build on each other. */
  type Note = (uuid: string, line: string) => Promise<unknown>;
  type Item = {
    key: string;
    icon: Component;
    title: string;
    value: string;
    sub?: string | null;
    /** What saving it makes: a new group in Grupper, or a place in one that is there. */
    hint?: string | null;
    now?: string | null;
    /** Ticking it changes what is there now («Erstatter …»), it does not add one more. */
    replaces?: boolean;
    state: RowState;
    photo?: { now: string | null; next: string };
    run: (uuid: string, group: Group, note: Note) => Promise<unknown>;
  };

  const period = (from: YearMonth | null, to: YearMonth | null, current: boolean) => {
    const part = (ym: YearMonth) =>
      ym.month ? formatMonthYear(new Date(ym.year, ym.month - 1, 1)) : String(ym.year);
    const end = current ? t('people.import.present') : to ? part(to) : null;
    if (!from) return end && !current ? end : null;
    return end ? `${part(from)} – ${end}` : part(from);
  };
  const years = (a: number | null, b: number | null) =>
    a && b && a !== b ? `${a} – ${b}` : a || b ? String(a ?? b) : null;

  const items = $derived.by((): Item[] => {
    if (!loaded) return [];
    const out: Item[] = [];
    const person = have?.person ?? null;

    const fieldType = fieldTypes.data?.types.find((ft) => ft.name === incoming.source);
    if (fieldType) {
      const link = linkState(incoming, have?.fields ?? []);
      out.push({
        key: 'link',
        icon: Link,
        title: t('people.import.link', { site }),
        value: incoming.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''),
        now: link.now,
        state: link.state,
        run: (uuid) => addField(uuid, fieldType.id, incoming.url)
      });
    }

    const fields = have?.fields ?? [];
    const phoneType = fieldTypes.data?.types.find((ft) => ft.name === 'phone');
    if (phoneType) {
      incoming.phones.forEach((phone, i) => {
        out.push({
          key: `phone-${i}`,
          icon: Phone,
          title: t('people.import.phone'),
          value: phone.label ? `${phone.value} (${phone.label})` : phone.value,
          state: contactState('phone', phone.value, fields),
          run: (uuid) => addField(uuid, phoneType.id, phone.value, phone.label)
        });
      });
    }
    const emailType = fieldTypes.data?.types.find((ft) => ft.name === 'email');
    if (emailType) {
      incoming.emails.forEach((email, i) => {
        out.push({
          key: `email-${i}`,
          icon: Mail,
          title: t('people.import.email'),
          value: email,
          state: contactState('email', email, fields),
          run: (uuid) => addField(uuid, emailType.id, email)
        });
      });
    }

    if (incoming.photo) {
      const photo = incoming.photo;
      const now = mediaUrl(person?.avatar ?? null);
      out.push({
        key: 'photo',
        icon: ImageIcon,
        title: t('people.import.photo'),
        value: '',
        state: now ? 'differs' : 'new',
        photo: { now, next: photo },
        run: (uuid) => addPhotoFromUrl(uuid, photo, !!now)
      });
    }

    // «Bor i Rissa, Trøndelag, Norge» is a place, not an address: a line in the notes, as
    // «Fra». Not ticked when they have an address somewhere else.
    if (incoming.location) {
      const place = incoming.location;
      const line = t('people.import.placeNote', { place });
      const where = placeState(place, have?.addresses ?? []);
      out.push({
        key: 'place',
        icon: MapPin,
        title: t('people.import.place'),
        value: place,
        sub: t('people.import.toNotes'),
        now: where.state === 'differs' ? where.now : null,
        state:
          (person?.notes ?? '').includes(line) || where.state === 'same' ? 'same' : where.state,
        run: (uuid, _group, note) => note(uuid, line)
      });
    }

    // A phone directory's address is a real one: it goes in as an address, not in the notes
    if (incoming.address) {
      const address = incoming.address;
      const where = addressState(address, have?.addresses ?? []);
      out.push({
        key: 'address',
        icon: MapPin,
        title: t('people.import.address'),
        value: addressText(address),
        sub: where.state === 'differs' ? t('people.import.addressAdds') : null,
        now: where.now,
        state: where.state,
        run: (uuid) =>
          addAddress(uuid, {
            street: address.street,
            postal_code: address.postal_code,
            city: address.city
          })
      });
    }

    if (incoming.birthday) {
      const b = incoming.birthday;
      const day = new Date(b.year ?? 2000, b.month - 1, b.day);
      const shownDay = (d: Date, withYear: boolean) => formatLongDate(d, withYear);
      const nowDay =
        person?.birth_day && person.birth_month
          ? shownDay(
              new Date(person.birth_year ?? 2000, person.birth_month - 1, person.birth_day),
              person.birth_year !== null
            )
          : null;
      out.push({
        key: 'birthday',
        icon: Cake,
        title: t('people.import.birthday'),
        value: shownDay(day, b.year !== null),
        now: nowDay,
        state: birthdayState(b, person),
        replaces: birthdayState(b, person) === 'differs',
        run: (uuid) =>
          updatePerson(uuid, {
            birth_day: b.day,
            birth_month: b.month,
            ...(b.year !== null ? { birth_year: b.year } : {})
          })
      });
    }

    if (incoming.hometown) {
      const line = t('people.import.hometownNote', { place: incoming.hometown });
      out.push({
        key: 'hometown',
        icon: House,
        title: t('people.import.hometown'),
        value: incoming.hometown,
        sub: t('people.import.toNotes'),
        state: (person?.notes ?? '').includes(line) ? 'same' : 'new',
        run: (uuid, _group, note) => note(uuid, line)
      });
    }

    const memberships = have?.groups ?? [];
    // Saving puts them in the workplace or school as a group in Grupper: one that is there
    // (by its name, as groupFinder finds it) or a new one
    const groupHint = (name: string, type: 'company' | 'school') => {
      const there = (groups.data?.groups ?? []).find((g) => groupKey(g.name) === groupKey(name));
      return there
        ? t('people.import.inGroup', { name: there.name })
        : t(type === 'school' ? 'people.import.newSchool' : 'people.import.newWorkplace');
    };
    // Two roles that clash with the same one: only the first changes it, the next is added
    const claimed: number[] = [];
    incoming.jobs.forEach((job, i) => {
      const found = membershipState(job.company, job.title, job.current, memberships);
      const taken =
        found.state === 'differs' && !!found.link && claimed.includes(found.link.link_id);
      if (found.state === 'differs' && found.link) claimed.push(found.link.link_id);
      const { state, link } = taken ? { state: 'new' as const, link: null } : found;
      const values = {
        title: job.title,
        start_date: startDate(job.start),
        end_date: job.current ? null : endDate(job.end)
      };
      out.push({
        key: `job-${i}`,
        icon: Briefcase,
        title: job.title ?? job.company,
        value: job.title ? job.company : '',
        sub: period(job.start, job.end, job.current),
        hint: state === 'differs' ? null : groupHint(job.company, 'company'),
        now: state === 'differs' ? (link?.title ?? link?.company_name ?? null) : null,
        replaces: state === 'differs',
        state,
        run: async (uuid, group) =>
          state === 'differs' && link
            ? updateMembership(link.link_id, { title: values.title, start_date: values.start_date })
            : addMembership(uuid, await group(job.company, 'company'), values)
      });
    });

    incoming.education.forEach((school, i) => {
      const { state } = membershipState(school.school, school.degree, false, memberships, true);
      out.push({
        key: `school-${i}`,
        icon: GraduationCap,
        title: school.school,
        value: school.degree ?? '',
        sub: years(school.start_year, school.end_year),
        hint: groupHint(school.school, 'school'),
        state,
        run: async (uuid, group) =>
          addMembership(uuid, await group(school.school, 'school'), {
            title: school.degree,
            ...schoolDates(school)
          })
      });
    });

    return out;
  });

  const offered = $derived(items.filter((i) => i.state !== 'same'));
  const already = $derived(items.filter((i) => i.state === 'same'));
  const ticked = (key: string, state: RowState) => ticks[key] ?? state === 'new';

  // ── Family (Facebook) ──────────────────────────────────────────────────────

  /** The owner's pick per relative; a relative not here follows the match. */
  let relativePick = $state<Record<number, Picked | null>>({});
  let relativeType = $state<Record<number, string>>({});

  const relationOptions = $derived([
    { value: '', label: t('people.import.relationPick') },
    ...choiceOptions(types.data?.types ?? []).map((o) => ({ value: o.value, label: o.label }))
  ]);

  const relatives = $derived.by(() => {
    if (!ready) return [];
    const known = new Set((types.data?.types ?? []).map((ty) => ty.name));
    return incoming.family.map((r, i) => {
      const byLink = linked(r.url);
      const matches = byLink.length ? byLink : nameMatches(r.name, people);
      const pick =
        relativePick[i] !== undefined
          ? relativePick[i]
          : matches.length === 1
            ? { person: matches[0] }
            : null;
      const guessed = familyChoice(r.relation);
      const choice = relativeType[i] ?? (guessed ? choiceKey(guessed) : '');
      const usable = choice !== '' && known.has(choiceFromKey(choice).type);
      const member = pick && 'person' in pick ? pick.person.uuid : null;
      const self = !!member && member === targetUuid;
      const linkedAlready =
        !!member && !!targetUuid && related(targetUuid, member, graph.data?.relationships ?? []);
      return {
        index: i,
        key: `relative-${i}`,
        relative: r,
        matches,
        byLink: byLink.length > 0,
        pick,
        choice,
        self,
        linkedAlready,
        possible: !!pick && usable && !self && !linkedAlready
      };
    });
  });

  // ── Save ───────────────────────────────────────────────────────────────────

  const count = $derived(
    offered.filter((i) => ticked(i.key, i.state)).length +
      relatives.filter((r) => r.possible && (ticks[r.key] ?? true)).length
  );

  async function submit() {
    if (nameError || !count) return;
    const group = groupFinder(groups.data?.groups ?? [], groupKey);
    const facebook = fieldTypes.data?.types.find((ft) => ft.name === 'facebook');
    let notes = targetUuid ? (have?.person?.notes ?? '') : '';
    const note: Note = (uuid, line) => {
      notes = notes
        ? `${notes}
${line}`
        : line;
      return updatePerson(uuid, { notes });
    };
    const steps: ImportStep[] = offered
      .filter((i) => ticked(i.key, i.state))
      .map((i) => ({
        label: i.value ? `${i.title} (${i.value})` : i.title,
        run: (uuid) => i.run(uuid, group, note)
      }));
    for (const r of relatives) {
      if (!r.possible || !(ticks[r.key] ?? true) || !r.pick) continue;
      const pick = r.pick;
      const choice = choiceFromKey(r.choice);
      steps.push({
        label: r.relative.name,
        run: async (uuid) => {
          let member: string;
          if ('person' in pick) member = pick.person.uuid;
          else {
            member = await createPerson(splitName(pick.newName));
            if (facebook && r.relative.url) await addField(member, facebook.id, r.relative.url);
          }
          await addRelationship(rowFor(uuid, member, choice));
        }
      });
    }
    try {
      const done = await save.mutateAsync({
        person: targetUuid ?? { first_name: firstName.trim(), last_name: lastName.trim() || null },
        steps
      });
      const saved = steps.length - done.failed.length;
      if (done.failed.length) {
        toast(
          t('people.import.someFailed', {
            list: formatList(done.failed.map((f) => f.label)),
            reason: errorText(done.failed[0]?.error)
          }),
          { tone: 'bad' }
        );
      } else {
        toast(t('people.import.saved', { count: saved, name: targetName }), { tone: 'ok' });
      }
      await goto(resolve('/contacts/[uuid=uuid]', { uuid: done.uuid }));
    } catch (err) {
      // Only making the new person can fail here
      toast(t('ui.failed', { reason: errorText(err) }), { tone: 'bad' });
    }
  }
</script>

<form
  class="layout"
  aria-label={t('people.import.title')}
  onsubmit={(e) => {
    e.preventDefault();
    void submit();
  }}
>
  <Card pad>
    <div class="profile">
      <Avatar name={incoming.name ?? site} src={incoming.photo} size="xl" />
      <div class="profile-text">
        <h2 class="profile-name">{incoming.name ?? site}</h2>
        {#if incoming.headline}<p class="muted">{incoming.headline}</p>{/if}
        <p class="from">
          {t('people.import.from', { site })}
          <!-- eslint-disable svelte/no-navigation-without-resolve -- the profile on its own site -->
          <a class="out" href={incoming.url} target="_blank" rel="noopener noreferrer">
            {fromDirectory ? t('people.import.openHit') : t('people.import.openProfile')}
            <ExternalLink size={14} aria-hidden="true" />
          </a>
          <!-- eslint-enable svelte/no-navigation-without-resolve -->
        </p>
      </div>
    </div>
  </Card>

  <Card title={t('people.import.who')}>
    <div class="who">
      {#if !ready}
        <Skeleton lines={2} />
      {:else}
        {#if !suggested && candidates.length > 1 && picked === null}
          <p class="note">{t('people.import.several')}</p>
        {:else if !candidates.length && picked === null}
          <p class="note">{t('people.import.noMatch')}</p>
        {/if}
        <div class="choices" role="radiogroup" aria-label={t('people.import.who')}>
          {#each shown as c (c.uuid)}
            {@const selected = target !== 'new' && target.uuid === c.uuid}
            <button
              type="button"
              class="choice"
              class:selected
              role="radio"
              aria-checked={selected}
              onclick={() => choose(c)}
            >
              <Avatar name={fullName(c)} src={mediaUrl(c.avatar)} size="md" />
              <span class="choice-text">
                <span class="choice-name">{fullName(c)}</span>
                {#if contextOf(c.uuid)}<span class="muted small">{contextOf(c.uuid)}</span>{/if}
              </span>
              {#if candidates.includes(c)}
                <Tag tone={c.reason === 'link' ? 'primary' : 'neutral'}>
                  {c.reason === 'link' ? t('people.import.byLink') : t('people.import.byName')}
                </Tag>
              {/if}
              {#if selected}<Check class="tick" aria-hidden="true" />{/if}
            </button>
          {/each}
          <button
            type="button"
            class="choice"
            class:selected={target === 'new'}
            role="radio"
            aria-checked={target === 'new'}
            onclick={() => choose('new')}
          >
            <span class="new-icon"><UserPlus /></span>
            <span class="choice-text">
              <span class="choice-name">{t('people.import.newPerson')}</span>
              {#if incoming.name}<span class="muted small">{incoming.name}</span>{/if}
            </span>
            {#if target === 'new'}<Check class="tick" aria-hidden="true" />{/if}
          </button>
        </div>

        {#if target === 'new'}
          <div class="names">
            <Input
              label={t('people.import.firstName')}
              bind:value={firstName}
              error={nameError}
              maxlength={100}
            />
            <Input
              label={t('people.import.lastName')}
              bind:value={lastName}
              maxlength={100}
              optional
            />
          </div>
        {/if}

        <PersonPicker
          label={t('people.import.other')}
          hint={t('people.import.otherHint')}
          {people}
          exclude={shown.map((c) => c.uuid)}
          bind:value={
            () => null,
            (v: Picked | null) => {
              if (!v) return;
              if ('person' in v) choose(v.person);
              else {
                const name = splitName(v.newName);
                firstName = name.first_name;
                lastName = name.last_name ?? '';
                choose('new');
              }
            }
          }
        />
      {/if}
    </div>
  </Card>

  <Card title={t('people.import.what')} flush>
    {#if !loaded}
      <div class="pad"><Skeleton lines={3} /></div>
    {:else if !offered.length}
      <p class="pad muted">{t('people.import.nothingNew')}</p>
    {:else}
      <ul class="rows">
        {#each offered as item (item.key)}
          {@const Icon = item.icon}
          <li class="row" class:differs={item.state === 'differs'}>
            <Checkbox
              label={item.title}
              hideLabel
              bind:checked={
                () => ticked(item.key, item.state), (v: boolean) => (ticks[item.key] = v)
              }
            />
            <span class="row-icon"><Icon aria-hidden="true" /></span>
            <div class="row-text">
              <span class="row-title">
                {item.title}
                {#if item.state === 'differs'}<Tag tone="accent">
                    {t('people.import.differs')}
                  </Tag>{/if}
              </span>
              {#if item.photo}
                <span class="photos">
                  {#if item.photo.now}
                    <span class="photo">
                      <Avatar name={targetName} src={item.photo.now} size="lg" />
                      <span class="muted small">{t('people.import.photoNow')}</span>
                    </span>
                  {/if}
                  <span class="photo">
                    <Avatar name={incoming.name ?? targetName} src={item.photo.next} size="lg" />
                    <span class="muted small">{t('people.import.photoNew')}</span>
                  </span>
                </span>
              {/if}
              {#if item.value}<span class="row-value">{item.value}</span>{/if}
              {#if item.sub}<span class="muted small">{item.sub}</span>{/if}
              {#if item.hint}<span class="muted small">{item.hint}</span>{/if}
              {#if item.now}
                <span class="now small">
                  {t(item.replaces ? 'people.import.replaces' : 'people.import.now', {
                    value: item.now
                  })}
                </span>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {/if}
    {#if loaded && already.length}
      <p class="already small muted">
        <Check aria-hidden="true" />
        {t('people.import.already', {
          list: formatList(already.map((i) => (i.value ? `${i.title} (${i.value})` : i.title)))
        })}
      </p>
    {/if}
    {#if loaded && incoming.source === 'linkedin' && !incoming.phones.length && !incoming.emails.length}
      <p class="already small muted">{t('people.import.contactOpen')}</p>
    {/if}
  </Card>

  {#if incoming.source === 'facebook' && (incoming.family.length || incoming.familyCount)}
    <Card
      title={t('people.import.family')}
      icon={Users}
      count={incoming.family.length || undefined}
    >
      <div class="family">
        {#if !incoming.family.length}
          <p class="note">
            {#if incoming.familyCount}{t('people.import.familyCount', {
                count: incoming.familyCount
              })}{/if}
            {t('people.import.familyOpen')}
          </p>
        {:else if !ready}
          <Skeleton lines={3} />
        {:else}
          <p class="muted">{t('people.import.familyHint', { name: targetName || site })}</p>
          <ul class="rows relatives">
            {#each relatives as r (r.key)}
              {@const bare = r.linkedAlready || r.self}
              <li class="row relative">
                <Checkbox
                  label={r.relative.name}
                  hideLabel
                  disabled={!r.possible}
                  bind:checked={
                    () => r.possible && (ticks[r.key] ?? true), (v: boolean) => (ticks[r.key] = v)
                  }
                />
                <div class="relative-main">
                  <div class="row-text">
                    <span class="row-title">{r.relative.name}</span>
                    <span class="muted small">
                      {[
                        r.relative.relation,
                        r.linkedAlready
                          ? t('people.import.linked')
                          : r.self
                            ? t('people.import.sameAsTarget')
                            : null
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                  <!-- Who it is stays changeable, also when they are linked already or are
                         the person themselves: nothing is saved before «Lagre» -->
                  {#if !bare || relativePick[r.index] !== undefined}
                    <div class="relative-controls" class:bare>
                      {#if !bare}
                        <Select
                          label={t('people.import.relation')}
                          options={relationOptions}
                          bind:value={() => r.choice, (v: string) => (relativeType[r.index] = v)}
                        />
                      {/if}
                      {#if r.pick}
                        <div class="member">
                          {#if 'person' in r.pick}
                            <Avatar
                              name={fullName(r.pick.person)}
                              src={mediaUrl(r.pick.person.avatar)}
                              size="sm"
                            />
                            <span class="member-name">{fullName(r.pick.person)}</span>
                          {:else}
                            <span class="new-icon small-icon"><UserPlus /></span>
                            <span class="member-name">
                              {t('people.relation.newPerson', { name: r.pick.newName })}
                            </span>
                          {/if}
                          <Button
                            size="sm"
                            variant="ghost"
                            onclick={() => (relativePick[r.index] = null)}
                          >
                            {t('people.import.change')}
                          </Button>
                        </div>
                      {:else}
                        <div class="member-pick">
                          <PersonPicker
                            label={t('people.import.whoIs')}
                            {people}
                            exclude={targetUuid ? [targetUuid] : []}
                            bind:value={
                              () => null, (v: Picked | null) => (relativePick[r.index] = v)
                            }
                          />
                          <Button
                            icon={UserPlus}
                            onclick={() => (relativePick[r.index] = { newName: r.relative.name })}
                          >
                            {t('people.import.newPerson')}
                          </Button>
                        </div>
                      {/if}
                    </div>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
          {#if incoming.familyCount && incoming.familyCount > incoming.family.length}
            <p class="note">{t('people.import.familyOpen')}</p>
          {/if}
        {/if}
      </div>
    </Card>
  {/if}

  <div class="actions">
    <Button
      variant="primary"
      type="submit"
      icon={Check}
      loading={save.isPending}
      disabled={!loaded || !count || !!nameError}
    >
      {t('people.import.save')}
    </Button>
  </div>
</form>

<style>
  .layout {
    display: grid;
    gap: var(--s4);
    max-width: 44rem;
  }

  .profile {
    display: flex;
    gap: var(--s4);
    align-items: center;
  }

  .profile-text {
    display: grid;
    gap: var(--s1);
    min-width: 0;
  }

  .profile-name {
    margin: 0;
    font-size: var(--t-lg);
  }

  .profile-text p {
    margin: 0;
  }

  .from {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1) var(--s3);
    align-items: baseline;
    color: var(--text-2);
  }

  .out {
    display: inline-flex;
    gap: var(--s1);
    align-items: center;
    color: var(--primary);
    font-weight: 550;
  }

  .muted {
    color: var(--text-2);
  }

  .small {
    font-size: var(--t-sm);
  }

  .note {
    margin: 0;
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    color: var(--text-2);
  }

  .who,
  .family {
    display: grid;
    gap: var(--s4);
    padding: 0 var(--card-pad) var(--card-pad);
  }

  .family > p {
    margin: 0;
  }

  .choices {
    display: grid;
    gap: var(--s2);
  }

  .choice {
    display: flex;
    gap: var(--s3);
    align-items: center;
    width: 100%;
    min-height: 3.25rem;
    padding: var(--s2) var(--s3);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .choice:hover {
    background: var(--surface-2);
  }

  .choice.selected {
    border-color: var(--primary);
    background: var(--primary-subtle);
  }

  .choice :global(.tick) {
    flex-shrink: 0;
    width: var(--icon-md, 18px);
    height: var(--icon-md, 18px);
    color: var(--primary);
  }

  .choice-text {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .choice-name {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .new-icon {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: var(--radius-full);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .new-icon.small-icon {
    width: 26px;
    height: 26px;
  }

  .new-icon :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .names {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--s3);
  }

  .pad {
    margin: 0;
    padding: 0 var(--card-pad) var(--card-pad);
  }

  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: flex;
    gap: var(--s3);
    align-items: flex-start;
    padding: var(--s3) var(--card-pad);
    border-top: var(--hairline) solid var(--border);
  }

  .row :global(.check) {
    min-height: 0;
    padding-top: calc(var(--s1) / 2);
  }

  .row-icon {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    padding-top: calc(var(--s1) / 2);
    color: var(--text-3);
  }

  .row-icon :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .row-text {
    display: grid;
    gap: calc(var(--s1) / 2);
    flex: 1;
    min-width: 0;
  }

  .row-title {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    align-items: center;
    font-weight: 550;
  }

  .row-value {
    overflow-wrap: anywhere;
  }

  .now {
    color: var(--text-2);
    font-style: italic;
  }

  .photos {
    display: flex;
    gap: var(--s4);
    padding-top: var(--s1);
  }

  .photo {
    display: grid;
    justify-items: center;
    gap: var(--s1);
  }

  .already {
    display: flex;
    gap: var(--s2);
    align-items: flex-start;
    margin: 0;
    padding: var(--s3) var(--card-pad) var(--card-pad);
    border-top: var(--hairline) solid var(--border);
  }

  .already :global(svg) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
    margin-top: calc(var(--s1) / 2);
    color: var(--ok, var(--primary));
  }

  .relatives {
    margin: 0 calc(-1 * var(--card-pad));
  }

  .relative-main {
    display: grid;
    gap: var(--s2);
    flex: 1;
    min-width: 0;
  }

  .relative-controls {
    display: grid;
    grid-template-columns: minmax(9rem, 12rem) 1fr;
    gap: var(--s2);
    align-items: end;
  }

  .relative-controls.bare {
    grid-template-columns: 1fr;
  }

  .member {
    display: flex;
    gap: var(--s2);
    align-items: center;
    min-height: var(--control-h);
    min-width: 0;
  }

  .member-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .member-pick {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--s2);
    align-items: end;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  @media (width <= 639px) {
    .names,
    .relative-controls {
      grid-template-columns: 1fr;
    }

    .profile {
      align-items: flex-start;
    }
  }
</style>
