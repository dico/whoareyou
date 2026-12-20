<!--
  The comments under a post, opened in place from the card's «2 kommentarer» (v1's
  post-list comments), drawn by CommentThread: the name links to the person, and «Slett» is
  on your own (an admin's on all). A comment from another device shows up by itself (the list
  is under ['posts']).
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { addComment, commentsQuery, deleteComment } from '#lib/api/queries/posts.ts';
  import CommentThread from './CommentThread.svelte';
  import type { CommentView } from './posts.ts';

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

  const comments: CommentView[] | undefined = $derived(
    list.data?.comments.map((c) => ({
      id: c.id,
      body: c.body,
      created_at: c.created_at,
      name: c.user.first_name,
      avatar: c.user.avatar,
      href: c.contact_uuid ? resolve('/contacts/[uuid=uuid]', { uuid: c.contact_uuid }) : null,
      canDelete: c.can_delete
    }))
  );
</script>

<CommentThread
  {comments}
  error={list.error}
  me={{ name: myName, avatar: user?.avatar ?? null }}
  {focus}
  sending={add.isPending}
  onsend={(body: string) => add.mutateAsync({ uuid: post, body })}
  ondelete={(comment: CommentView) => remove.mutate({ uuid: post, id: comment.id })}
/>
