<!--
  A guest's feed in the family portal: the posts about one person, or about everyone the guest
  may see (`person` null). A box to write a greeting (about the person shown, or one picked in
  the sheet), then the posts twenty at a time with photos, hearts and comments, in a column
  narrow enough to read (--feed-w). The guest edits their own posts in PortalPostSheet.
-->
<script lang="ts">
  import { createInfiniteQuery, createQuery } from '@tanstack/svelte-query';
  import MessagesSquare from '@lucide/svelte/icons/messages-square';
  import type { PortalContact, PortalPost as Post } from '#contracts';
  import { portalMeQuery, portalTimelineQuery } from '#lib/api/queries/portal.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import ComposerPrompt from '../ComposerPrompt.svelte';
  import { errorText } from '../error-text.ts';
  import PortalPost from './PortalPost.svelte';
  import PortalPostSheet from './PortalPostSheet.svelte';

  let {
    person,
    people
  }: {
    /** The one person shown; null for everyone. */
    person: PortalContact | null;
    /** Everyone the guest may see (whom a new post can be about). */
    people: PortalContact[];
  } = $props();

  const me = createQuery(portalMeQuery);
  const guestName = $derived(me.data?.guest.display_name ?? '');
  /** can_post off: no box to write in, and own posts can only be deleted. */
  const canPost = $derived(me.data?.rights.can_post ?? false);
  const feed = createInfiniteQuery(() => portalTimelineQuery(person?.uuid ?? null));
  const posts = $derived(feed.data?.pages.flatMap((page) => page.posts) ?? []);

  let writing = $state(false);
  let editing = $state<Post | null>(null);

  function write() {
    editing = null;
    writing = true;
  }

  function edit(post: Post) {
    editing = post;
    writing = true;
  }
</script>

<div class="feed" role="feed" aria-busy={feed.isFetching}>
  {#if canPost}
    <ComposerPrompt
      who={{ name: guestName, avatar: null }}
      text={person
        ? t('portal.feed.prompt', { name: person.first_name })
        : t('portal.feed.promptAny')}
      onopen={write}
    />
  {/if}
  {#if feed.isPending}
    <Skeleton shape="block" size="var(--s16)" />
    <Skeleton shape="block" size="var(--s16)" />
  {:else if feed.isError}
    <EmptyState title={errorText(feed.error)} compact>
      {#snippet action()}
        <Button onclick={() => feed.refetch()}>{t('ui.retry')}</Button>
      {/snippet}
    </EmptyState>
  {:else if !posts.length}
    <EmptyState
      icon={MessagesSquare}
      title={t('portal.feed.noPosts')}
      text={person
        ? t('portal.feed.noPostsText', { name: person.first_name })
        : t('portal.feed.noPostsAny')}
      compact
    />
  {:else}
    {#each posts as post (post.uuid)}
      <PortalPost {post} onedit={canPost ? edit : undefined} />
    {/each}
    {#if feed.hasNextPage}
      <div class="more">
        <Button loading={feed.isFetchingNextPage} onclick={() => feed.fetchNextPage()}>
          {t('timeline.loadMore')}
        </Button>
      </div>
    {/if}
  {/if}
</div>

<PortalPostSheet bind:open={writing} contact={person} {people} {editing} />

<style>
  /* One column: nothing in a post (a long line of names) may make it wider than the screen */
  .feed {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s4);
    max-width: var(--feed-w);
  }

  .more {
    display: flex;
    justify-content: center;
  }
</style>
