<!-- A path the app has no page for (v1's old addresses are sent on in +page.ts). -->
<script lang="ts">
  import { resolve } from '$app/paths';
  import House from '@lucide/svelte/icons/house';
  import MapPinOff from '@lucide/svelte/icons/map-pin-off';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
</script>

<PageHeader title={t('shell.notFound.title')} showOnPhone />

<Card>
  <EmptyState icon={MapPinOff} title={t('shell.notFound.title')} text={t('shell.notFound.text')}>
    {#snippet action()}
      <Button href={resolve('/')} icon={House}>{t('shell.notFound.home')}</Button>
    {/snippet}
  </EmptyState>
</Card>
