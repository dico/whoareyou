<!--
  A guest's view of every photo of one person in the family portal, large in the viewer.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import ImageIcon from '@lucide/svelte/icons/image';
  import type { PortalContact } from '#contracts';
  import { portalGalleryQuery } from '#lib/api/queries/portal.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import PhotoGallery from '../PhotoGallery.svelte';
  import { errorText } from '../error-text.ts';

  let { person }: { person: PortalContact } = $props();

  const gallery = createQuery(() => portalGalleryQuery(person.uuid));
</script>

{#if gallery.isPending}
  <Skeleton shape="block" size="var(--s16)" />
{:else if gallery.isError}
  <EmptyState title={errorText(gallery.error)} compact>
    {#snippet action()}
      <Button onclick={() => gallery.refetch()}>{t('ui.retry')}</Button>
    {/snippet}
  </EmptyState>
{:else if !gallery.data.images.length}
  <EmptyState icon={ImageIcon} title={t('portal.feed.noPhotos')} compact />
{:else}
  <PhotoGallery
    images={gallery.data.images}
    title={t('portal.feed.photosOf', { name: person.first_name })}
  />
{/if}
