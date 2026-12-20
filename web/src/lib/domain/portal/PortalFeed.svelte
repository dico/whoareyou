<!--
  A guest's view of one person's posts in the family portal: a box to write a greeting about
  them, then the posts twenty at a time with photos, hearts and comments. The guest edits
  their own posts in PortalPostSheet.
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

  let { person }: { person: PortalContact } = $props();

  const me = createQuery(portalMeQuery);
  const guestName = $derived(me.data?.guest.display_name ?? '');
  const feed = createInfiniteQuery(() => portalTimelineQuery(person.uuid));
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
  <ComposerPrompt
    who={{ name: guestName, avatar: null }}
    text={t('portal.feed.prompt', { name: person.first_name })}
    onopen={write}
  />
  {#if feed.isPending}
    <div class="feed" aria-busy="true">
      <Skeleton shape="block" size="var(--s16)" />
      <Skeleton shape="block" size="var(--s16)" />
    </div>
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
      text={t('portal.feed.noPostsText', { name: person.first_name })}
      compact
    />
  {:else}
    {#each posts as post (post.uuid)}
      <PortalPost {post} contact={person.uuid} onedit={edit} />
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

<PortalPostSheet
  bind:open={writing}
  contact={{ uuid: person.uuid, name: person.first_name }}
  {editing}
/>

<style>
  .feed {
    display: grid;
    gap: var(--s4);
  }

  .more {
    display: flex;
    justify-content: center;
  }
</style>
