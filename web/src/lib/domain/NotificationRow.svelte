<!--
  One notification: a picture or icon, the sentence (up to two lines) and when, with a dot while
  it is unread. Opening it marks it read (the page passes `onopen`).
-->
<script lang="ts">
  import type { NotificationItem } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Row from '#lib/ui/Row.svelte';
  import { formatAgo, formatTimeOfDay } from '#lib/ui/format.ts';
  import { describeNotification } from './notifications.ts';

  let {
    notification,
    href,
    today = false,
    onopen
  }: {
    notification: NotificationItem;
    href?: string;
    /** Show the time of day instead of how long ago (the «I dag» group). */
    today?: boolean;
    onopen?: (notification: NotificationItem) => void;
  } = $props();

  const described = $derived(describeNotification(notification));
  const when = $derived(
    today ? formatTimeOfDay(new Date(notification.created_at)) : formatAgo(notification.created_at)
  );
</script>

<Row {href} onclick={() => onopen?.(notification)}>
  {#snippet start()}
    {#if described.thumb}
      <img class="thumb" src={mediaUrl(described.thumb)} alt="" loading="lazy" />
    {:else}
      <span class="tile"><described.icon /></span>
    {/if}
  {/snippet}
  <span class="text" class:unread={!notification.is_read}>{described.text}</span>
  <span class="when">{when}</span>
  {#snippet end()}
    {#if !notification.is_read}
      <span class="dot" aria-hidden="true"></span>
      <span class="sr-only">{t('notifications.list.unread')}</span>
    {/if}
  {/snippet}
</Row>

<style>
  .tile,
  .thumb {
    width: var(--control-h);
    height: var(--control-h);
    border-radius: var(--radius-md);
  }

  .tile {
    display: grid;
    place-items: center;
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .thumb {
    object-fit: cover;
    background: var(--surface-2);
  }

  .text {
    display: -webkit-box;
    overflow: hidden;
    color: var(--text-2);
    line-clamp: 2;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow-wrap: anywhere;
  }

  .text.unread {
    color: var(--text);
    font-weight: 550;
  }

  .when {
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .dot {
    width: var(--s2);
    height: var(--s2);
    border-radius: var(--radius-full);
    background: var(--primary);
  }
</style>
