<!--
  Gaver: the way in. With an occasion coming (or going on), it goes straight to that
  occasion's page (/gifts/events/<uuid>), which has the section's tabs, so Ønskelister and
  Produkter are one click away. Old links keep working: ?event=<uuid> goes to that occasion,
  and ?add=gift, ?modus= and ?person= (the person page's gift card) come along. Without any
  occasion it says so, with a way to plan the next Christmas (and the + sheet's ?add=gift still opens the gift sheet).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import Gift from '@lucide/svelte/icons/gift';
  import { planningQuery } from '#lib/api/queries/gifts.ts';
  import EventSheet from '#lib/domain/EventSheet.svelte';
  import GiftSheet from '#lib/domain/GiftSheet.svelte';
  import GiftsNav from '#lib/domain/GiftsNav.svelte';
  import { nextChristmas } from '#lib/domain/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';

  const asked = $derived(page.url.searchParams.get('event'));
  const plan = createQuery(() => ({ ...planningQuery(null), enabled: !asked }));
  const target = $derived(asked ?? plan.data?.occasion?.uuid ?? null);

  function open(uuid: string) {
    // A one-off copy to build a link from, not state.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const next = new URLSearchParams(page.url.search);
    // ?person= comes along: the occasion's page opens that person's row (GiftPlanner).
    next.delete('event');
    const query = next.toString();
    const path = resolve('/gifts/events/[uuid=uuid]', { uuid });
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- the path is resolved
    return goto(path + (query ? `?${query}` : ''), { replace: true });
  }

  $effect(() => {
    if (target) void open(target);
  });

  let giftOpen = $state(false);
  let eventOpen = $state(false);
  // The + sheet's ?add=gift when there is no occasion to go to.
  $effect(() => {
    if (page.url.searchParams.get('add') !== 'gift' || !plan.data || target) return;
    untrack(() => (giftOpen = true));
  });

  const christmas = $derived(nextChristmas());
</script>

<GiftsNav current="events" />
<PageHeader title={t('gifts.planner.occasions')} phoneTitle={t('gifts.title')} showOnPhone />

{#if target || !plan.data}
  <Skeleton lines={5} />
{:else}
  <Card>
    <EmptyState icon={Gift} title={t('gifts.planner.noOccasions')} text={t('gifts.plan.noneText')}>
      {#snippet action()}
        <Button variant="primary" onclick={() => (eventOpen = true)}>
          {t('gifts.plan.planChristmas', { name: christmas.name })}
        </Button>
      {/snippet}
    </EmptyState>
  </Card>
{/if}

<GiftSheet bind:open={giftOpen} occasions={plan.data?.occasions ?? []} />
<EventSheet bind:open={eventOpen} onsaved={(uuid: string) => void open(uuid)} />
