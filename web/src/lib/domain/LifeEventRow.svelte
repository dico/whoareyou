<!--
  A life event as a milestone in a person's timeline, between the posts by its date: the kind
  as an icon, «Flyttet sammen med Mia», the date and the few words about it. It opens the
  event to change it (LifeEventSheet).
-->
<script lang="ts">
  import type { ProfileLifeEvent } from '#contracts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { formatLongDate, parseDay } from '#lib/ui/format.ts';
  import IconTile from '#lib/ui/IconTile.svelte';
  import { lifeEventIcon, lifeEventTitle } from './life.ts';

  let {
    event,
    onopen
  }: {
    event: ProfileLifeEvent;
    onopen?: (event: ProfileLifeEvent) => void;
  } = $props();

  const sub = $derived(
    [formatLongDate(parseDay(event.date)), event.description].filter(Boolean).join(' · ')
  );
</script>

<button
  type="button"
  class="milestone"
  data-life-event={event.uuid}
  aria-label={t('people.life.open', { title: lifeEventTitle(event) })}
  onclick={() => onopen?.(event)}
>
  <IconTile icon={lifeEventIcon(event.type)} size="sm" tone="primary" />
  <span class="text">
    <span class="title">{lifeEventTitle(event)}</span>
    <span class="sub">{sub}</span>
  </span>
</button>

<style>
  .milestone {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    padding: var(--s3) var(--s4);
    border: var(--hairline) dashed var(--border-strong);
    border-radius: var(--radius-lg);
    background: transparent;
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background var(--fast);
  }

  .milestone:hover {
    background: var(--surface-2);
  }

  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .title {
    font-weight: 600;
  }

  .sub {
    overflow: hidden;
    color: var(--text-2);
    font-size: var(--t-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
