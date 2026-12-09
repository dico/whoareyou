<!--
  The timeline (draft 01): «Nære | Alle», posts a page at a time, and what «Nære» left out
  as one line at the end. Used on Hjem and on a person's (`contact`) and a group's (`group`)
  Tidslinje tab. On a person's page their life events are milestones among the posts, by date. New posts from other devices come in through realtime (the query is under
  ['posts']). `focus` is a post a link pointed to («?post=», from a notification or search):
  marked where it is, or fetched and shown first when it is not among the posts loaded (far
  down, or left out by «Nære»). Files dropped on it start a post (`ondropfiles`, v1's feed).
-->
<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { resolve } from '$app/paths';
  import { createInfiniteQuery, createQuery } from '@tanstack/svelte-query';
  import ImagePlus from '@lucide/svelte/icons/image-plus';
  import MessagesSquare from '@lucide/svelte/icons/messages-square';
  import type { HiddenPosts, ProfileLifeEvent, TimelineScope } from '#contracts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { postViewQuery, timelineQuery } from '#lib/api/queries/posts.ts';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatList } from '#lib/ui/format.ts';
  import HiddenNote from '#lib/ui/HiddenNote.svelte';
  import ScopeSwitch from '#lib/ui/ScopeSwitch.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import LifeEventRow from './LifeEventRow.svelte';
  import { placeMilestones } from './life.ts';
  import { fullName, searchFor } from './people.ts';
  import { focusPlace } from './post-edit.ts';
  import PostCard from './PostCard.svelte';
  import { errorText } from './error-text.ts';

  let {
    scope = $bindable('close'),
    contact = null,
    group = null,
    lifeEvents = [],
    onlifeevent,
    showScope = true,
    composer,
    action,
    focus = null,
    ondropfiles
  }: {
    scope?: TimelineScope;
    /** Only posts about or tagging this person. */
    contact?: string | null;
    /** Only posts in this group and the groups under it. */
    group?: string | null;
    /** A person's life events, shown as milestones among the posts by date. */
    lifeEvents?: readonly ProfileLifeEvent[];
    /** Opens a life event. */
    onlifeevent?: (event: ProfileLifeEvent) => void;
    showScope?: boolean;
    /** Above the posts: the box that opens the composer. */
    composer?: Snippet;
    /** At the far right of the «Nære | Alle» row. */
    action?: Snippet;
    /** A post to show marked (its uuid), first if it is not loaded. */
    focus?: string | null;
    /** Files dropped on the timeline: a new post with them. */
    ondropfiles?: (files: File[]) => void;
  } = $props();

  const feed = createInfiniteQuery(() => timelineQuery(scope, { contact, group }));
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: showScope }));

  const loaded = $derived(feed.data?.pages.flatMap((page) => page.posts) ?? []);

  // ── «?post=» ──
  const focused = createQuery(() => ({
    ...postViewQuery(focus ?? ''),
    enabled: Boolean(focus),
    retry: false
  }));
  /** Where the post is, decided once the first page is in: in the list, or first. */
  let place = $state<{ uuid: string; first: boolean } | null>(null);
  /** Marked for a moment, then like the others. */
  let marked = $state<string | null>(null);
  $effect(() => {
    const uuid = focus;
    if (!uuid || !feed.isSuccess || place?.uuid === uuid) return;
    place = { uuid, first: focusPlace(uuid, loaded) === 'first' };
    marked = uuid;
  });
  $effect(() => {
    if (focus && focused.isError) {
      toast(t('timeline.focusGone'), { tone: 'bad' });
      place = null;
    }
  });
  const first = $derived(
    place?.first && focused.data && focused.data.post.uuid === place.uuid ? focused.data.post : null
  );
  // Into view once it is there, and unmarked after a while
  $effect(() => {
    const uuid = marked;
    if (!uuid || (place?.first && !first)) return;
    void tick().then(() =>
      document
        .querySelector(`[data-post="${CSS.escape(uuid)}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    );
    const done = setTimeout(() => (marked = null), 4000);
    return () => clearTimeout(done);
  });
  /** The list, without the post shown first. */
  const posts = $derived(first ? loaded.filter((p) => p.uuid !== first.uuid) : loaded);

  // ── Files dropped on the timeline ──
  let dragging = $state(false);
  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
  function dragOver(event: DragEvent) {
    if (!ondropfiles || !hasFiles(event)) return;
    event.preventDefault();
    dragging = true;
  }
  function dragLeave(event: DragEvent) {
    const into = event.relatedTarget;
    if (!(into instanceof Node) || !(event.currentTarget as Node).contains(into)) dragging = false;
  }
  function drop(event: DragEvent) {
    if (!ondropfiles || !hasFiles(event)) return;
    event.preventDefault();
    dragging = false;
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length) ondropfiles(files);
  }
  const milestones = $derived(
    placeMilestones(
      posts.map((p) => p.post_date),
      lifeEvents,
      feed.isSuccess && !feed.hasNextPage
    )
  );
  const followed = $derived(
    directory.data?.people.filter((p) => p.followed && !p.family).length ?? null
  );

  /** Everything «Nære» left out in the pages loaded so far. */
  const hidden: HiddenPosts = $derived.by(() => {
    const people: HiddenPosts['people'] = [];
    let count = 0;
    for (const page of feed.data?.pages ?? []) {
      count += page.others.count;
      for (const p of page.others.people) {
        if (!people.some((q) => q.uuid === p.uuid)) people.push(p);
      }
    }
    return { count, people };
  });

  const hiddenText = $derived.by(() => {
    if (!hidden.people.length) return t('timeline.hiddenNoNames', { count: hidden.count });
    const names = hidden.people.slice(0, 3).map(fullName);
    return t('timeline.hidden', { count: hidden.count, names: formatList(names) });
  });
</script>

<div
  class="timeline"
  class:dragging
  role="feed"
  aria-busy={feed.isFetching}
  ondragover={dragOver}
  ondragleave={dragLeave}
  ondrop={drop}
>
  {#if dragging}
    <div class="drop" aria-hidden="true">
      <ImagePlus />
      <span>{t('timeline.dropHere')}</span>
    </div>
  {/if}
  {#if showScope}
    <ScopeSwitch
      label={t('timeline.scope.label')}
      options={[
        { value: 'close', label: t('timeline.scope.close') },
        { value: 'all', label: t('timeline.scope.all') }
      ]}
      bind:value={scope}
      {action}
    >
      {#if scope === 'close'}
        {followed === null
          ? t('timeline.scope.closeTextFamily')
          : t('timeline.scope.closeText', { count: followed })} ·
        <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() plus a query -->
        <a href={resolve('/contacts') + searchFor({ show: 'following' })}>
          {t('timeline.scope.change')}
        </a>
      {:else}
        {t('timeline.scope.allText')}
      {/if}
    </ScopeSwitch>
  {/if}

  {@render composer?.()}

  {#if feed.isPending}
    <div class="loading" aria-busy="true">
      <Skeleton shape="block" size="var(--s16)" />
      <Skeleton shape="block" size="var(--s16)" />
    </div>
  {:else if feed.isError}
    <EmptyState title={errorText(feed.error)} compact>
      {#snippet action()}
        <Button onclick={() => feed.refetch()}>{t('ui.retry')}</Button>
      {/snippet}
    </EmptyState>
  {:else}
    {#if first}
      <PostCard post={first} inGroup={group} focused={marked === first.uuid} />
    {/if}
    {#if posts.length || lifeEvents.length}
      <div class="posts">
        {#each posts as post, i (post.uuid)}
          {#each milestones.before[i] ?? [] as event (event.uuid)}
            <LifeEventRow {event} onopen={onlifeevent} />
          {/each}
          <PostCard {post} inGroup={group} focused={marked === post.uuid} />
        {/each}
        {#each milestones.after as event (event.uuid)}
          <LifeEventRow {event} onopen={onlifeevent} />
        {/each}
      </div>
    {/if}
    {#if !posts.length && !hidden.count && !first}
      <EmptyState
        icon={MessagesSquare}
        title={scope === 'close' && showScope
          ? t('timeline.empty.close')
          : t('timeline.empty.title')}
        text={t('timeline.empty.text')}
        compact
      />
    {/if}
    {#if feed.hasNextPage}
      <div class="more">
        <Button loading={feed.isFetchingNextPage} onclick={() => feed.fetchNextPage()}>
          {t('timeline.loadMore')}
        </Button>
      </div>
    {:else if scope === 'close' && hidden.count}
      <HiddenNote onclick={() => (scope = 'all')}>{hiddenText}</HiddenNote>
    {/if}
  {/if}
</div>

<style>
  .timeline {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s3);
    min-width: 0;
    border-radius: var(--radius-lg);
    outline: 2px dashed transparent;
    outline-offset: var(--s2);
    transition: outline-color var(--fast);
  }

  /* Files held over the timeline: dropping them starts a post */
  .timeline.dragging {
    outline-color: var(--primary);
  }

  .drop {
    position: absolute;
    z-index: 2;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--s2);
    padding-top: var(--s16);
    border-radius: var(--radius-lg);
    background: color-mix(in sRGB, var(--primary-subtle) 85%, transparent);
    color: var(--primary);
    font-weight: 600;
    pointer-events: none;
  }

  .drop :global(svg) {
    width: var(--icon-lg);
    height: var(--icon-lg);
  }

  .posts,
  .loading {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s3);
  }

  .more {
    display: flex;
    justify-content: center;
  }
</style>
