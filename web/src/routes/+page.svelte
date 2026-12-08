<!--
  Hjem (draft 01): what is coming up («Snart»), reminders, one memory from this day, people
  you looked at lately, and the timeline with «Nære | Alle». On a phone: Snart, reminders,
  the memory, then the timeline. ?compose=post|photos opens the composer (the + sheet).
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Flower2 from '@lucide/svelte/icons/flower-2';
  import Gift from '@lucide/svelte/icons/gift';
  import Heart from '@lucide/svelte/icons/heart';
  import Plus from '@lucide/svelte/icons/plus';
  import Snowflake from '@lucide/svelte/icons/snowflake';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import Star from '@lucide/svelte/icons/star';
  import type { MemoryPost, Reminder, TimelineScope, UpcomingItem } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    completeReminder,
    recentlyViewedQuery,
    remindersQuery,
    upcomingQuery
  } from '#lib/api/queries/calendar.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { memoriesQuery } from '#lib/api/queries/posts.ts';
  import Composer from '#lib/domain/Composer.svelte';
  import ComposerPrompt from '#lib/domain/ComposerPrompt.svelte';
  import { clockText, whoseGroup } from '#lib/domain/group-dates.ts';
  import { groupIcon } from '#lib/domain/groups.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import { contextText, fullName, isMissing, searchFor, subline } from '#lib/domain/people.ts';
  import {
    coverOf,
    coverVideoOf,
    dayDate,
    dayParts,
    greeting,
    restOf,
    soonTitle,
    titleOf,
    whenFrom,
    type ComposerStart
  } from '#lib/domain/posts.ts';
  import Timeline from '#lib/domain/Timeline.svelte';
  import { hasMessage, t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Card from '#lib/ui/Card.svelte';
  import {
    daysBetween,
    formatDayMonth,
    formatList,
    formatToday,
    formatWeekday
  } from '#lib/ui/format.ts';
  import List from '#lib/ui/List.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Photo from '#lib/ui/Photo.svelte';
  import Progress from '#lib/ui/Progress.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Status from '#lib/ui/Status.svelte';
  import Tile from '#lib/ui/Tile.svelte';

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  const me = createQuery(meQuery);
  const upcoming = createQuery(() => upcomingQuery(today));
  const reminders = createQuery(remindersQuery);
  const memories = createQuery(() => memoriesQuery(today));
  const directory = createQuery(directoryQuery);
  const recent = createQuery(recentlyViewedQuery);
  const complete = createMutation(() => completeReminder);

  const user = $derived(me.data?.user);

  let scope = $state<TimelineScope>('close');
  let composing = $state(false);
  let start = $state<ComposerStart>('text');

  function compose(at: ComposerStart) {
    start = at;
    composing = true;
  }

  // The + sheet links here with ?compose=post|photos
  $effect(() => {
    const wanted = page.url.searchParams.get('compose');
    if (wanted !== 'post' && wanted !== 'photos') return;
    compose(wanted === 'photos' ? 'photos' : 'text');
    void goto(resolve('/'), { replace: true, reset: false });
  });

  // ── Snart ──
  const items: UpcomingItem[] = $derived(upcoming.data?.items ?? []);

  function soonMeta(item: UpcomingItem): string {
    const when = whenFrom(item.date, now);
    if (item.kind === 'birthday')
      return [contextText(item.context), when].filter(Boolean).join(' · ');
    if (item.kind === 'anniversary') {
      const key = `home.soon.events.${item.event_type}`;
      return `${hasMessage(key) ? t(key) : t('home.soon.events.other')} · ${when}`;
    }
    // «Ellas klasse, 3B · kl. 17:00» as in draft 01; the day when there is no time
    if (item.kind === 'group_date') {
      const at = item.event.time ? clockText(item.event.time) : when;
      return `${whoseGroup(item.group, item.family)} · ${at}`;
    }
    const gifts = item.gifts.total
      ? t('home.soon.giftsReady', { ready: item.gifts.ready, total: item.gifts.total })
      : t('home.soon.giftsNone');
    return `${when} · ${gifts}`;
  }

  const GIFT_STATUS = {
    bought: { tone: 'ok', key: 'home.soon.giftBought' },
    idea: { tone: 'idea', key: 'home.soon.giftIdea' },
    none: { tone: 'warn', key: 'home.soon.giftNone' }
  } as const;

  function soonIcon(item: UpcomingItem) {
    if (item.kind === 'gift_event') return item.event.event_type === 'christmas' ? Snowflake : Gift;
    if (item.kind === 'group_date') return groupIcon(item.group.type);
    if (item.kind === 'anniversary') {
      if (item.event_type === 'passed_away') return Flower2;
      return item.event_type === 'married' || item.event_type === 'engaged' ? Heart : Star;
    }
    return Gift;
  }

  function soonHref(item: UpcomingItem): string {
    if (item.kind === 'gift_event') return v2Path('/gifts');
    if (item.kind === 'group_date') return resolve('/groups/[uuid]', { uuid: item.group.uuid });
    return resolve('/contacts/[uuid]', { uuid: item.person.uuid });
  }

  function soonKey(item: UpcomingItem): string {
    if (item.kind === 'gift_event') return `gift-${item.event.uuid}`;
    if (item.kind === 'group_date') return `group-${item.event.id}`;
    return `${item.kind}-${item.date}-${item.person.uuid}`;
  }

  // ── Påminnelser ──
  const open: Reminder[] = $derived(
    (reminders.data?.reminders ?? []).filter((r) => !r.is_completed).slice(0, 3)
  );

  function dueOf(r: Reminder): { text: string; today: boolean } {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(r.next_date)
      ? dayDate(r.next_date)
      : new Date(r.next_date);
    const days = daysBetween(now, date);
    if (days < 0) return { text: t('home.reminders.overdue'), today: true };
    if (days === 0) return { text: t('home.reminders.dueToday'), today: true };
    if (days === 1) return { text: t('home.reminders.dueTomorrow'), today: false };
    const day = days < 7 ? formatWeekday(date) : formatDayMonth(date);
    return { text: day.charAt(0).toLocaleUpperCase() + day.slice(1), today: false };
  }

  // ── På denne dagen ──
  const day = $derived(memories.data);
  const highlight = $derived(
    day?.posts.find((p) => p.uuid === day.highlight) ?? day?.posts[0] ?? null
  );
  const others = $derived(day?.posts.filter((p) => p.uuid !== highlight?.uuid) ?? []);
  const firstImage = (post: MemoryPost) => mediaUrl(coverOf(post));
  const firstVideo = (post: MemoryPost) => mediaUrl(coverVideoOf(post));
  const othersYears = $derived.by(() => {
    const years = others.map((p) => new Date(p.post_date).getFullYear());
    if (!years.length) return '';
    const [from, to] = [Math.min(...years), Math.max(...years)];
    return from === to ? String(from) : `${from}–${to}`;
  });
  const agoText = (years: number) =>
    years === 1 ? t('home.onThisDay.agoOne') : t('home.onThisDay.ago', { years });

  // ── Nylig sett og manglende bursdager ──
  const byUuid = $derived(new Map((directory.data?.people ?? []).map((p) => [p.uuid, p])));
  const viewed = $derived(
    (recent.data?.contacts ?? []).filter((c) => c.last_viewed_at).slice(0, 3)
  );
  const missing = $derived((directory.data?.people ?? []).filter((p) => isMissing(p, 'birthday')));
</script>

<PageHeader
  title={greeting(user?.first_name ?? '', now)}
  phoneTitle={t('home.today')}
  eyebrow={formatToday(now)}
/>
<p class="phone-date">{formatToday(now)}</p>

<div class="home">
  <section class="soon-wrap" aria-labelledby="soon-title">
    <div class="section-head">
      <h2 id="soon-title">{t('home.soon.title')}</h2>
      <span class="window">{t('home.soon.window')}</span>
    </div>
    {#if items.length}
      <ul class="soon">
        {#each items as item (soonKey(item))}
          {@const when = dayParts(item.date)}
          {@const Icon = soonIcon(item)}
          <li>
            <Tile href={soonHref(item)} roomy>
              <span class="soon-top">
                {#if item.kind === 'birthday'}
                  <Avatar
                    name={fullName(item.person)}
                    src={mediaUrl(item.person.avatar)}
                    size="xl"
                  />
                {:else}
                  <span class="icon-tile"><Icon /></span>
                {/if}
                <span
                  class="when"
                  class:plain={item.kind === 'anniversary' || item.kind === 'group_date'}
                >
                  <b>{when.day}</b><span>{when.month}</span>
                </span>
              </span>
              <span class="soon-text">
                <span class="soon-what">{soonTitle(item)}</span>
                <span class="soon-meta">{soonMeta(item)}</span>
              </span>
              {#if item.kind === 'birthday' && item.gift}
                {@const status = GIFT_STATUS[item.gift]}
                <span class="soon-foot"><Status tone={status.tone}>{t(status.key)}</Status></span>
              {:else if item.kind === 'group_date' && item.event.note}
                <span class="soon-foot"><Status>{item.event.note}</Status></span>
              {:else if item.kind === 'gift_event' && item.gifts.total}
                <span class="soon-foot wide">
                  <Progress
                    value={item.gifts.ready}
                    max={item.gifts.total}
                    label={t('home.soon.giftsReady', item.gifts)}
                  />
                </span>
              {/if}
            </Tile>
          </li>
        {/each}
      </ul>
    {:else if upcoming.isSuccess}
      <p class="quiet">{t('home.soon.empty')}</p>
    {/if}
  </section>

  <aside class="side">
    {#if open.length}
      <Card title={t('home.reminders.title')} count={open.length} level={3}>
        <ul class="reminders">
          {#each open as reminder, i (reminder.id)}
            {@const due = dueOf(reminder)}
            <li class:later={i > 0}>
              <button
                type="button"
                class="check"
                aria-label={t('home.reminders.done', { title: reminder.title })}
                onclick={() => complete.mutate({ id: reminder.id })}
              ></button>
              <span class="reminder">
                <span class="reminder-title">{reminder.title}</span>
                <span class="due" class:today={due.today}>{due.text}</span>
              </span>
            </li>
          {/each}
        </ul>
      </Card>
    {/if}

    {#if day && highlight}
      {@const image = firstImage(highlight)}
      {@const video = firstVideo(highlight)}
      <Card title={t('home.onThisDay.title')} level={3}>
        {#snippet action()}
          <Button size="sm" variant="ghost" iconEnd={ChevronRight} href={resolve('/memories')}>
            {t('home.onThisDay.all', { count: day.posts.length })}
          </Button>
        {/snippet}
        <a class="memory" href={resolve('/memories')}>
          <span class="memory-photo" class:empty={!image && !video}>
            <Photo src={image} {video} badge={agoText(highlight.years_ago)} />
          </span>
          <span class="memory-text">
            <b>{titleOf(highlight.body) ?? t('home.onThisDay.noTitle')}</b>
            {#if restOf(highlight.body)}<q>{restOf(highlight.body)}</q>{/if}
          </span>
        </a>
        {#if others.length}
          <a class="memory-more" href={resolve('/memories')}>
            <span class="thumbs">
              {#each others
                .filter((p) => coverOf(p) || coverVideoOf(p))
                .slice(0, 3) as other (other.uuid)}
                <span class="thumb">
                  <Photo src={firstImage(other)} video={firstVideo(other)} />
                </span>
              {/each}
            </span>
            <span>{t('home.onThisDay.more', { count: others.length, years: othersYears })}</span>
            <ChevronRight />
          </a>
        {/if}
      </Card>
    {/if}

    {#if viewed.length}
      <div class="desktop-only">
        <Card title={t('home.recent')} level={3}>
          <List>
            {#each viewed as contact (contact.uuid)}
              {@const known = byUuid.get(contact.uuid)}
              <Row
                title={fullName(contact)}
                sub={known ? subline(known) : undefined}
                href={resolve('/contacts/[uuid]', { uuid: contact.uuid })}
              >
                {#snippet start()}
                  <Avatar name={fullName(contact)} src={mediaUrl(contact.avatar)} />
                {/snippet}
              </Row>
            {/each}
          </List>
        </Card>
      </div>
    {/if}

    {#if missing.length}
      <div class="hint desktop-only">
        <Sparkles />
        <div>
          <b>{t('home.missingBirthdays.title', { count: missing.length })}</b>
          <p>
            {t('home.missingBirthdays.text', {
              names: formatList(missing.slice(0, 2).map(fullName))
            })}
          </p>
          <Button
            size="sm"
            variant="ghost"
            iconEnd={ChevronRight}
            href={resolve('/contacts') + searchFor({ show: 'family', missing: 'birthday' })}
          >
            {t('home.missingBirthdays.fill')}
          </Button>
        </div>
      </div>
    {/if}
  </aside>

  <section class="feed" aria-labelledby="feed-title">
    <div class="section-head">
      <h2 id="feed-title">{t('timeline.title')}</h2>
    </div>
    <Timeline bind:scope>
      {#snippet action()}
        <IconButton icon={Plus} label={t('home.newPost')} onclick={() => compose('text')} />
      {/snippet}
      {#snippet composer()}
        <ComposerPrompt onopen={compose} />
      {/snippet}
    </Timeline>
  </section>
</div>

<Composer bind:open={composing} {start} />

<style>
  .phone-date {
    display: none;
    margin-bottom: var(--s4);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .home {
    display: grid;
    grid-template-areas:
      'soon side'
      'feed side';
    grid-template-columns: minmax(0, 1fr) 20rem;
    align-items: start;
    gap: var(--s8);
  }

  .soon-wrap {
    grid-area: soon;
    min-width: 0;
  }

  .feed {
    grid-area: feed;
    min-width: 0;
  }

  .side {
    display: flex;
    flex-direction: column;
    grid-area: side;
    gap: var(--s4);
    min-width: 0;
  }

  .section-head {
    display: flex;
    align-items: baseline;
    gap: var(--s3);
    margin-bottom: var(--s3);
  }

  .section-head h2 {
    font-size: var(--t-lg);
    font-weight: 650;
  }

  .window,
  .quiet {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  /* Snart */
  .soon,
  .reminders {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .soon {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--s3);
  }

  .soon li {
    display: grid;
    min-width: 0;
  }

  .soon-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--s2);
  }

  .icon-tile {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    border-radius: var(--radius-xl);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .icon-tile > :global(svg) {
    width: 26px;
    height: 26px;
  }

  .when {
    min-width: var(--s10);
    padding: var(--s1) var(--s2);
    border-radius: var(--radius-md);
    background: var(--accent-subtle);
    color: var(--accent);
    line-height: 1;
    text-align: center;
  }

  .when.plain {
    background: var(--surface-2);
    color: var(--text-2);
  }

  .when b {
    display: block;
    font-size: var(--t-xl);
    font-weight: var(--display-weight);
  }

  .when span {
    font-size: var(--t-2xs);
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .soon-text {
    display: grid;
    gap: var(--s1);
  }

  .soon-what {
    font-size: var(--t-lg);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
    line-height: var(--leading-tight);
  }

  .soon-meta {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .soon-foot {
    display: grid;
    justify-items: start;
    margin-top: auto;
  }

  .soon-foot.wide {
    justify-items: stretch;
  }

  /* Påminnelser */
  .reminders li {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s3) var(--card-pad);
  }

  .reminders li + li {
    border-top: var(--hairline) solid var(--border);
  }

  .check {
    flex: none;
    width: var(--s5);
    height: var(--s5);
    border: 1.5px solid var(--border-strong);
    border-radius: var(--radius-full);
  }

  .check:hover {
    border-color: var(--primary);
    background: var(--primary-subtle);
  }

  .reminder {
    display: grid;
    min-width: 0;
  }

  .reminder-title {
    font-weight: 550;
  }

  .due {
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
  }

  .due.today {
    color: var(--accent);
  }

  /* På denne dagen */
  .memory {
    display: block;
    padding: var(--s1) var(--card-pad) var(--s4);
    color: inherit;
  }

  .memory-photo {
    display: block;
    overflow: hidden;
    height: 150px;
    margin-bottom: var(--s3);
    border-radius: var(--radius-md);
  }

  .memory-text {
    display: grid;
    gap: var(--s1);
  }

  .memory-text b {
    font-weight: 600;
  }

  .memory-text q {
    display: -webkit-box;
    overflow: hidden;
    color: var(--text-2);
    font-size: var(--t-sm);
    line-height: var(--leading);
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .memory-text q::before,
  .memory-text q::after {
    content: none;
  }

  .memory-more {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s3) var(--card-pad);
    border-top: var(--hairline) solid var(--border);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .memory-more:hover {
    background: var(--surface-hover);
  }

  .memory-more > :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    margin-left: auto;
    color: var(--text-3);
  }

  .thumbs {
    display: inline-flex;
  }

  .thumb {
    overflow: hidden;
    width: var(--s6);
    height: var(--s6);
    border: 2px solid var(--surface);
    border-radius: var(--radius-sm);
  }

  .thumb + .thumb {
    margin-left: calc(-1 * var(--s2));
  }

  /* Hint */
  .hint {
    display: flex;
    gap: var(--s3);
    padding: var(--s4);
    border-radius: var(--radius-lg);
    background: var(--primary-subtle);
  }

  .hint > :global(svg) {
    flex: none;
    margin-top: var(--s1);
    color: var(--primary);
  }

  .hint b {
    display: block;
    margin-bottom: var(--s1);
  }

  .hint p {
    margin-bottom: var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  @media (width <= 1099px) {
    .home {
      grid-template-areas:
        'soon'
        'side'
        'feed';
      grid-template-columns: minmax(0, 1fr);
    }

    .soon {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (width <= 767px) {
    .phone-date {
      display: block;
    }

    .home {
      gap: var(--s6);
    }

    .side {
      gap: var(--s3);
    }

    .window,
    .desktop-only,
    .reminders li.later {
      display: none;
    }

    .soon {
      display: flex;
      overflow-x: auto;
      margin: 0 calc(-1 * var(--s4));
      padding: var(--s1) var(--s4) var(--s2);
      scroll-padding-inline: var(--s4);
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
    }

    .soon li {
      flex: 0 0 68%;
      scroll-snap-align: start;
    }

    .memory {
      display: grid;
      grid-template-columns: 88px minmax(0, 1fr);
      align-items: center;
      gap: var(--s3);
    }

    .memory-photo {
      height: 88px;
      margin: 0;
    }
  }
</style>
