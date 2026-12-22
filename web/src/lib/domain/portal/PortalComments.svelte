<!--
  The comments under a post in the family portal, drawn by CommentThread: names are not links
  (a guest has no person pages), and the guest may delete their own. A guest without can_post
  reads them without a field to write in.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import {
    addPortalComment,
    deletePortalComment,
    portalCommentsQuery,
    portalMeQuery
  } from '#lib/api/queries/portal.ts';
  import CommentThread from '../CommentThread.svelte';
  import type { CommentView } from '../posts.ts';

  let {
    post,
    focus = false
  }: {
    /** The post's uuid. */
    post: string;
    focus?: boolean;
  } = $props();

  const me = createQuery(portalMeQuery);
  /** can_post off: the comments are there to read, without the field. */
  const canPost = $derived(me.data?.rights.can_post ?? false);
  const list = createQuery(() => portalCommentsQuery(post));
  const add = createMutation(() => addPortalComment);
  const remove = createMutation(() => deletePortalComment);

  const comments: CommentView[] | undefined = $derived(
    list.data?.comments.map((c) => ({
      id: c.id,
      body: c.body,
      created_at: c.created_at,
      name: c.author,
      avatar: c.avatar,
      canDelete: c.is_own
    }))
  );
</script>

<CommentThread
  {comments}
  error={list.error}
  me={{ name: me.data?.guest.display_name ?? '', avatar: null }}
  {focus}
  sending={add.isPending}
  onsend={canPost ? (body: string) => add.mutateAsync({ uuid: post, body }) : undefined}
  ondelete={(comment: CommentView) => remove.mutate({ uuid: post, id: comment.id })}
/>
