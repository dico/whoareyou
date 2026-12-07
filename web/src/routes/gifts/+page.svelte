<!-- Planlegging: the plan for the next occasion, or the one in ?event= (GiftPlan). -->
<script lang="ts">
  import { page } from '$app/state';
  import GiftPlan from '#lib/domain/GiftPlan.svelte';
</script>

<GiftPlan event={page.url.searchParams.get('event')} section="planning" />
