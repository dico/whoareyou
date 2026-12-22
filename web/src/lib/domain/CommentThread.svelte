<!--
  The comments under a post as a list and a field, without knowing where they come from:
  oldest first, each with face, name (a link when `href` is set), the text and when, and a
  bin on those `canDelete` allows (asked first). At the end a field to write one: Enter sends,
  Shift+Enter makes a new line. Plain text, as in v1. PostComments (a member's) and
  PortalComments (a guest's) give it the comments and do the writing; without `onsend` (a
  portal guest who may not write) there is no field.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import SendHorizontal from '@lucide/svelte/icons/send-horizontal';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatAgo, formatDateTime } from '#lib/ui/format.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import { errorText } from './error-text.ts';
  import type { CommentView } from './posts.ts';

  let {
    comments,
    error = null,
    me,
    focus = false,
    sending = false,
    onsend,
    ondelete
  }: {
    /** Undefined while they load. */
    comments: readonly CommentView[] | undefined;
    /** Why they could not be read. */
    error?: unknown;
    /** Who writes: the face by the field. */
    me: { name: string; avatar: string | null };
    /** Put the caret in the field when opened («Kommenter»). */
    focus?: boolean;
    sending?: boolean;
    /** Sends a comment; the field is emptied when it resolves, and says why when it fails. */
    onsend?: (body: string) => Promise<unknown>;
    /** Removes one, after asking. */
    ondelete: (comment: CommentView) => void;
  } = $props();

  let text = $state('');
  let failure = $state('');
  let field = $state<HTMLTextAreaElement>();

  $effect(() => {
    if (focus && field) void tick().then(() => field?.focus());
  });

  async function send() {
    const body = text.trim();
    if (!body || sending || !onsend) return;
    failure = '';
    try {
      await onsend(body);
      text = '';
    } catch (err) {
      failure = t('timeline.comments.failed', { reason: errorText(err) });
    }
  }

  function keys(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  async function askDelete(comment: CommentView) {
    const ok = await confirmDialog({
      title: t('timeline.comments.deleteConfirm'),
      text: comment.body.length > 120 ? `${comment.body.slice(0, 120)} …` : comment.body,
      confirmLabel: t('timeline.comments.delete'),
      danger: true
    });
    if (ok) ondelete(comment);
  }
</script>

<section class="comments" aria-label={t('timeline.comments.label')}>
  {#if error}
    <p class="quiet">{errorText(error)}</p>
  {:else if !comments}
    <div class="loading" aria-busy="true">
      <Skeleton lines={2} />
    </div>
  {:else if comments.length}
    <ol class="list">
      {#each comments as comment (comment.id)}
        <li class="comment">
          <Avatar name={comment.name} src={mediaUrl(comment.avatar)} size="sm" />
          <div class="body">
            <div class="bubble">
              {#if comment.href}
                <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller resolves it -->
                <a class="name" href={comment.href}>{comment.name}</a>
              {:else}
                <span class="name">{comment.name}</span>
              {/if}
              <p class="text">{comment.body}</p>
            </div>
            <div class="meta">
              <time datetime={comment.created_at} title={formatDateTime(comment.created_at)}>
                {formatAgo(comment.created_at)}
              </time>
              {#if comment.canDelete}
                <IconButton
                  icon={Trash2}
                  size="sm"
                  label={t('timeline.comments.deleteOf', { name: comment.name })}
                  onclick={() => askDelete(comment)}
                />
              {/if}
            </div>
          </div>
        </li>
      {/each}
    </ol>
  {/if}

  {#if onsend}
    <form
      class="write"
      onsubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <Avatar name={me.name || '?'} src={mediaUrl(me.avatar)} size="sm" />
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
        disabled={!text.trim() || sending}
      />
    </form>
  {/if}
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
