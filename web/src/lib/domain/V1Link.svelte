<!-- "Open this page in v1". Only while v2 lives at /v2; removed at the switch in phase 7. -->
<script lang="ts">
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { v1Href } from './nav.ts';

  let { path, label }: { path: string; label?: string } = $props();
  const text = $derived(label ?? t('shell.v1.open'));
</script>

<!-- Outside the /v2 base, so SvelteKit does a full page load into v1. -->
<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
<a class="v1" href={v1Href(path)} title={text} data-sveltekit-reload>
  <ExternalLink />
  <span>{text}</span>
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
