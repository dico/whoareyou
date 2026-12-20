<!--
  The people a guest may see, as chips, and the page for the one chosen. Every portal page
  that is about one person (posts, photos, later wishlists) wraps its content in this, so
  loading, errors, «nobody yet» and the choice live in one place. The choice is kept while
  the guest moves between the portal's pages.
-->
<script module lang="ts">
  const chosen = $state<{ uuid: string | null }>({ uuid: null });
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import Users from '@lucide/svelte/icons/users';
  import type { PortalContact } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { portalContactsQuery } from '#lib/api/queries/portal.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { errorText } from '../error-text.ts';

  let { children }: { children: Snippet<[PortalContact]> } = $props();

  const people = createQuery(portalContactsQuery);
  const list = $derived(people.data?.contacts ?? []);
  const person = $derived(list.find((p) => p.uuid === chosen.uuid) ?? list[0] ?? null);
</script>

{#if people.isPending}
  <div class="stack" aria-busy="true">
    <Skeleton shape="block" size="var(--s10)" />
    <Skeleton shape="block" size="var(--s16)" />
  </div>
{:else if people.isError}
  <EmptyState title={errorText(people.error)}>
    {#snippet action()}
      <Button onclick={() => people.refetch()}>{t('ui.retry')}</Button>
    {/snippet}
  </EmptyState>
{:else if !person}
  <EmptyState
    icon={Users}
    title={t('portal.feed.noPeople')}
    text={t('portal.feed.noPeopleText')}
    level={2}
  />
{:else}
  <div class="stack">
    {#if list.length > 1}
      <div class="people" role="group" aria-label={t('portal.feed.people')}>
        {#each list as p (p.uuid)}
          <Chip
            label={p.first_name}
            avatar={{
              name: [p.first_name, p.last_name].filter(Boolean).join(' '),
              src: mediaUrl(p.avatar)
            }}
            active={p.uuid === person.uuid}
            aria-pressed={p.uuid === person.uuid}
            onclick={() => (chosen.uuid = p.uuid)}
          />
        {/each}
      </div>
    {/if}
    {@render children(person)}
  </div>
{/if}

<style>
  .stack {
    display: grid;
    gap: var(--s4);
  }

  .people {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
</style>
