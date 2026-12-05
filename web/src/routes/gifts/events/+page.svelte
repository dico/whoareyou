<!--
  Hendelser: every occasion, the coming ones first (soonest at the top), then the ones that
  have been (latest first). Each opens its plan; a new one starts as the next Christmas.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { createQuery } from '@tanstack/svelte-query';
  import CalendarHeart from '@lucide/svelte/icons/calendar-heart';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Plus from '@lucide/svelte/icons/plus';
  import type { GiftEventSummary } from '#contracts';
  import { eventsQuery } from '#lib/api/queries/gifts.ts';
  import EventSheet from '#lib/domain/EventSheet.svelte';
  import GiftsNav from '#lib/domain/GiftsNav.svelte';
  import { occasionIcon } from '#lib/domain/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatList, formatLongDate } from '#lib/ui/format.ts';
  import List from '#lib/ui/List.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';

  const events = createQuery(() => eventsQuery());
  let sheetOpen = $state(false);

  // Midnight today, as a number: not state.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const today = new Date().setHours(0, 0, 0, 0);
  const split = $derived.by(() => {
    const coming: GiftEventSummary[] = [];
    const past: GiftEventSummary[] = [];
    for (const e of events.data?.events ?? []) {
      if (e.event_date && Date.parse(e.event_date) >= today) coming.push(e);
      else past.push(e);
    }
    coming.sort((a, b) => String(a.event_date).localeCompare(String(b.event_date)));
    return { coming, past };
  });

  /** «24. desember 2026 · Jonas · 12 gaver» */
  function subOf(e: GiftEventSummary): string {
    const parts: string[] = [];
    if (e.event_date) parts.push(formatLongDate(new Date(e.event_date)));
    if (e.honorees.length) parts.push(formatList(e.honorees.map((h) => h.first_name)));
    parts.push(t('gifts.giftsCount', { count: e.gift_count }));
    return parts.join(' · ');
  }

  function opened(uuid: string) {
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() makes the path
    void goto(`${resolve('/gifts')}?event=${encodeURIComponent(uuid)}`);
  }
</script>

<PageHeader
  eyebrow={t('gifts.title')}
  title={t('gifts.events')}
  phoneTitle={t('gifts.title')}
  showOnPhone
>
  {#snippet actions()}
    <Button variant="primary" icon={Plus} onclick={() => (sheetOpen = true)}>
      {t('gifts.newEvent')}
    </Button>
  {/snippet}
</PageHeader>

<GiftsNav current="events" />

{#if !events.data}
  <Skeleton lines={6} />
{:else if !events.data.events.length}
  <Card>
    <EmptyState icon={CalendarHeart} title={t('gifts.noEvents')} text={t('gifts.plan.noneText')}>
      {#snippet action()}
        <Button variant="primary" icon={Plus} onclick={() => (sheetOpen = true)}>
          {t('gifts.newEvent')}
        </Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else}
  <div class="sections">
    {#each [{ title: t('gifts.upcomingEvents'), list: split.coming }, { title: t('gifts.latestEvents'), list: split.past }] as section (section.title)}
      {#if section.list.length}
        <Card title={section.title} count={section.list.length}>
          <List>
            {#each section.list as e (e.uuid)}
              {@const Icon = occasionIcon(e.event_type)}
              <Row
                title={e.name}
                sub={subOf(e)}
                href={`${resolve('/gifts')}?event=${encodeURIComponent(e.uuid)}`}
              >
                {#snippet start()}<span class="icon {e.event_type}"><Icon /></span>{/snippet}
                {#snippet end()}<ChevronRight />{/snippet}
              </Row>
            {/each}
          </List>
        </Card>
      {/if}
    {/each}
  </div>
{/if}

<EventSheet bind:open={sheetOpen} onsaved={opened} />

<style>
  .sections {
    display: grid;
    gap: var(--s6);
  }

  .icon {
    display: grid;
    place-items: center;
    width: var(--control-h);
    height: var(--control-h);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    color: var(--text-2);
  }

  .icon.christmas,
  .icon.birthday {
    background: var(--primary-subtle);
    color: var(--primary);
  }
</style>
