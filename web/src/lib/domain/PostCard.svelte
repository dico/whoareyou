<!--
  One post in the timeline (draft 01): who wrote it and who it is about («Kari med Jonas og
  Ella», and tagged groups with who was in them then: PostGroupTag), when and where (and in which group), the text with mentions as links, photos,
  documents as rows that open the file, a link card, and likes and comments. A long text stops
  at seven lines, with «Vis mer» only when it really runs over (measured). Who sees it is
  said next to the time unless it is everyone, and a sensitive post says so too. The comments
  open in place (PostComments). A photo can be turned in the viewer («Roter»).
  The ⋯ menu: «Endre» (the composer with the post in it), «Flytt» to a person, a group or back
  to the timeline, who sees it, and «Slett». The sheets open through PostSheets in the layout.
  `focused` is the post a link pointed to («?post=»): marked for a moment, comments open.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Heart from '@lucide/svelte/icons/heart';
  import House from '@lucide/svelte/icons/house';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import Pencil from '@lucide/svelte/icons/pencil';
  import RotateCw from '@lucide/svelte/icons/rotate-cw';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import User from '@lucide/svelte/icons/user';
  import Users from '@lucide/svelte/icons/users';
  import type { PostGroup, TimelinePost } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { myCirclesQuery } from '#lib/api/queries/circles.ts';
  import { changePost, deletePost, rotatePhoto, toggleReaction } from '#lib/api/queries/posts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatAgo, formatList, listSeparators } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PhotoGrid from '#lib/ui/PhotoGrid.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import DocumentRow from './DocumentRow.svelte';
  import LinkCard from './LinkCard.svelte';
  import PostComments from './PostComments.svelte';
  import PostGroupTag from './PostGroupTag.svelte';
  import { allowed, deniedText } from './permissions.ts';
  import { PhotoTagging } from './photo-tagging.svelte.ts';
  import PhotoTagBar from './PhotoTagBar.svelte';
  import PhotoTagLayer from './PhotoTagLayer.svelte';
  import {
    audienceChange,
    audienceItems,
    audienceOf,
    audienceShown,
    sameAudience,
    type Audience
  } from './post-edit.ts';
  import { editPost, movePost } from './post-sheets.svelte.ts';
  import {
    displayPathOf,
    fileName,
    headline,
    isDocument,
    isImage,
    isVideo,
    nameOf,
    parseBody
  } from './posts.ts';

  let {
    post,
    inGroup = null,
    focused = false
  }: {
    post: TimelinePost;
    /** Shown on this group's page: its name is left out, a subgroup's is not. */
    inGroup?: string | null;
    /** The post a link pointed to: marked, with its comments open. */
    focused?: boolean;
  } = $props();

  const react = createMutation(() => toggleReaction);
  const remove = createMutation(() => deletePost);
  const change = createMutation(() => changePost);
  const rotate = createMutation(() => rotatePhoto);
  // Deleting is as the role allows: any post, only one's own, or none (lib/domain/permissions.ts).
  const me = createQuery(() => meQuery());
  const mayDelete = $derived(allowed(me.data?.permissions, 'posts.delete', post.mine));
  // The circles the user is in, for «Hvem ser det» in ⋯ (one query for every card)
  const circleList = createQuery(() => myCirclesQuery());

  // Comments open in place; a post a link pointed to opens with them
  let commentsOpen = $state(false);
  let writeNow = $state(false);
  $effect(() => {
    if (focused && post.comment_count > 0) commentsOpen = true;
  });

  /**
   * «Kari med Jonas og Ella» as pieces: names (linked when they are someone), tagged groups
   * (linked to the group, with who was in it then) and words.
   */
  const line = $derived.by(() => {
    const head = headline(post);
    const separators = listSeparators(head.people.length + head.groups.length);
    const out: { text: string; name?: boolean; uuid?: string; group?: PostGroup }[] = [];
    if (head.author)
      out.push({ text: head.author, name: true, uuid: post.author?.uuid ?? undefined });
    if (head.joiner)
      out.push({ text: `${out.length ? ' ' : ''}${t(`timeline.post.${head.joiner}`)} ` });
    head.people.forEach((person, i) => {
      if (i > 0) out.push({ text: separators[i] ?? ', ' });
      out.push({ text: nameOf(person), name: true, uuid: person.uuid });
    });
    head.groups.forEach((group, i) => {
      const at = head.people.length + i;
      if (at > 0) out.push({ text: separators[at] ?? ', ' });
      out.push({ text: group.name, group });
    });
    return out;
  });
  const parts = $derived(parseBody(post.body.trim()));

  // A long text stops at seven lines, with «Vis mer». Measured rather than counted, so the
  // button is there only when the text really runs over at this width.
  let textEl: HTMLElement | undefined = $state();
  let expanded = $state(false);
  let overflows = $state(false);
  $effect(() => {
    const el = textEl;
    void parts;
    if (!el || expanded) return;
    const measure = () => (overflows = el.scrollHeight > el.clientHeight + 1);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  });

  const shownMedia = $derived(post.media.filter((m) => isImage(m) || isVideo(m)));
  /** Tags on the photo shown in the viewer. */
  const photoTagging = new PhotoTagging();
  const photos = $derived.by(() => {
    const items = shownMedia;
    return items.map((m, i) => {
      const video = isVideo(m);
      return {
        kind: video ? ('video' as const) : ('image' as const),
        // A video has a poster only when it was made; otherwise the grid shows its first frame
        src: mediaUrl(video ? (m.medium_path ?? m.thumbnail_path) : displayPathOf(m)),
        href: mediaUrl(m.file_path),
        alt: t(video ? 'timeline.post.video' : 'timeline.post.photo', {
          n: i + 1,
          count: items.length
        })
      };
    });
  });
  const documents = $derived(post.media.filter(isDocument));

  // Who sees it: said next to the time unless it is everyone
  const audience = $derived(audienceOf(post));
  const audienceNow = $derived(audienceShown(audience));
  const audienceText = $derived(
    post.visibility === 'private' ? t('timeline.post.private') : audienceNow.label
  );

  /** Who sees it, at once; «Angre» puts it back. */
  function setAudience(next: Audience) {
    const before = audience;
    if (sameAudience(before, next)) return;
    change.mutate(
      { uuid: post.uuid, change: audienceChange(next) },
      {
        onSuccess: () =>
          toast(t('timeline.post.audienceSet', { who: audienceShown(next).label }), {
            tone: 'ok',
            action: {
              label: t('ui.undo'),
              run: () => change.mutate({ uuid: post.uuid, change: audienceChange(before) })
            }
          })
      }
    );
  }

  /** Back to the main timeline: about nobody and in no group. «Angre» puts it back. */
  function toTimeline() {
    const back = {
      about_contact_uuid: post.about?.uuid ?? null,
      company_uuid: post.group?.uuid ?? null
    };
    change.mutate(
      { uuid: post.uuid, change: { about_contact_uuid: null, company_uuid: null } },
      {
        onSuccess: () =>
          toast(t('timeline.move.movedHome'), {
            tone: 'ok',
            action: {
              label: t('ui.undo'),
              run: () => change.mutate({ uuid: post.uuid, change: back })
            }
          })
      }
    );
  }

  // Changing, moving and who sees it are left out for someone else's post unless the role
  // allows it (can_edit, can_change_visibility; domain/posts/access.ts on the server).
  const menu: MenuItem[] = $derived([
    ...(post.can_edit
      ? [
          { label: t('timeline.post.edit'), icon: Pencil, onselect: () => editPost(post) },
          { separator: true as const },
          { heading: t('timeline.move.heading') },
          {
            label: t('timeline.move.toPersonShort'),
            icon: User,
            onselect: () => movePost(post, 'person')
          },
          {
            label: t('timeline.move.toGroupShort'),
            icon: Users,
            onselect: () => movePost(post, 'group')
          },
          ...(post.about || post.group
            ? [{ label: t('timeline.move.toTimeline'), icon: House, onselect: toTimeline }]
            : []),
          { separator: true as const }
        ]
      : []),
    ...(post.can_change_visibility
      ? [
          { heading: t('timeline.post.audience') },
          ...audienceItems(audience, circleList.data?.circles ?? [], setAudience),
          { separator: true as const }
        ]
      : []),
    mayDelete
      ? { label: t('timeline.post.delete'), icon: Trash2, danger: true, onselect: askDelete }
      : { label: t('timeline.post.delete'), icon: Trash2, disabled: true, hint: deniedText() }
  ]);

  function toggleComments() {
    commentsOpen = !commentsOpen;
    writeNow = commentsOpen;
  }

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

{#snippet photoTags(at: number)}
  {@const media = shownMedia[at]}
  {#if media && isImage(media)}
    <PhotoTagLayer tagging={photoTagging} photo={{ media: media.id }} />
  {/if}
{/snippet}

{#snippet photoActions(at: number)}
  {@const media = shownMedia[at]}
  {#if media && isImage(media)}
    <PhotoTagBar tagging={photoTagging} photo={{ media: media.id }} />
  {/if}
  {#if media && isImage(media) && post.can_edit}
    <Button
      icon={RotateCw}
      loading={rotate.isPending}
      onclick={() => rotate.mutate({ uuid: post.uuid, media: media.id })}
    >
      {t('timeline.post.rotate')}
    </Button>
  {/if}
{/snippet}

<article class="post" class:focused data-post={post.uuid}>
  <header class="head">
    <Avatar name={post.author?.name ?? '?'} src={mediaUrl(post.author?.avatar)} size="lg" />
    <div class="who">
      <div class="line">
        {#each line as piece, i (i)}{#if piece.group}<PostGroupTag
              post={post.uuid}
              group={piece.group}
            />{:else if piece.uuid}<a
              class="name"
              href={resolve('/contacts/[uuid=uuid]', { uuid: piece.uuid })}
            >
              {piece.text}
            </a>{:else if piece.name}<span class="name">{piece.text}</span>{:else}<span
              class="joiner"
            >
              {piece.text}
            </span>{/if}{/each}
      </div>
      <p class="meta">
        <span>{formatAgo(post.post_date)}</span>
        {#if post.place}<span class="dot">·</span><span class="with-icon">
            <MapPin /><span>{post.place}</span>
          </span>{/if}
        {#if post.group && post.group.uuid !== inGroup}
          <span class="dot">·</span><a
            class="group"
            href={resolve('/groups/[uuid=uuid]', { uuid: post.group.uuid })}
          >
            {post.group.name}
          </a>
        {/if}
        {#if post.visibility !== 'shared'}
          {@const Icon = audienceNow.icon}
          <span class="dot">·</span><span
            class="with-icon"
            title={t('timeline.composer.audienceNow', { who: audienceNow.label })}
          >
            <Icon /><span>{audienceText}</span>
          </span>
        {/if}
        {#if post.is_sensitive}
          <span class="dot">·</span><span class="with-icon">
            <EyeOff /><span>{t('sensitive.markShort')}</span>
          </span>
        {/if}
      </p>
    </div>
    <Menu label={t('timeline.post.menu')} items={menu}>
      {#snippet trigger(props)}
        <IconButton icon={Ellipsis} label={t('timeline.post.menu')} {...props} />
      {/snippet}
    </Menu>
  </header>

  {#if parts.length}
    <p class="text" class:clamped={!expanded} id="text-{post.uuid}" bind:this={textEl}>
      {#each parts as part, i (i)}{#if 'uuid' in part}<a
            href={resolve('/contacts/[uuid=uuid]', { uuid: part.uuid })}
          >
            {part.name}
          </a>{:else}{part.text}{/if}{/each}
    </p>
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
        actions={photoActions}
        overlay={photoTags}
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
    <div class="link"><LinkCard link={post.link_preview} /></div>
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
    <PostComments post={post.uuid} focus={writeNow} />
  {/if}
</article>

<style>
  .post {
    padding: var(--card-pad);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    outline: 3px solid transparent;
    scroll-margin-top: var(--s16);
    transition:
      border-color var(--base),
      outline-color var(--base);
  }

  /* The post a link pointed to («?post=»): framed in the primary colour */
  .post.focused {
    border-color: var(--primary);
    outline-color: var(--primary-subtle);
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

  /* «Robert med Anne Lisbeth, Arne, Harald, Christine og Teo» wraps between the names; a long
     run that could not wrap pushed past the screen, and iOS then zoomed out the whole page. */
  .line {
    line-height: var(--leading-tight);
    overflow-wrap: anywhere;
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
    white-space: pre-wrap;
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
    flex: none;
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  /* The pin stays with the place when a long one wraps, and so on */
  .with-icon {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    min-width: 0;
    overflow-wrap: anywhere;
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

  .files {
    margin-top: var(--s3);
  }

  .link {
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

  /* On a phone the names give way, so «2 kommentarer» stays on the line */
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
