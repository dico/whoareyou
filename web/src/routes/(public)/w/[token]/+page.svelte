<!--
  A shared wishlist, /w/<token>: the link made with «Del» on Ønskelister, opened by someone
  without a login (grandparents). A link that was stopped, or never was, says so.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import { page } from '$app/state';
  import Gift from '@lucide/svelte/icons/gift';
  import { ApiError } from '#lib/api/client.ts';
  import { publicWishlistQuery } from '#lib/api/queries/gifts.ts';
  import PublicWishlist from '#lib/domain/PublicWishlist.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';

  const list = createQuery(() => publicWishlistQuery(page.params.token ?? ''));
  const gone = $derived(
    (list.error instanceof ApiError && list.error.status === 404) || list.data?.people.length === 0
  );
  const one = $derived(list.data?.people.length === 1 ? list.data.people[0] : undefined);
  const title = $derived(
    one ? t('gifts.public.titleOne', { name: one.first_name }) : t('gifts.public.titleMany')
  );
</script>

<svelte:head>
  <title>{title}</title>
</svelte:head>

{#if gone}
  <EmptyState
    level={1}
    icon={Gift}
    title={t('gifts.public.gone')}
    text={t('gifts.public.goneText')}
  />
{:else if list.error}
  <EmptyState level={1} icon={Gift} title={t('gifts.public.failed')}>
    {#snippet action()}
      <Button onclick={() => void list.refetch()}>{t('ui.retry')}</Button>
    {/snippet}
  </EmptyState>
{:else if list.data}
  <PublicWishlist list={list.data} />
{:else}
  <div aria-busy="true"><Skeleton lines={6} /></div>
{/if}
