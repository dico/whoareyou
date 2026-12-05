<!--
  One occasion's plan, opened from Hendelser (v1's path too): the same plan as Planlegging,
  with «Hendelser» as the current pill and a link back to the list (GiftPlan).
-->
<script lang="ts">
  import { page } from '$app/state';
  import GiftPlan from '#lib/domain/GiftPlan.svelte';
</script>

<GiftPlan event={page.params.uuid ?? null} section="events" />
