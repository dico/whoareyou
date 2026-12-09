<!--
  The comments under a post, opened in place from the card's «2 kommentarer» (v1's
  post-list comments): oldest first, each with face, name (a link to the person), the text
  and when, and «Slett» on your own (an admin's on all). At the end a field to write one:
  Enter sends, Shift+Enter makes a new line. Plain text, as in v1. A comment from another
  device shows up by itself (the list is under ['posts']).
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { resolve } from '$app/paths';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import SendHorizontal from '@lucide/svelte/icons/send-horizontal';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { PostComment } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { addComment, commentsQuery, deleteComment } from '#lib/api/queries/posts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatAgo, formatDateTime } from '#lib/ui/format.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import { errorText } from './error-text.ts';

  let {
    post,
    focus = false
  }: {
    /** The post's uuid. */
    post: string;
    /** Put the caret in the field when opened («Kommenter»). */
    focus?: boolean;
  } = $props();

  const me = createQuery(meQuery);
  const list = createQuery(() => commentsQuery(post));
  const add = createMutation(() => addComment);
  const remove = createMutation(() => deleteComment);
  const user = $derived(me.data?.user);
  const myName = $derived(user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : '');

  let text = $state('');
  let failure = $state('');
  let field = $state<HTMLTextAreaElement>();

  $effect(() => {
    if (focus && field) void tick().then(() => field?.focus());
  });

  function send() {
    const body = text.trim();
    if (!body || add.isPending) return;
    failure = '';
    add.mutate(
      { uuid: post, body },
      {
        onSuccess: () => (text = ''),
        onError: (error) => (failure = t('timeline.comments.failed', { reason: errorText(error) }))
      }
    );
  }

  function keys(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      send();
    }
  }

  async function askDelete(comment: PostComment) {
    const ok = await confirmDialog({
      title: t('timeline.comments.deleteConfirm'),
      text: comment.body.length > 120 ? `${comment.body.slice(0, 120)} …` : comment.body,
      confirmLabel: t('timeline.comments.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate({ uuid: post, id: comment.id });
  }
</script>

<section class="comments" aria-label={t('timeline.comments.label')}>
  {#if list.isPending}
    <div class="loading" aria-busy="true">
      <Skeleton lines={2} />
    </div>
  {:else if list.isError}
    <p class="quiet">{errorText(list.error)}</p>
  {:else if list.data.comments.length}
    <ol class="list">
      {#each list.data.comments as comment (comment.id)}
        {@const name = comment.user.first_name}
        <li class="comment">
          <Avatar {name} src={mediaUrl(comment.user.avatar)} size="sm" />
          <div class="body">
            <div class="bubble">
              {#if comment.contact_uuid}
                <a
                  class="name"
                  href={resolve('/contacts/[uuid=uuid]', { uuid: comment.contact_uuid })}
                >
                  {name}
                </a>
              {:else}
                <span class="name">{name}</span>
              {/if}
              <p class="text">{comment.body}</p>
            </div>
            <div class="meta">
              <time datetime={comment.created_at} title={formatDateTime(comment.created_at)}>
                {formatAgo(comment.created_at)}
              </time>
              {#if comment.can_delete}
                <IconButton
                  icon={Trash2}
                  size="sm"
                  label={t('timeline.comments.deleteOf', { name })}
                  onclick={() => askDelete(comment)}
                />
              {/if}
            </div>
          </div>
        </li>
      {/each}
    </ol>
  {/if}

  <form
    class="write"
    onsubmit={(event) => {
      event.preventDefault();
      send();
    }}
  >
    <Avatar name={myName || '?'} src={mediaUrl(user?.avatar)} size="sm" />
    <div class="field">
      <Textarea
        label={t('timeline.comments.write')}
        hideLabel
        placeholder={t('timeline.comments.placeholder')}
        bind:value={text}
        bind:element={field}
        rows={1}
        maxlength={10000}
        onkeydown={keys}
      />
    </div>
    <IconButton
      icon={SendHorizontal}
      variant={text.trim() ? 'primary' : 'ghost'}
      label={t('timeline.comments.send')}
      type="submit"
      disabled={!text.trim() || add.isPending}
    />
  </form>
  <FormError message={failure} />
</section>

<style>
  .comments {
    display: grid;
    gap: var(--s3);
    margin-top: var(--s3);
    padding-top: var(--s3);
    border-top: var(--hairline) solid var(--border);
  }

  .list {
    display: grid;
    gap: var(--s3);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .comment,
  .write {
    display: flex;
    align-items: flex-start;
    gap: var(--s2);
  }

  .write {
    align-items: center;
  }

  .body {
    display: grid;
    gap: var(--s1);
    min-width: 0;
  }

  .bubble {
    padding: var(--s2) var(--s3);
    border-radius: var(--radius-lg);
    background: var(--surface-2);
  }

  .name {
    color: var(--text);
    font-size: var(--t-sm);
    font-weight: 600;
  }

  a.name:hover {
    text-decoration: underline;
  }

  .text {
    font-size: var(--t-sm);
    line-height: var(--leading);
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  .meta {
    display: flex;
    align-items: center;
    gap: var(--s1);
    padding-left: var(--s3);
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  .meta :global(.icon-btn) {
    color: var(--text-3);
  }

  .field {
    flex: 1;
    min-width: 0;
  }

  /* One line to start with; it grows as you write */
  .field :global(textarea) {
    min-height: 0;
    resize: none;
  }

  .quiet {
    color: var(--text-3);
    font-size: var(--t-sm);
  }
</style>
