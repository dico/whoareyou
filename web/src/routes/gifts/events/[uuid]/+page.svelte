<!--
  One occasion's page under Gaver › Anledninger (v1's path too): who gets what, and what the
  family got (GiftPlanner, draft 03c C).
-->
<script lang="ts">
  import { page } from '$app/state';
  import GiftPlanner from '#lib/domain/GiftPlanner.svelte';
</script>

{#if page.params.uuid}
  <GiftPlanner event={page.params.uuid} />
{/if}
