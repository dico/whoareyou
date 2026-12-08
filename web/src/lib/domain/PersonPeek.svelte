<!--
  Hurtigvisning: a person in a panel over the page, so names in a list can be looked at
  without leaving it (the owner's feedback on Opprydding, 8 December). On a computer it is a
  panel at the right that leaves the page usable beside it; on a phone a sheet from the
  bottom. The picture (it opens the viewer), name, how you know them, age and birthday,
  contact info to call, mail or copy, the closest family as rows that peek in turn (with a
  way back), groups, and «Åpne siden». Opened with peek(uuid) (peek.svelte.ts) and mounted once
  in the app layout; it uses the person page's query, so what it shows is cached. The frame
  is PeekPanel: Escape, ×, a press outside (phone) or going to another page closes it.
-->
<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { createQuery } from '@tanstack/svelte-query';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import AtSign from '@lucide/svelte/icons/at-sign';
  import Cake from '@lucide/svelte/icons/cake';
  import Copy from '@lucide/svelte/icons/copy';
  import Globe from '@lucide/svelte/icons/globe';
  import Mail from '@lucide/svelte/icons/mail';
  import Phone from '@lucide/svelte/icons/phone';
  import type { Component } from 'svelte';
  import type { ContactField, ContactProfile } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { profileQuery } from '#lib/api/queries/contacts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { copyText } from '#lib/ui/clipboard.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { ageOn, formatLongDate, nextBirthday } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import PeekPanel from '#lib/ui/PeekPanel.svelte';
  import PhotoViewer from '#lib/ui/PhotoViewer.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { fieldHref, fieldText } from './contact-info.ts';
  import { groupIcon } from './groups.ts';
  import { contextText, fullName, relationLabel } from './people.ts';
  import { closePeek, peekBack, peekInto, peekLink, peekState } from './peek.svelte.ts';

  const uuid = $derived(peekState.stack.at(-1) ?? '');
  const open = $derived(uuid !== '');
  const profile = createQuery(() => ({ ...profileQuery(uuid), enabled: open }));
  const data = $derived(open ? profile.data : undefined);
  const person = $derived(data?.person);
  const name = $derived(person ? fullName(person) : '');
  const notFound = $derived(profile.error instanceof ApiError && profile.error.status === 404);
  const pageHref = $derived(open ? resolve('/contacts/[uuid=uuid]', { uuid }) : '');

  /** «Forelder til Line · 9 år · Trondheim», as on the person page. */
  function lineOf(d: ContactProfile): string {
    const p = d.person;
    const parts = [
      p.nickname ? `«${p.nickname}»` : '',
      p.is_self ? t('people.profile.you') : contextText(p.context)
    ];
    if (p.birth_year && !p.deceased_date) {
      parts.push(t('people.profile.age', { age: ageOn(p.birth_year, p.birth_month, p.birth_day) }));
    }
    if (p.deceased_date) {
      const died = new Date(p.deceased_date).getFullYear();
      parts.push(p.birth_year ? `${p.birth_year}–${died}` : `† ${died}`);
    }
    const home =
      d.addresses.find((a) => !a.moved_out_at && a.is_primary) ??
      d.addresses.find((a) => !a.moved_out_at);
    if (home?.city) parts.push(home.city);
    return parts.filter(Boolean).join(' · ');
  }

  /** «12. mars · Fyller 35 om 20 dager». */
  function birthdayOf(p: ContactProfile['person']): string | null {
    if (!p.birth_day || !p.birth_month) return null;
    const date = formatLongDate(
      new Date(p.birth_year ?? 2000, p.birth_month - 1, p.birth_day),
      Boolean(p.birth_year)
    );
    if (p.deceased_date) return date;
    const next = nextBirthday(p.birth_day, p.birth_month, p.birth_year);
    const age = next.age;
    const when =
      next.inDays === 0
        ? age
          ? t('people.profile.turnsToday', { age })
          : t('people.profile.birthdayToday')
        : next.inDays === 1
          ? age
            ? t('people.profile.turnsTomorrow', { age })
            : t('people.profile.birthdayTomorrow')
          : age
            ? t('people.profile.turns', { age, days: next.inDays })
            : t('people.profile.birthdayIn', { days: next.inDays });
    return `${date} · ${when}`;
  }

  /** The closest first (as the family card), then the rest of the family. */
  const CLOSEST = [
    'spouse',
    'partner',
    'cohabitant',
    'boyfriend_girlfriend',
    'parent',
    'stepparent',
    'child',
    'stepchild',
    'sibling'
  ];
  const rank = (type: string) => {
    const at = CLOSEST.indexOf(type);
    return at < 0 ? CLOSEST.length : at;
  };
  const MAX_FAMILY = 8;
  const family = $derived(
    (data?.relations ?? [])
      .filter((r) => r.category === 'family')
      .sort((a, b) => rank(a.type) - rank(b.type))
  );

  function iconOf(type: string): Component {
    if (type === 'phone') return Phone;
    if (type === 'email') return Mail;
    if (type === 'website') return Globe;
    return AtSign;
  }

  async function copy(field: ContactField) {
    const ok = await copyText(field.value);
    toast(ok ? t('people.info.copied', { value: fieldText(field) }) : t('people.info.copyFailed'), {
      tone: ok ? 'ok' : 'bad'
    });
  }

  // The profile pictures, large.
  let photosOpen = $state(false);
  const photos = $derived.by(() => {
    if (!data) return [];
    if (data.photos.length) {
      return data.photos.map((p) => ({
        src: mediaUrl(p.file_path),
        thumb: mediaUrl(p.thumbnail_path ?? p.file_path),
        alt: name
      }));
    }
    return data.person.avatar ? [{ src: mediaUrl(data.person.avatar), alt: name }] : [];
  });

  afterNavigate(() => closePeek());
</script>

<PeekPanel
  {open}
  label={name ? t('people.peek.of', { name }) : t('people.peek.title')}
  kicker={t('people.peek.title')}
  current={uuid}
  backLabel={t('people.peek.back')}
  onback={peekState.stack.length > 1 ? peekBack : undefined}
  onclose={closePeek}
>
  {#if data && person}
    {@const line = lineOf(data)}
    {@const birthday = birthdayOf(person)}
    <div class="hero">
      {#if photos.length}
        <button
          type="button"
          class="portrait"
          aria-label={t('people.photos.open', { name })}
          onclick={() => (photosOpen = true)}
        >
          <Avatar {name} src={mediaUrl(person.avatar)} size="xl" />
        </button>
      {:else}
        <Avatar {name} src={mediaUrl(person.avatar)} size="xl" />
      {/if}
      <div class="who">
        <h2>{name}</h2>
        {#if line}<p class="line">{line}</p>{/if}
        {#if birthday}<p class="birthday"><Cake aria-hidden="true" />{birthday}</p>{/if}
      </div>
    </div>

    <Button variant="tinted" full href={pageHref} iconEnd={ArrowRight}>
      {t('people.peek.open')}
    </Button>

    {#if data.fields.length}
      <section class="part">
        <h3>{t('people.info.title')}</h3>
        <ul class="fields">
          {#each data.fields as field (field.id)}
            {@const Icon = iconOf(field.type)}
            {@const href = fieldHref(field)}
            <li>
              <Icon class="icon" aria-hidden="true" />
              {#if href}
                <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- tel:, mailto: or another site -->
                <a class="value" {href} target={field.type === 'website' ? '_blank' : undefined}>
                  {fieldText(field)}
                </a>
              {:else}
                <span class="value">{fieldText(field)}</span>
              {/if}
              {#if field.label}<span class="label">{field.label}</span>{/if}
              <span class="end">
                <IconButton
                  icon={Copy}
                  size="sm"
                  label={t('people.info.copyValue', { value: fieldText(field) })}
                  onclick={() => copy(field)}
                />
              </span>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if family.length}
      <section class="part">
        <h3>{t('people.profile.family')}</h3>
        <div class="rows">
          <List label={t('people.profile.family')}>
            {#each family.slice(0, MAX_FAMILY) as r (r.relationship_id)}
              <Row
                title={fullName(r.person)}
                sub={r.person.deceased ? `${relationLabel(r.type)} · †` : relationLabel(r.type)}
                href={resolve('/contacts/[uuid=uuid]', { uuid: r.person.uuid })}
                onclick={peekLink(r.person.uuid, peekInto)}
                compact
              >
                {#snippet start()}
                  <Avatar name={fullName(r.person)} src={mediaUrl(r.person.avatar)} size="sm" />
                {/snippet}
              </Row>
            {/each}
          </List>
        </div>
        {#if family.length > MAX_FAMILY}
          <p class="more">{t('people.peek.moreFamily', { n: family.length - MAX_FAMILY })}</p>
        {/if}
      </section>
    {/if}

    {#if data.groups.length}
      <section class="part">
        <h3>{t('people.about.groups')}</h3>
        <ul class="groups">
          {#each data.groups as g (g.link_id)}
            {@const Icon = groupIcon(g.company_type)}
            <li>
              <Icon class="icon" aria-hidden="true" />
              <a href={resolve('/groups/[uuid=uuid]', { uuid: g.company_uuid })}>
                {g.company_name}
              </a>
              {#if g.title}<span class="label">{g.title}</span>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {:else if profile.isError}
    <EmptyState
      compact
      title={notFound
        ? t('people.profile.notFound')
        : t('ui.failed', { message: profile.error.message })}
      text={notFound ? t('people.profile.notFoundText') : undefined}
    />
  {:else}
    <div class="hero" aria-hidden="true">
      <Skeleton shape="circle" size="72px" />
      <div class="who"><Skeleton lines={2} /></div>
    </div>
    <Skeleton lines={4} />
  {/if}
</PeekPanel>

<PhotoViewer bind:open={photosOpen} title={name} {photos} />

<style>
  .hero {
    display: flex;
    align-items: center;
    gap: var(--s4);
  }

  .portrait {
    border-radius: var(--radius-full);
  }

  .portrait:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .who {
    display: grid;
    flex: 1;
    gap: var(--s1);
    min-width: 0;
  }

  .line {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .birthday {
    display: flex;
    align-items: center;
    gap: var(--s1);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .birthday :global(svg) {
    flex: none;
    width: 14px;
    height: 14px;
  }

  .part {
    display: grid;
    gap: var(--s2);
  }

  h3 {
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .fields,
  .groups {
    display: grid;
    gap: var(--s1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .fields li,
  .groups li {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: 32px;
    min-width: 0;
  }

  .fields :global(.icon),
  .groups :global(.icon) {
    flex: none;
    width: 16px;
    height: 16px;
    color: var(--text-3);
  }

  .value,
  .groups a {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .label {
    overflow: hidden;
    color: var(--text-3);
    font-size: var(--t-sm);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .end {
    margin-left: auto;
  }

  .rows {
    --card-pad: var(--s3);

    margin: 0 calc(-1 * var(--s3));
  }

  .more {
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
