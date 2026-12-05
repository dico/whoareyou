<!-- "Open this page in v1". Only while v2 lives at /v2; removed at the switch in phase 7. -->
<script lang="ts">
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import { v1Href } from './nav.ts';

  let { path, label = 'Åpne i gamle versjonen' }: { path: string; label?: string } = $props();
</script>

<!-- Outside the /v2 base, so SvelteKit does a full page load into v1. -->
<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
<a class="v1" href={v1Href(path)} title={label} data-sveltekit-reload>
  <ExternalLink />
  <span>{label}</span>
</a>

<style>
  .v1 {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--s3);
    border-radius: var(--radius-md);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .v1:hover {
    background: var(--surface-hover);
    color: var(--text);
  }
</style>
