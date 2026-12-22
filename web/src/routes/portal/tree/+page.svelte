<!--
  /portal/tree: Slektstre for a guest with see_tree, one of their people at a time (PortalPeople,
  PortalTree). Without the right the API answers 403, and the page says so.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import Lock from '@lucide/svelte/icons/lock';
  import type { PortalContact } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { portalTreeQuery } from '#lib/api/queries/portal.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import PortalPeople from '#lib/domain/portal/PortalPeople.svelte';
  import PortalTree from '#lib/domain/portal/PortalTree.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';

  const tree = createQuery(portalTreeQuery);
</script>

<PageHeader title={t('portal.tree.title')} />

{#if tree.isPending}
  <div aria-busy="true"><Skeleton shape="block" size="var(--s16)" /></div>
{:else if tree.error instanceof ApiError && tree.error.status === 403}
  <EmptyState icon={Lock} title={t('portal.noAccess')} text={t('portal.noAccessText')} level={2} />
{:else if tree.isError}
  <EmptyState title={errorText(tree.error)}>
    {#snippet action()}
      <Button onclick={() => tree.refetch()}>{t('ui.retry')}</Button>
    {/snippet}
  </EmptyState>
{:else}
  <PortalPeople>
    {#snippet children(person: PortalContact)}
      <PortalTree {person} tree={tree.data} />
    {/snippet}
  </PortalPeople>
{/if}
