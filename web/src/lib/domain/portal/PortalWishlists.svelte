<!--
  Ønskelister in the family portal (see_wishlists, edit_own_wishes): the lists drawn as a
  share link draws them (PublicWishlist), the guest's own first, where they add and change
  their wishes (PortalWishSheet). A guest without the right is told so (the API answers 403).
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import Gift from '@lucide/svelte/icons/gift';
  import Lock from '@lucide/svelte/icons/lock';
  import type { PortalWish } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { portalWishlistsQuery } from '#lib/api/queries/portal.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { errorText } from '../error-text.ts';
  import PublicWishlist from '../PublicWishlist.svelte';
  import PortalWishSheet from './PortalWishSheet.svelte';

  const lists = createQuery(portalWishlistsQuery);
  const people = $derived(lists.data?.people ?? []);

  let writing = $state(false);
  let editing = $state<PortalWish | null>(null);

  function add() {
    editing = null;
    writing = true;
  }

  function edit(person: number, id: number) {
    editing = people[person]?.items.find((w) => w.id === id) ?? null;
    writing = editing !== null;
  }
</script>

{#if lists.isPending}
  <div aria-busy="true"><Skeleton lines={6} /></div>
{:else if lists.error instanceof ApiError && lists.error.status === 403}
  <EmptyState icon={Lock} title={t('portal.noAccess')} text={t('portal.noAccessText')} level={2} />
{:else if lists.isError}
  <EmptyState title={errorText(lists.error)}>
    {#snippet action()}
      <Button onclick={() => lists.refetch()}>{t('ui.retry')}</Button>
    {/snippet}
  </EmptyState>
{:else if !people.length}
  <EmptyState
    icon={Gift}
    title={t('portal.wishes.none')}
    text={t('portal.wishes.noneText')}
    level={2}
  />
{:else}
  <PublicWishlist
    list={{ people }}
    header={false}
    editable={(i: number) => people[i]?.editable ?? false}
    onadd={add}
    onedit={edit}
  />
{/if}

<PortalWishSheet bind:open={writing} wish={editing} />
