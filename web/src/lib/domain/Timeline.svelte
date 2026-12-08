<!--
  The timeline (draft 01): «Nære | Alle», posts a page at a time, and what «Nære» left out
  as one line at the end. Used on Hjem and on a person's (`contact`) and a group's (`group`)
  Tidslinje tab. On a person's page their life events are milestones among the posts, by date. New posts from other devices come in through realtime (the query is under
  ['posts']).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { resolve } from '$app/paths';
  import { createInfiniteQuery, createQuery } from '@tanstack/svelte-query';
  import MessagesSquare from '@lucide/svelte/icons/messages-square';
  import type { HiddenPosts, ProfileLifeEvent, TimelineScope } from '#contracts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { timelineQuery } from '#lib/api/queries/posts.ts';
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
  import PostCard from './PostCard.svelte';

  let {
    scope = $bindable('close'),
    contact = null,
    group = null,
    lifeEvents = [],
    onlifeevent,
    showScope = true,
    composer,
    action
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
  } = $props();

  const feed = createInfiniteQuery(() => timelineQuery(scope, { contact, group }));
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: showScope }));

  const posts = $derived(feed.data?.pages.flatMap((page) => page.posts) ?? []);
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

<div class="timeline">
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
    <EmptyState title={t('ui.failed', { message: feed.error.message })} compact>
      {#snippet action()}
        <Button onclick={() => feed.refetch()}>{t('ui.retry')}</Button>
      {/snippet}
    </EmptyState>
  {:else}
    {#if posts.length || lifeEvents.length}
      <div class="posts">
        {#each posts as post, i (post.uuid)}
          {#each milestones.before[i] ?? [] as event (event.uuid)}
            <LifeEventRow {event} onopen={onlifeevent} />
          {/each}
          <PostCard {post} inGroup={group} />
        {/each}
        {#each milestones.after as event (event.uuid)}
          <LifeEventRow {event} onopen={onlifeevent} />
        {/each}
      </div>
    {/if}
    {#if !posts.length && !hidden.count}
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
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s3);
    min-width: 0;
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
