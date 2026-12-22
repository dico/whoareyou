<!--
  One post in the family portal, shaped like PostCard: who wrote it (and «om Ella» when it is
  about someone else), when, the text (mentions as plain names, since a guest has no person
  pages), photos and videos in PhotoGrid (PhotoViewer), hearts, and the comments in place
  (PortalComments). The guest's own post has ⋯ with «Endre» (the parent opens the sheet) and
  «Slett».
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Heart from '@lucide/svelte/icons/heart';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { PortalPost } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { deletePortalPost, togglePortalReaction } from '#lib/api/queries/portal.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatAgo, formatDateTime, formatList } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PhotoGrid from '#lib/ui/PhotoGrid.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { displayPathOf, isImage, isVideo, plainText } from '../posts.ts';
  import PortalComments from './PortalComments.svelte';

  let {
    post,
    onedit
  }: {
    post: PortalPost;
    /** «Endre» on the guest's own post; left out when the guest may not write (can_post). */
    onedit?: (post: PortalPost) => void;
  } = $props();

  const react = createMutation(() => togglePortalReaction);
  const remove = createMutation(() => deletePortalPost);

  let commentsOpen = $state(false);
  let writeNow = $state(false);

  const aboutName = $derived(
    post.about ? [post.about.first_name, post.about.last_name].filter(Boolean).join(' ') : ''
  );
  const name = $derived(post.author?.name || aboutName || '?');
  const avatar = $derived(post.author ? post.author.avatar : (post.about?.avatar ?? null));
  /** «om Ella» when the writer is someone else than the person it is about. */
  const about = $derived(post.author && aboutName && aboutName !== name ? aboutName : '');
  const text = $derived(plainText(post.body ?? '').trim());

  // A long text stops at seven lines, with «Vis mer» only when it really runs over.
  let textEl: HTMLElement | undefined = $state();
  let expanded = $state(false);
  let overflows = $state(false);
  $effect(() => {
    const el = textEl;
    void text;
    if (!el || expanded) return;
    const measure = () => (overflows = el.scrollHeight > el.clientHeight + 1);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  });

  const shown = $derived(
    post.media
      .map((m) => ({ ...m, file_type: m.file_type ?? '' }))
      .filter((m) => isImage(m) || isVideo(m))
  );
  const photos = $derived(
    shown.map((m, i) => {
      const video = isVideo(m);
      return {
        kind: video ? ('video' as const) : ('image' as const),
        src: mediaUrl(video ? (m.medium_path ?? m.thumbnail_path) : displayPathOf(m)),
        href: mediaUrl(m.file_path),
        alt: t(video ? 'timeline.post.video' : 'timeline.post.photo', {
          n: i + 1,
          count: shown.length
        })
      };
    })
  );

  const menu: MenuItem[] = $derived([
    ...(onedit
      ? [
          { label: t('timeline.post.edit'), icon: Pencil, onselect: () => onedit(post) },
          { separator: true as const }
        ]
      : []),
    { label: t('timeline.post.delete'), icon: Trash2, danger: true, onselect: askDelete }
  ]);

  async function askDelete() {
    const ok = await confirmDialog({
      title: t('timeline.post.deleteConfirm'),
      text: t('portal.post.deleteText'),
      confirmLabel: t('timeline.post.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: post.uuid },
      { onSuccess: () => toast(t('portal.post.deleted'), { tone: 'ok' }) }
    );
  }

  function toggleComments() {
    commentsOpen = !commentsOpen;
    writeNow = commentsOpen;
  }
</script>

<article class="post" data-post={post.uuid}>
  <header class="head">
    <Avatar {name} src={mediaUrl(avatar)} size="lg" />
    <div class="who">
      <p class="name">{name}</p>
      <p class="meta">
        <time datetime={post.post_date} title={formatDateTime(post.post_date)}>
          {formatAgo(post.post_date)}
        </time>
        {#if about}<span class="dot">·</span><span>
            {t('portal.feed.about', { name: about })}
          </span>{/if}
      </p>
    </div>
    {#if post.is_own}
      <Menu label={t('timeline.post.menu')} items={menu}>
        {#snippet trigger(props)}
          <IconButton icon={Ellipsis} label={t('timeline.post.menu')} {...props} />
        {/snippet}
      </Menu>
    {/if}
  </header>

  {#if text}
    <p class="text" class:clamped={!expanded} id="text-{post.uuid}" bind:this={textEl}>{text}</p>
    {#if overflows}
      <button
        type="button"
        class="more"
        aria-expanded={expanded}
        aria-controls="text-{post.uuid}"
        onclick={() => (expanded = !expanded)}
      >
        {expanded ? t('ui.collapse') : t('ui.expand')}
      </button>
    {/if}
  {/if}

  {#if photos.length}
    <div class="photos">
      <PhotoGrid
        {photos}
        label={(n: number, count: number) => t('timeline.post.photo', { n, count })}
      />
    </div>
  {/if}

  <footer class="foot">
    <Button
      size="sm"
      variant="ghost"
      icon={Heart}
      pressed={post.reacted}
      onclick={() => react.mutate({ uuid: post.uuid })}
    >
      {post.reaction_count || t('timeline.post.like')}
    </Button>
    {#if post.reaction_names.length}
      <span class="likes">
        {t('timeline.post.likes', { names: formatList(post.reaction_names) })}
      </span>
    {/if}
    <span class="grow"></span>
    <Button
      size="sm"
      variant="ghost"
      icon={MessageCircle}
      aria-expanded={commentsOpen}
      onclick={toggleComments}
    >
      {post.comment_count === 0
        ? t('timeline.post.commentAction')
        : post.comment_count === 1
          ? t('timeline.post.comment')
          : t('timeline.post.comments', { count: post.comment_count })}
    </Button>
  </footer>

  {#if commentsOpen}
    <PortalComments post={post.uuid} focus={writeNow} />
  {/if}
</article>

<style>
  .post {
    padding: var(--card-pad);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
  }

  .head {
    display: flex;
    align-items: center;
    gap: var(--s3);
  }

  .who {
    flex: 1;
    min-width: 0;
  }

  .name {
    color: var(--text);
    font-weight: 600;
    line-height: var(--leading-tight);
    overflow-wrap: anywhere;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s1);
    margin-top: var(--s1);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .text {
    margin-top: var(--s3);
    line-height: var(--leading);
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  .text.clamped {
    display: -webkit-box;
    overflow: hidden;
    -webkit-line-clamp: 7;
    line-clamp: 7;
    -webkit-box-orient: vertical;
  }

  .more {
    min-height: var(--control-h-sm);
    color: var(--text-2);
    font-weight: 600;
  }

  .more:hover {
    color: var(--text);
    text-decoration: underline;
  }

  .photos {
    margin-top: var(--s3);
  }

  .foot {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin-top: var(--s3);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .likes {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .grow {
    flex: 1;
  }

  .foot > :global(button) {
    flex-shrink: 0;
  }
</style>
