<!--
  One post in the timeline (draft 01): who wrote it and who it is about («Kari med Jonas og
  Ella»), when and where (and in which group), the text with mentions as links, photos,
  documents as rows that open the file, a link card, and likes and comments. A sensitive post
  says so next to the time. The ⋯ menu opens the post in v1 or deletes it.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Heart from '@lucide/svelte/icons/heart';
  import Link2 from '@lucide/svelte/icons/link-2';
  import Lock from '@lucide/svelte/icons/lock';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { TimelinePost } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { deletePost, toggleReaction } from '#lib/api/queries/posts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatAgo, formatList, listSeparators } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import PhotoGrid from '#lib/ui/PhotoGrid.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import DocumentRow from './DocumentRow.svelte';
  import { allowed, deniedText } from './permissions.ts';
  import { fileName, headline, isDocument, isImage, nameOf, parseBody } from './posts.ts';

  let {
    post,
    inGroup = null
  }: {
    post: TimelinePost;
    /** Shown on this group's page: its name is left out, a subgroup's is not. */
    inGroup?: string | null;
  } = $props();

  const react = createMutation(() => toggleReaction);
  const remove = createMutation(() => deletePost);
  // Deleting is as the role allows: any post, only one's own, or none (lib/domain/permissions.ts).
  const me = createQuery(() => meQuery());
  const mayDelete = $derived(allowed(me.data?.permissions, 'posts.delete', post.mine));

  /** «Kari med Jonas og Ella» as pieces: names (linked when they are someone) and words. */
  const line = $derived.by(() => {
    const head = headline(post);
    const separators = listSeparators(head.people.length);
    const out: { text: string; name?: boolean; uuid?: string }[] = [];
    if (head.author)
      out.push({ text: head.author, name: true, uuid: post.author?.uuid ?? undefined });
    if (head.joiner)
      out.push({ text: `${out.length ? ' ' : ''}${t(`timeline.post.${head.joiner}`)} ` });
    head.people.forEach((person, i) => {
      if (i > 0) out.push({ text: separators[i] ?? ', ' });
      out.push({ text: nameOf(person), name: true, uuid: person.uuid });
    });
    return out;
  });
  const parts = $derived(parseBody(post.body.trim()));
  const photos = $derived.by(() => {
    const images = post.media.filter(isImage);
    return images.map((m, i) => ({
      src: mediaUrl(m.medium_path ?? m.thumbnail_path ?? m.file_path),
      href: mediaUrl(m.file_path),
      alt: t('timeline.post.photo', { n: i + 1, count: images.length })
    }));
  });
  const documents = $derived(post.media.filter(isDocument));
  const v1Post = $derived(`/?post=${post.uuid}`);

  async function askDelete() {
    const ok = await confirmDialog({
      title: t('timeline.post.deleteConfirm'),
      text: t('timeline.post.deleteText'),
      confirmLabel: t('timeline.post.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: post.uuid },
      { onSuccess: () => toast(t('timeline.post.deleted'), { tone: 'ok' }) }
    );
  }
</script>

<article class="post" data-post={post.uuid}>
  <header class="head">
    <Avatar name={post.author?.name ?? '?'} src={mediaUrl(post.author?.avatar)} size="lg" />
    <div class="who">
      <p class="line">
        {#each line as piece, i (i)}{#if piece.uuid}<a
              class="name"
              href={resolve('/contacts/[uuid]', { uuid: piece.uuid })}
            >
              {piece.text}
            </a>{:else if piece.name}<span class="name">{piece.text}</span>{:else}<span
              class="joiner"
            >
              {piece.text}
            </span>{/if}{/each}
      </p>
      <p class="meta">
        <span>{formatAgo(post.post_date)}</span>
        {#if post.place}<span class="dot">·</span><MapPin /><span>{post.place}</span>{/if}
        {#if post.group && post.group.uuid !== inGroup}
          <span class="dot">·</span><a
            class="group"
            href={resolve('/groups/[uuid]', { uuid: post.group.uuid })}
          >
            {post.group.name}
          </a>
        {/if}
        {#if post.visibility === 'private'}
          <span class="dot">·</span><Lock /><span>{t('timeline.post.private')}</span>
        {/if}
        {#if post.is_sensitive}
          <span class="dot">·</span><EyeOff /><span>{t('sensitive.markShort')}</span>
        {/if}
      </p>
    </div>
    <Menu
      label={t('timeline.post.menu')}
      items={[
        { label: t('timeline.post.openV1'), icon: Link2, href: v1Post },
        { separator: true },
        mayDelete
          ? { label: t('timeline.post.delete'), icon: Trash2, danger: true, onselect: askDelete }
          : { label: t('timeline.post.delete'), icon: Trash2, disabled: true, hint: deniedText() }
      ]}
    >
      {#snippet trigger(props)}
        <IconButton icon={Ellipsis} label={t('timeline.post.menu')} {...props} />
      {/snippet}
    </Menu>
  </header>

  {#if parts.length}
    <p class="text">
      {#each parts as part, i (i)}{#if 'uuid' in part}<a
            href={resolve('/contacts/[uuid]', { uuid: part.uuid })}
          >
            {part.name}
          </a>{:else}{part.text}{/if}{/each}
    </p>
  {/if}

  {#if photos.length}
    <div class="photos">
      <PhotoGrid
        {photos}
        label={(n: number, count: number) => t('timeline.post.photo', { n, count })}
      />
    </div>
  {/if}

  {#if documents.length}
    <div class="files">
      <List inset label={t('timeline.post.files')}>
        {#each documents as doc (doc.id)}
          <DocumentRow name={fileName(doc)} href={mediaUrl(doc.file_path)} />
        {/each}
      </List>
    </div>
  {/if}

  {#if post.link_preview}
    {@const link = post.link_preview}
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- another site -->
    <a class="link" href={link.url} target="_blank" rel="noopener noreferrer">
      {#if link.image_url}<img src={link.image_url} alt="" loading="lazy" />{/if}
      <span class="link-text">
        <small>{link.site_name ?? new URL(link.url).hostname}</small>
        <b>{link.title ?? link.url}</b>
      </span>
    </a>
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
    <!-- Comments are read and written in v1 until v2 has them. -->
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
    <a class="comments" href={v1Post} data-sveltekit-reload title={t('timeline.post.commentInV1')}>
      <MessageCircle />
      {post.comment_count === 1
        ? t('timeline.post.comment')
        : t('timeline.post.comments', { count: post.comment_count })}
    </a>
  </footer>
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

  .line {
    line-height: var(--leading-tight);
  }

  .name {
    color: var(--text);
    font-weight: 600;
  }

  a.name:hover {
    text-decoration: underline;
  }

  .joiner {
    color: var(--text-2);
    white-space: pre;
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

  .meta :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .group:hover {
    color: var(--primary);
  }

  .text {
    margin-top: var(--s3);
    line-height: var(--leading);
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  .text a {
    color: var(--primary);
    font-weight: 550;
  }

  .photos {
    margin-top: var(--s3);
  }

  .files {
    margin-top: var(--s3);
  }

  .link {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    overflow: hidden;
    margin-top: var(--s3);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    color: inherit;
  }

  .link img {
    width: var(--s16);
    height: 100%;
    min-height: var(--s16);
    object-fit: cover;
  }

  .link-text {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--s1);
    padding: var(--s3) var(--s4);
  }

  .link small {
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 550;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .link b {
    font-weight: 600;
    line-height: var(--leading-tight);
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    margin-top: var(--s3);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .grow {
    flex: 1;
  }

  .comments {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    color: var(--text-3);
  }

  .comments:hover {
    color: var(--text);
  }

  .comments :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }
</style>
