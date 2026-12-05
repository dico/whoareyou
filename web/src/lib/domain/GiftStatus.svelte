<!-- A gift's status as a pill: ideas look like ideas, anything bought looks done. -->
<script lang="ts">
  import type { GiftStatus } from '#contracts';
  import Status from '#lib/ui/Status.svelte';
  import { statusLabel, statusTone } from './gifts.ts';

  let { status }: { status: GiftStatus } = $props();
</script>

<Status tone={statusTone(status)}>{statusLabel(status)}</Status>
