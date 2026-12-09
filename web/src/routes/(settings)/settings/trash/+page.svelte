<!--
  Papirkurv (admins): people and posts that were deleted, newest first. Each can be restored,
  or deleted for good after a clear question; «Tøm» empties a whole list the same way. The
  lists flow with the page.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import MessageSquare from '@lucide/svelte/icons/message-square';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import Undo2 from '@lucide/svelte/icons/undo-2';
  import Users from '@lucide/svelte/icons/users';
  import type { TrashedContact, TrashedPost } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    contactBinQuery,
    emptyContactBin,
    emptyPostBin,
    postBinQuery,
    purgeContact,
    purgePost,
    restoreContact,
    restorePost
  } from '#lib/api/queries/household.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import { fullName } from '#lib/domain/people.ts';
  import { allowed } from '#lib/domain/permissions.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatAgoInline, formatLongDate } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const me = createQuery(() => meQuery());
  // Admins, and whoever the household's roles let (lib/domain/permissions.ts)
  const admin = $derived(allowed(me.data?.permissions, 'cleanup'));
  const people = createQuery(() => ({ ...contactBinQuery(), enabled: admin }));
  const posts = createQuery(() => ({ ...postBinQuery(), enabled: admin }));
  const restorePerson = createMutation(() => restoreContact);
  const purgePerson = createMutation(() => purgeContact);
  const emptyPeople = createMutation(() => emptyContactBin);
  const bringBack = createMutation(() => restorePost);
  const purgeOne = createMutation(() => purgePost);
  const emptyPosts = createMutation(() => emptyPostBin);

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });

  const excerpt = (p: TrashedPost) => {
    const text = (p.body ?? '').replace(/\s+/g, ' ').trim();
    return text ? (text.length > 120 ? `${text.slice(0, 117)}…` : text) : t('household.noText');
  };

  function restoreOne(c: TrashedContact) {
    restorePerson.mutate(
      { uuid: c.uuid },
      { onSuccess: () => toast(t('household.restored', { name: fullName(c) }), { tone: 'ok' }) }
    );
  }

  async function purgeContactForGood(c: TrashedContact) {
    const name = fullName(c);
    const ok = await confirmDialog({
      title: t('household.purgeConfirm', { name }),
      text: t('household.purgeText'),
      confirmLabel: t('household.purge'),
      danger: true
    });
    if (ok) purgePerson.mutate({ uuid: c.uuid });
  }

  async function purgePostForGood(p: TrashedPost) {
    const ok = await confirmDialog({
      title: t('household.purgePostConfirm'),
      text: t('household.purgePostText'),
      confirmLabel: t('household.purge'),
      danger: true
    });
    if (ok) purgeOne.mutate({ uuid: p.uuid });
  }

  async function emptyAll(kind: 'people' | 'posts') {
    const ok = await confirmDialog({
      title: t(kind === 'people' ? 'household.emptyPeopleConfirm' : 'household.emptyPostsConfirm'),
      text: t('household.emptyText'),
      confirmLabel: t('household.emptyBin'),
      danger: true
    });
    if (!ok) return;
    if (kind === 'people') emptyPeople.mutate(undefined);
    else emptyPosts.mutate(undefined);
  }
</script>

<PageHeader title={t('household.trashTitle')} {back} />

<div class="cards">
  {#if me.data && !admin}
    <Card>
      <EmptyState
        icon={Trash2}
        title={t('household.adminOnly')}
        text={t('household.adminOnlyText')}
      />
    </Card>
  {:else}
    <p class="intro">{t('household.trashDesc')}</p>

    <Card
      title={t('household.people')}
      icon={Users}
      count={people.data ? people.data.contacts.length : undefined}
    >
      {#snippet action()}
        {#if people.data?.contacts.length}
          <Button
            size="sm"
            variant="danger"
            loading={emptyPeople.isPending}
            onclick={() => emptyAll('people')}
          >
            {t('household.emptyBin')}
          </Button>
        {/if}
      {/snippet}
      {#if people.data}
        <ul class="rows">
          {#each people.data.contacts as contact (contact.uuid)}
            <li class="row">
              <Avatar name={fullName(contact)} src={mediaUrl(contact.avatar)} />
              <span class="what">
                <span class="title">{fullName(contact)}</span>
                <span class="sub">
                  {t('household.deletedWhen', { when: formatAgoInline(contact.deleted_at) })}
                </span>
              </span>
              <span class="actions">
                <Button size="sm" icon={Undo2} onclick={() => restoreOne(contact)}>
                  {t('household.restore')}
                </Button>
                <Menu
                  label={fullName(contact)}
                  items={[
                    {
                      label: t('household.purge'),
                      icon: Trash2,
                      danger: true,
                      onselect: () => void purgeContactForGood(contact)
                    }
                  ]}
                >
                  {#snippet trigger(props)}
                    <IconButton
                      icon={Ellipsis}
                      label={t('household.more', { name: fullName(contact) })}
                      {...props}
                    />
                  {/snippet}
                </Menu>
              </span>
            </li>
          {:else}
            <li class="none">{t('household.noPeople')}</li>
          {/each}
        </ul>
      {:else if people.isError}
        <EmptyState compact title={errorText(people.error)} />
      {:else}
        <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
      {/if}
    </Card>

    <Card
      title={t('household.posts')}
      icon={MessageSquare}
      count={posts.data ? posts.data.posts.length : undefined}
    >
      {#snippet action()}
        {#if posts.data?.posts.length}
          <Button
            size="sm"
            variant="danger"
            loading={emptyPosts.isPending}
            onclick={() => emptyAll('posts')}
          >
            {t('household.emptyBin')}
          </Button>
        {/if}
      {/snippet}
      {#if posts.data}
        <ul class="rows">
          {#each posts.data.posts as post (post.uuid)}
            <li class="row">
              <span class="what">
                <span class="title">{excerpt(post)}</span>
                <span class="sub">
                  {[
                    t('household.postFrom', { date: formatLongDate(new Date(post.post_date)) }),
                    post.media_count === 1
                      ? t('household.photoOne')
                      : post.media_count
                        ? t('household.photos', { n: post.media_count })
                        : '',
                    t('household.deletedWhen', { when: formatAgoInline(post.deleted_at) })
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <span class="actions">
                <Button
                  size="sm"
                  icon={Undo2}
                  onclick={() =>
                    bringBack.mutate(
                      { uuid: post.uuid },
                      { onSuccess: () => toast(t('household.postRestored'), { tone: 'ok' }) }
                    )}
                >
                  {t('household.restore')}
                </Button>
                <Menu
                  label={excerpt(post)}
                  items={[
                    {
                      label: t('household.purge'),
                      icon: Trash2,
                      danger: true,
                      onselect: () => void purgePostForGood(post)
                    }
                  ]}
                >
                  {#snippet trigger(props)}
                    <IconButton
                      icon={Ellipsis}
                      label={t('household.more', { name: excerpt(post) })}
                      {...props}
                    />
                  {/snippet}
                </Menu>
              </span>
            </li>
          {:else}
            <li class="none">{t('household.noPosts')}</li>
          {/each}
        </ul>
      {:else if posts.isError}
        <EmptyState compact title={errorText(posts.error)} />
      {:else}
        <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
      {/if}
    </Card>
  {/if}
</div>

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .intro {
    color: var(--text-2);
  }

  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .rows > li + li {
    border-top: var(--hairline) solid var(--border);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2) var(--s3);
    min-height: var(--tap);
    padding: var(--s2) var(--card-pad);
  }

  .what {
    display: grid;
    flex: 1 1 12rem;
    min-width: 0;
  }

  .title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .sub {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: var(--s1);
    margin-left: auto;
  }

  .none {
    padding: var(--s2) var(--card-pad) var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }
</style>
