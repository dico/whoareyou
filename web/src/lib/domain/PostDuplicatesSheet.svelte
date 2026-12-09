<!--
  The same post stored more than once (Opprydding → Like innlegg), its copies side by side
  (stacked on a phone), so you can see that they are alike before merging them. Each copy has
  who wrote it and when it was stored, who sees it, who it is about, the whole text, its
  photos («Likt bilde» when another copy has the same one, «Bare her» when none has; a click
  shows them large) and its comments and reactions. Copy 1, the oldest, is kept. Below, what
  «Slå sammen» will do, as the server works it out with the plan the merge follows
  (GET /api/posts/duplicates/:uuid). Nothing changes until «Slå sammen».
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Check from '@lucide/svelte/icons/check';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import FileText from '@lucide/svelte/icons/file-text';
  import Merge from '@lucide/svelte/icons/merge';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type {
    CleanupPerson,
    DuplicatePostFile,
    DuplicatePostSide,
    PostDuplicateGroup
  } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { mergePosts, postDuplicateQuery } from '#lib/api/queries/cleanup.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import { formatDateTime } from '#lib/ui/format.ts';
  import Photo from '#lib/ui/Photo.svelte';
  import PhotoViewer, { type ViewerPhoto } from '#lib/ui/PhotoViewer.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import {
    copyByline,
    copyResponses,
    fileMark,
    postMergeLines,
    postsMergedText
  } from './cleanup.ts';
  import { fullName } from './people.ts';
  import { audienceOf, audienceShown } from './post-edit.ts';
  import { displayPathOf, fileName, isDocument, isImage, isVideo, plainText } from './posts.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    group
  }: {
    open: boolean;
    /** The group as the list has it; its first copy names it to the server. */
    group: PostDuplicateGroup | null;
  } = $props();

  const uuid = $derived(group?.posts[0]?.uuid ?? '');
  const detail = createQuery(() => ({
    ...postDuplicateQuery(uuid),
    enabled: open && Boolean(uuid)
  }));
  const merge = createMutation(() => mergePosts);

  const count = $derived(detail.data?.posts.length ?? group?.posts.length ?? 0);
  const gone = $derived(detail.error instanceof ApiError && detail.error.status === 404);

  /** Photos and videos, in the order the post shows them; documents are listed apart. */
  const visual = (copy: DuplicatePostSide) => copy.media.filter((m) => isImage(m) || isVideo(m));

  /** The small picture: a photo at a size that stays sharp, or a video's poster (if it has one). */
  const stillOf = (m: DuplicatePostFile) =>
    mediaUrl(isVideo(m) ? (m.medium_path ?? m.thumbnail_path) : displayPathOf(m));

  /** «Bilde 2 av 3, Likt bilde» */
  const photoLabel = (m: DuplicatePostFile, n: number, count: number) =>
    `${t(isVideo(m) ? 'timeline.post.video' : 'timeline.post.photo', { n, count })}, ${fileMark(m)}`;

  // One copy's photos large, with what they are under each
  let viewing = $state(false);
  let at = $state(0);
  let viewerTitle = $state('');
  let viewerPhotos = $state<ViewerPhoto[]>([]);

  function show(copy: DuplicatePostSide, n: number, index: number) {
    viewerPhotos = visual(copy).map((m) => ({
      kind: isVideo(m) ? 'video' : 'image',
      src: mediaUrl(m.file_path),
      thumb: stillOf(m),
      caption: fileMark(m)
    }));
    viewerTitle = t('cleanup.posts.copy', { n });
    at = index;
    viewing = true;
  }

  function submit() {
    if (!uuid) return;
    merge.mutate(
      { uuids: [uuid] },
      {
        onSuccess: (report) => {
          open = false;
          toast(postsMergedText(report), { tone: 'ok' });
        }
      }
    );
  }
</script>

{#snippet person(p: CleanupPerson)}
  <span class="person">
    <Avatar name={fullName(p)} src={mediaUrl(p.avatar)} size="xs" />
    <span>{fullName(p)}</span>
  </span>
{/snippet}

{#snippet side(copy: DuplicatePostSide, n: number)}
  {@const kept = n === 1}
  {@const audience = audienceShown(audienceOf(copy))}
  {@const AudienceIcon = audience.icon}
  {@const photos = visual(copy)}
  {@const documents = copy.media.filter(isDocument)}
  <li class="copy" class:kept>
    <header class="top">
      <h3>{t('cleanup.posts.copy', { n })}</h3>
      {#if kept}
        <Tag tone="primary" icon={Check}>{t('cleanup.posts.keeps')}</Tag>
      {:else}
        <Tag icon={Trash2}>{t('cleanup.posts.goes')}</Tag>
      {/if}
    </header>

    <p class="meta">{copyByline(copy)}</p>
    <p class="meta">
      <AudienceIcon />
      <span>{audience.label}</span>
      {#if copy.is_sensitive}
        <span aria-hidden="true">·</span>
        <EyeOff />
        <span>{t('sensitive.markShort')}</span>
      {/if}
    </p>

    <p class="people">
      {#if copy.about}
        <span class="label">{t('cleanup.posts.aboutLabel')}</span>
        {@render person(copy.about)}
      {/if}
      {#if copy.people.length}
        <span class="label">
          {copy.about ? t('cleanup.posts.withLabel') : t('cleanup.posts.aboutLabel')}
        </span>
        {#each copy.people as p (p.uuid)}{@render person(p)}{/each}
      {/if}
      {#if !copy.about && !copy.people.length}
        <span class="label">{t('cleanup.posts.nobody')}</span>
      {/if}
    </p>

    <p class="text">{plainText(copy.body.trim())}</p>

    {#if photos.length}
      <ul class="photos">
        {#each photos as m, i (m.id)}
          <li>
            <button
              type="button"
              class="photo"
              class:only={!m.same}
              aria-label={photoLabel(m, i + 1, photos.length)}
              onclick={() => show(copy, n, i)}
            >
              <Photo
                src={stillOf(m)}
                video={isVideo(m) ? mediaUrl(m.file_path) : null}
                play={isVideo(m)}
                badge={fileMark(m)}
                ratio="1 / 1"
              />
            </button>
          </li>
        {/each}
      </ul>
    {:else if !documents.length}
      <p class="meta">{t('cleanup.posts.noPhotos')}</p>
    {/if}

    {#if documents.length}
      <ul class="documents">
        {#each documents as doc (doc.id)}
          <li>
            <FileText />
            <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a file, not a page -->
            <a href={mediaUrl(doc.file_path)} target="_blank" rel="noopener noreferrer">
              {fileName(doc)}
            </a>
            <Tag>{fileMark(doc)}</Tag>
          </li>
        {/each}
      </ul>
    {/if}

    <p class="meta">{copyResponses(copy)}</p>
    {#if copy.comments.length}
      <ul class="comments">
        {#each copy.comments as c (c.id)}
          <li>
            <span class="said"><strong>{c.name}</strong> {c.body}</span>
            {#if !kept && !c.moves}<Tag>{t('cleanup.posts.commentThere')}</Tag>{/if}
          </li>
        {/each}
      </ul>
    {/if}
  </li>
{/snippet}

<Sheet
  bind:open
  title={t('cleanup.posts.sheetTitle', { n: count })}
  description={group ? formatDateTime(group.post_date) : undefined}
  size="lg"
>
  {#if detail.data}
    <div class="body">
      <ol class="copies">
        {#each detail.data.posts as copy, i (copy.uuid)}
          {@render side(copy, i + 1)}
        {/each}
      </ol>

      <div class="plan" data-testid="post-merge-plan">
        <p class="question">{t('cleanup.posts.question', { n: detail.data.posts.length })}</p>
        <ul>
          {#each postMergeLines(detail.data) as line (line)}
            <li>{line}</li>
          {/each}
        </ul>
      </div>
    </div>
  {:else if detail.isError}
    <FormError message={gone ? t('cleanup.posts.gone') : errorText(detail.error)} />
  {:else}
    <div class="loading" aria-busy="true">
      <p>{t('cleanup.merge.loading')}</p>
      <Skeleton lines={4} />
    </div>
  {/if}

  <PhotoViewer bind:open={viewing} bind:index={at} title={viewerTitle} photos={viewerPhotos} />

  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button
      variant="primary"
      icon={Merge}
      loading={merge.isPending}
      disabled={!detail.data || detail.isFetching}
      onclick={submit}
    >
      {t('cleanup.posts.merge')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .body {
    display: grid;
    gap: var(--s4);
  }

  /* Side by side while there is room, one under the other on a phone */
  .copies {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: var(--s3);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .copy {
    display: grid;
    align-content: start;
    gap: var(--s2);
    min-width: 0;
    padding: var(--s3);
    border: var(--hairline) solid var(--border-strong);
    border-radius: var(--radius-lg);
  }

  .copy.kept {
    border-color: var(--primary);
    outline: var(--hairline) solid var(--primary);
  }

  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
  }

  h3 {
    font-size: var(--t-md);
    font-weight: 650;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s1);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .meta :global(svg) {
    width: 14px;
    height: 14px;
  }

  .people {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s1) var(--s2);
    font-size: var(--t-sm);
  }

  .label {
    color: var(--text-2);
  }

  .person {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    font-weight: 600;
  }

  .text {
    padding-top: var(--s2);
    border-top: var(--hairline) solid var(--border);
    overflow-wrap: anywhere;
    white-space: pre-line;
  }

  .photos {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr));
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .photo {
    position: relative;
    display: block;
    width: 100%;
    overflow: hidden;
    border-radius: var(--radius-md);
    cursor: zoom-in;
  }

  /* A photo no other copy has, what makes the copies differ: a ring over the picture */
  .photo.only::after {
    content: '';
    position: absolute;
    inset: 0;
    border: 2px solid var(--accent);
    border-radius: inherit;
    pointer-events: none;
  }

  .photo:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .documents,
  .comments {
    display: grid;
    gap: var(--s1);
    margin: 0;
    padding: 0;
    font-size: var(--t-sm);
    list-style: none;
  }

  .documents li,
  .comments li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s1) var(--s2);
    min-width: 0;
  }

  .documents :global(svg) {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
    color: var(--text-2);
  }

  .documents a {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .said {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .plan {
    display: grid;
    gap: var(--s2);
    padding: var(--s3) var(--s4);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .question {
    font-weight: 650;
  }

  .plan ul {
    display: grid;
    gap: var(--s1);
    margin: 0;
    padding-left: var(--s5);
    color: var(--text-2);
  }

  .loading {
    display: grid;
    gap: var(--s2);
    color: var(--text-2);
  }
</style>
