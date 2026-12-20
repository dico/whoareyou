<!--
  /portal: the family portal's feed for a signed-in guest (v1's portal). The guest's name,
  e-mail choices (when they have an address) and «Logg ut» at the top; the people they may see
  as chips; «Innlegg | Bilder» for the one chosen. Innlegg: a box to write a greeting about
  them, the posts twenty at a time with photos, hearts and comments. Bilder: every photo, large
  in the viewer. No login: the layout sends the guest to /portal/login.
-->
<script lang="ts">
  import { createInfiniteQuery, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import Bell from '@lucide/svelte/icons/bell';
  import ImageIcon from '@lucide/svelte/icons/image';
  import LogOut from '@lucide/svelte/icons/log-out';
  import MessagesSquare from '@lucide/svelte/icons/messages-square';
  import Users from '@lucide/svelte/icons/users';
  import type { PortalPost as Post } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { portalSignOut } from '#lib/api/portal.ts';
  import {
    portalContactsQuery,
    portalGalleryQuery,
    portalMeQuery,
    portalPrefsQuery,
    portalTimelineQuery
  } from '#lib/api/queries/portal.ts';
  import ComposerPrompt from '#lib/domain/ComposerPrompt.svelte';
  import PhotoGallery from '#lib/domain/PhotoGallery.svelte';
  import PortalPost from '#lib/domain/portal/PortalPost.svelte';
  import PortalPostSheet from '#lib/domain/portal/PortalPostSheet.svelte';
  import PortalPrefsSheet from '#lib/domain/portal/PortalPrefsSheet.svelte';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';

  const queryClient = useQueryClient();
  const me = createQuery(portalMeQuery);
  const people = createQuery(portalContactsQuery);
  const prefs = createQuery(portalPrefsQuery);

  let chosen = $state<string | null>(null);
  let view = $state<'posts' | 'photos'>('posts');
  const list = $derived(people.data?.contacts ?? []);
  const person = $derived(list.find((p) => p.uuid === chosen) ?? list[0] ?? null);
  const personName = $derived(person?.first_name ?? '');

  const feed = createInfiniteQuery(() => ({
    ...portalTimelineQuery(person?.uuid ?? ''),
    enabled: Boolean(person) && view === 'posts'
  }));
  const posts = $derived(feed.data?.pages.flatMap((page) => page.posts) ?? []);
  const gallery = createQuery(() => ({
    ...portalGalleryQuery(person?.uuid ?? ''),
    enabled: Boolean(person) && view === 'photos'
  }));

  const guestName = $derived(me.data?.guest.display_name ?? '');

  let prefsOpen = $state(false);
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

  async function signOut() {
    const ok = await confirmDialog({
      title: t('portal.logoutConfirm'),
      text: t('portal.logoutHint'),
      confirmLabel: t('portal.feed.logout')
    });
    if (!ok) return;
    await portalSignOut();
    await goto(resolve('/portal/login'), { replaceState: true });
    queryClient.removeQueries({ queryKey: ['portal'] });
  }
</script>

<div class="portal">
  <PageHeader eyebrow={t('portal.title')} title={guestName || t('portal.title')} showOnPhone>
    {#snippet actions()}
      {#if prefs.data?.has_email}
        <IconButton icon={Bell} label={t('portal.prefs.open')} onclick={() => (prefsOpen = true)} />
      {/if}
      <Button icon={LogOut} onclick={signOut}>{t('portal.feed.logout')}</Button>
    {/snippet}
  </PageHeader>

  {#if people.isPending}
    <div class="loading" aria-busy="true">
      <Skeleton shape="block" size="var(--s10)" />
      <Skeleton shape="block" size="var(--s16)" />
    </div>
  {:else if people.isError}
    <EmptyState title={errorText(people.error)}>
      {#snippet action()}
        <Button onclick={() => people.refetch()}>{t('ui.retry')}</Button>
      {/snippet}
    </EmptyState>
  {:else if !person}
    <EmptyState
      icon={Users}
      title={t('portal.feed.noPeople')}
      text={t('portal.feed.noPeopleText')}
      level={2}
    />
  {:else}
    {#if list.length > 1}
      <div class="people" role="group" aria-label={t('portal.feed.people')}>
        {#each list as p (p.uuid)}
          <Chip
            label={p.first_name}
            avatar={{
              name: [p.first_name, p.last_name].filter(Boolean).join(' '),
              src: mediaUrl(p.avatar)
            }}
            active={p.uuid === person.uuid}
            aria-pressed={p.uuid === person.uuid}
            onclick={() => (chosen = p.uuid)}
          />
        {/each}
      </div>
    {/if}

    <Segmented
      label={t('portal.feed.view')}
      options={[
        { value: 'posts', label: t('portal.feed.posts') },
        { value: 'photos', label: t('portal.feed.photos') }
      ]}
      bind:value={view}
    />

    {#if view === 'posts'}
      <div class="feed" role="feed" aria-busy={feed.isFetching}>
        <ComposerPrompt
          who={{ name: guestName, avatar: null }}
          text={t('portal.feed.prompt', { name: personName })}
          onopen={write}
        />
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
        {:else if !posts.length}
          <EmptyState
            icon={MessagesSquare}
            title={t('portal.feed.noPosts')}
            text={t('portal.feed.noPostsText', { name: personName })}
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
    {:else if gallery.isPending}
      <Skeleton shape="block" size="var(--s16)" />
    {:else if gallery.isError}
      <EmptyState title={errorText(gallery.error)} compact>
        {#snippet action()}
          <Button onclick={() => gallery.refetch()}>{t('ui.retry')}</Button>
        {/snippet}
      </EmptyState>
    {:else if !gallery.data.images.length}
      <EmptyState icon={ImageIcon} title={t('portal.feed.noPhotos')} compact />
    {:else}
      <PhotoGallery
        images={gallery.data.images}
        title={t('portal.feed.photosOf', { name: personName })}
      />
    {/if}

    <PortalPostSheet
      bind:open={writing}
      contact={{ uuid: person.uuid, name: personName }}
      {editing}
    />
  {/if}
</div>

<PortalPrefsSheet bind:open={prefsOpen} />

<style>
  .portal {
    display: grid;
    gap: var(--s4);
    max-width: 42rem;
    min-height: 100dvh;
    align-content: start;
    margin: 0 auto;
    padding: var(--s6) var(--s4) var(--s10);
  }

  .loading,
  .feed {
    display: grid;
    gap: var(--s4);
  }

  .people {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .more {
    display: flex;
    justify-content: center;
  }

  @media (width >= 768px) {
    .portal {
      padding-top: var(--s10);
    }
  }
</style>
