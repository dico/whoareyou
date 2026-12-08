<!--
  The sheets a post card asks for (post-sheets.svelte.ts): «Endre» (the composer with the post
  in it) and «Flytt til en person / gruppe». Once, in the layout.
-->
<script lang="ts">
  import Composer from './Composer.svelte';
  import PostMoveSheet from './PostMoveSheet.svelte';
  import { postSheets } from './post-sheets.svelte.ts';
</script>

{#if postSheets.edit}
  {@const post = postSheets.edit}
  {#key post.uuid}
    <Composer
      bind:open={postSheets.editing}
      edit={post}
      about={post.about ?? undefined}
      group={post.group ?? undefined}
    />
  {/key}
{/if}

{#if postSheets.move}
  <PostMoveSheet
    bind:open={postSheets.moving}
    post={postSheets.move.post}
    to={postSheets.move.to}
  />
{/if}
