<!--
  Minner (draft 04): posts from this day in earlier years. One is picked as the day's memory
  (photos and close people first, spread over the years, never the same as yesterday, see
  backend domain/posts/memories.ts) and can be hidden for good; the rest are grouped by year.
  «Nære | Alle» as on Hjem; what «Nære» leaves out is one line at the end. A memory opens in
  a sheet; a new tab opens it in v1.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Calendar from '@lucide/svelte/icons/calendar';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import History from '@lucide/svelte/icons/history';
  import MessageSquareText from '@lucide/svelte/icons/message-square-text';
  import type { MemoryPost, TimelineScope } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { hideMemory, memoriesQuery } from '#lib/api/queries/posts.ts';
  import { fullName } from '#lib/domain/people.ts';
  import PostCard from '#lib/domain/PostCard.svelte';
  import {
    coverOf,
    coverVideoOf,
    dayDate,
    groupByYear,
    nameOf,
    photoCount,
    plainText,
    restOf,
    titleOf,
    whoOn
  } from '#lib/domain/posts.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import AvatarStack from '#lib/ui/AvatarStack.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatList, formatLongDate, formatToday } from '#lib/ui/format.ts';
  import HiddenNote from '#lib/ui/HiddenNote.svelte';
  import Input from '#lib/ui/Input.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Photo from '#lib/ui/Photo.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tile from '#lib/ui/Tile.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toolbar from '#lib/ui/Toolbar.svelte';

  type Period = 'today' | 'week' | 'pick';

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  let period = $state<Period>('today');
  let picked = $state<string | number | null | undefined>(today);
  let scope = $state<TimelineScope>('close');
  let viewing = $state<MemoryPost | null>(null);
  let sheetOpen = $state(false);

  const date = $derived(period === 'pick' && typeof picked === 'string' && picked ? picked : today);
  const days = $derived<1 | 7>(period === 'week' ? 7 : 1);

  const me = createQuery(meQuery);
  const memories = createQuery(() => memoriesQuery(date, days));
  const hide = createMutation(() => hideMemory);

  const selfUuid = $derived(me.data?.user.linked_contact_uuid ?? null);
  const all = $derived(memories.data?.posts ?? []);
  const shown = $derived(scope === 'close' ? all.filter((p) => p.close) : all);
  const left = $derived(scope === 'close' ? all.filter((p) => !p.close) : []);
  const highlight = $derived(
    shown.find((p) => p.uuid === memories.data?.highlight) ?? shown[0] ?? null
  );
  const groups = $derived(groupByYear(shown.filter((p) => p.uuid !== highlight?.uuid)));

  const summary = $derived.by(() => {
    if (!memories.data) return '';
    const day = formatLongDate(dayDate(date), false);
    const count = shown.length;
    const main =
      days === 7
        ? t('timeline.memories.summaryWeek', { count, date: day })
        : count === 1
          ? t('timeline.memories.summaryOne', { date: day })
          : t('timeline.memories.summary', { count, date: day });
    return left.length
      ? `${main} · ${t('timeline.memories.summaryHidden', { count: left.length })}`
      : main;
  });

  /** Everyone about or tagged on the posts «Nære» left out, the first three by name. */
  const leftText = $derived.by(() => {
    const people: { uuid: string; name: string }[] = [];
    for (const post of left) {
      for (const p of whoOn(post, selfUuid).people) {
        if (!people.some((q) => q.uuid === p.uuid))
          people.push({ uuid: p.uuid, name: fullName(p) });
      }
    }
    const names = people.map((p) => p.name);
    const one = left.length === 1;
    if (!names.length) {
      return one
        ? t('timeline.memories.hiddenNoteOneNoNames')
        : t('timeline.memories.hiddenNoteNoNames', { count: left.length });
    }
    const listed =
      names.length > 3
        ? [...names.slice(0, 2), t('timeline.memories.andMore', { count: names.length - 2 })]
        : names;
    return one
      ? t('timeline.memories.hiddenNoteOne', { names: formatList(listed) })
      : t('timeline.memories.hiddenNote', { count: left.length, names: formatList(listed) });
  });

  const yearOf = (post: MemoryPost) => new Date(post.post_date).getFullYear();

  function agoText(post: MemoryPost): string {
    const year = yearOf(post);
    return post.years_ago === 1
      ? t('timeline.memories.agoYearOne', { year })
      : t('timeline.memories.agoYear', { years: post.years_ago, year });
  }

  /** «Jonas, Leif og deg». */
  function namesOn(post: MemoryPost): string {
    const who = whoOn(post, selfUuid);
    const names = who.people.map(nameOf);
    if (who.you) names.push(t('timeline.memories.you'));
    return formatList(names);
  }

  /** Under a tile: the people on it, or who wrote it. */
  function tileWho(post: MemoryPost): {
    people: { name: string; src: string | null }[];
    text: string;
  } {
    const people = whoOn(post, selfUuid).people;
    if (people.length) {
      return {
        people: people.map((p) => ({ name: fullName(p), src: mediaUrl(p.avatar) })),
        text: formatList(people.map(nameOf))
      };
    }
    const author = post.author;
    if (!author) return { people: [], text: '' };
    const name = author.uuid ? (author.name.split(' ')[0] ?? author.name) : author.name;
    return { people: [{ name: author.name, src: mediaUrl(author.avatar) }], text: name };
  }

  function open(post: MemoryPost) {
    viewing = post;
    sheetOpen = true;
  }

  function hideIt(post: MemoryPost) {
    hide.mutate(
      { uuid: post.uuid, hidden: true },
      {
        onSuccess: () =>
          toast(t('timeline.memories.hidden'), {
            tone: 'ok',
            action: {
              label: t('ui.undo'),
              run: () => hide.mutate({ uuid: post.uuid, hidden: false })
            }
          })
      }
    );
  }

  const v1Post = (post: MemoryPost) => `/?post=${post.uuid}`;
</script>

<PageHeader title={t('timeline.memories.title')} eyebrow={formatToday(now)} />

<div class="bar">
  <Toolbar>
    <Segmented
      label={t('timeline.memories.period')}
      options={[
        { value: 'today', label: t('timeline.memories.today') },
        { value: 'week', label: t('timeline.memories.week') },
        { value: 'pick', label: t('timeline.memories.pick') }
      ]}
      bind:value={period}
    />
    <Segmented
      label={t('timeline.scope.label')}
      options={[
        { value: 'close', label: t('timeline.scope.close') },
        { value: 'all', label: t('timeline.scope.all') }
      ]}
      bind:value={scope}
    />
    {#if period === 'pick'}
      <div class="pick">
        <Input
          type="date"
          label={t('timeline.memories.date')}
          hideLabel
          icon={Calendar}
          bind:value={picked}
          max={today}
        />
      </div>
    {/if}
    {#if summary}<span class="what">{summary}</span>{/if}
  </Toolbar>
</div>

{#if memories.isPending}
  <div aria-busy="true">
    <Skeleton shape="block" size="280px" />
  </div>
{:else if memories.isError}
  <EmptyState title={errorText(memories.error)}>
    {#snippet action()}
      <Button onclick={() => memories.refetch()}>{t('ui.retry')}</Button>
    {/snippet}
  </EmptyState>
{:else}
  {#if highlight}
    {@const image = coverOf(highlight, 'full')}
    {@const video = mediaUrl(coverVideoOf(highlight))}
    {@const who = whoOn(highlight, selfUuid)}
    {@const rest = restOf(highlight.body)}
    <article class="highlight" class:no-photo={!image && !video} aria-labelledby="highlight-title">
      {#if image || video}
        <div class="highlight-photo">
          <Photo
            src={mediaUrl(image)}
            {video}
            badge={agoText(highlight)}
            count={photoCount(highlight)}
          />
        </div>
      {/if}
      <div class="highlight-body">
        <span class="eyebrow">
          {image || video
            ? t('timeline.memories.highlight')
            : `${t('timeline.memories.highlight')} · ${agoText(highlight)}`}
        </span>
        <h2 id="highlight-title">{titleOf(highlight.body) ?? t('home.onThisDay.noTitle')}</h2>
        {#if rest}<p>«{rest}»</p>{/if}
        {#if who.people.length || who.you || highlight.place}
          <div class="foot">
            {#if who.people.length}
              <AvatarStack
                people={who.people.map((p) => ({ name: fullName(p), src: mediaUrl(p.avatar) }))}
              />
            {/if}
            <span class="who">
              {[namesOn(highlight), highlight.place].filter(Boolean).join(' · ')}
            </span>
          </div>
        {/if}
        <div class="foot actions">
          <Button size="sm" icon={MessageSquareText} onclick={() => open(highlight)}>
            {t('timeline.memories.open')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={EyeOff}
            loading={hide.isPending}
            onclick={() => hideIt(highlight)}
          >
            {t('timeline.memories.hide')}
          </Button>
        </div>
      </div>
    </article>
  {/if}

  {#each groups as group (group.year)}
    <section class="year" aria-labelledby="year-{group.year}">
      <div class="year-head">
        <h2 id="year-{group.year}">
          {group.older ? t('timeline.memories.older', { year: group.year }) : group.year}
        </h2>
        <span>
          {group.older
            ? group.posts.length
            : group.ago === 1
              ? t('timeline.memories.yearHeadOne', { count: group.posts.length })
              : t('timeline.memories.yearHead', {
                  years: group.ago ?? 0,
                  count: group.posts.length
                })}
        </span>
      </div>
      <div class="tiles">
        {#each group.posts as post (post.uuid)}
          {@const image = coverOf(post)}
          {@const video = mediaUrl(coverVideoOf(post))}
          {@const who = tileWho(post)}
          {@const title = titleOf(post.body)}
          <Tile
            href={v1Post(post)}
            onclick={() => open(post)}
            image={image ? mediaUrl(image) : undefined}
            {video}
            count={photoCount(post)}
            label={title ?? who.text}
          >
            {#if image || video}
              <b class="tile-title">{title ?? t('home.onThisDay.noTitle')}</b>
            {:else}
              <q class="tile-quote">{plainText(post.body).trim()}</q>
            {/if}
            {#if who.text}
              <span class="tile-who">
                <AvatarStack people={who.people} size="xs" max={3} />
                <span>{group.older ? `${who.text} · ${yearOf(post)}` : who.text}</span>
              </span>
            {/if}
          </Tile>
        {/each}
      </div>
    </section>
  {/each}

  {#if !shown.length && !left.length}
    <EmptyState
      icon={History}
      title={t('timeline.memories.empty')}
      text={t('timeline.memories.emptyText')}
    />
  {:else if !shown.length}
    <EmptyState icon={History} title={t('timeline.memories.empty')} compact />
  {/if}

  {#if left.length}
    <HiddenNote onclick={() => (scope = 'all')}>{leftText}</HiddenNote>
  {/if}
{/if}

{#if viewing}
  <Sheet bind:open={sheetOpen} title={agoText(viewing)} size="lg">
    <PostCard post={viewing} />
  </Sheet>
{/if}

<style>
  .bar {
    margin-bottom: var(--s6);
  }

  .what {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .pick {
    width: 12rem;
  }

  /* The day's memory */
  .highlight {
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    overflow: hidden;
    margin-bottom: var(--s8);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
  }

  .highlight.no-photo {
    grid-template-columns: minmax(0, 1fr);
  }

  .highlight-photo {
    min-height: 280px;
  }

  .highlight-body {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    padding: var(--s6);
  }

  .eyebrow {
    color: var(--accent);
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .highlight-body h2 {
    font-size: var(--t-2xl);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
    line-height: var(--leading-tight);
  }

  .highlight-body p {
    color: var(--text-2);
    line-height: var(--leading);
    white-space: pre-line;
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s3);
    margin-top: auto;
  }

  .foot.actions {
    margin-top: var(--s2);
  }

  .who {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  /* Year groups */
  .year {
    margin-bottom: var(--s8);
  }

  .year-head {
    display: flex;
    align-items: baseline;
    gap: var(--s3);
    margin-bottom: var(--s3);
  }

  .year-head h2 {
    font-size: var(--t-xl);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  .year-head span {
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
    gap: var(--s3);
  }

  .tile-title {
    font-weight: 600;
    line-height: 1.3;
  }

  .tile-quote {
    display: -webkit-box;
    overflow: hidden;
    line-height: var(--leading);
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }

  .tile-quote::before,
  .tile-quote::after {
    content: none;
  }

  .tile-who {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin-top: auto;
    padding-top: var(--s2);
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  @media (width <= 767px) {
    .bar {
      margin-bottom: var(--s4);
    }

    .what {
      display: none;
    }

    .highlight {
      grid-template-columns: minmax(0, 1fr);
      margin-bottom: var(--s6);
    }

    .highlight-photo {
      min-height: 200px;
    }

    .highlight-body {
      padding: var(--s4);
    }

    .highlight-body h2 {
      font-size: var(--t-xl);
    }

    .tiles {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--s2);
    }

    .tile-title,
    .tile-quote {
      font-size: var(--t-sm);
    }

    .year {
      margin-bottom: var(--s6);
    }
  }
</style>
