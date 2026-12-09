<!--
  Varsler: the newest notifications, «Nære | Alle» like the timeline (what is about others is
  one tap away at the end), unread with a dot, grouped by day. Opening one marks it read and
  goes where it points; new ones arrive by themselves (realtime). The bell shows the count.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import BellOff from '@lucide/svelte/icons/bell-off';
  import CheckCheck from '@lucide/svelte/icons/check-check';
  import Settings from '@lucide/svelte/icons/settings';
  import type { NotificationItem } from '#contracts';
  import { feedQuery, markRead } from '#lib/api/queries/notifications.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import NotificationRow from '#lib/domain/NotificationRow.svelte';
  import { groupByDay, notificationTarget } from '#lib/domain/notifications.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import HiddenNote from '#lib/ui/HiddenNote.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import ScopeSwitch from '#lib/ui/ScopeSwitch.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';

  type Scope = 'close' | 'all';

  const feed = createQuery(() => feedQuery());
  const read = createMutation(() => markRead);

  const scope: Scope = $derived(page.url.searchParams.get('show') === 'all' ? 'all' : 'close');
  const hrefFor = (s: Scope) => resolve('/notifications') + (s === 'all' ? '?show=all' : '');
  const scopes = $derived([
    { value: 'close' as const, label: t('notifications.list.scope.close'), href: hrefFor('close') },
    { value: 'all' as const, label: t('notifications.list.scope.all'), href: hrefFor('all') }
  ]);

  const all = $derived(feed.data?.notifications ?? []);
  const shown = $derived(scope === 'all' ? all : all.filter((n) => !n.about_others));
  const others = $derived(all.filter((n) => n.about_others));
  const groups = $derived(groupByDay(shown));
  const unread = $derived((feed.data?.unread ?? 0) + (feed.data?.unread_others ?? 0));

  function hrefOf(n: NotificationItem): string | undefined {
    const target = notificationTarget(n.link);
    return target ? v2Path(target.path) + target.search : undefined;
  }

  function open(n: NotificationItem) {
    if (!n.is_read) read.mutate({ ids: [n.id] });
  }

  const markAll = () => read.mutate({});
  const settingsHref = v2Path('/settings/notifications');
</script>

<div class="page">
  <PageHeader title={t('notifications.list.title')}>
    {#snippet actions()}
      <Button icon={CheckCheck} disabled={unread === 0} onclick={markAll}>
        {t('notifications.markAllRead')}
      </Button>
      <IconButton
        icon={Settings}
        variant="secondary"
        label={t('notifications.list.settings')}
        href={settingsHref}
      />
    {/snippet}
  </PageHeader>

  <div class="tools">
    <div class="scope">
      <ScopeSwitch options={scopes} value={scope} label={t('notifications.list.scope.label')}>
        {scope === 'all'
          ? t('notifications.list.scope.allText')
          : t('notifications.list.scope.closeText')}
      </ScopeSwitch>
    </div>
    <!-- On a phone the header (and its actions) is in the top bar, so they come here. -->
    <div class="phone-actions">
      <IconButton
        icon={CheckCheck}
        label={t('notifications.markAllRead')}
        disabled={unread === 0}
        onclick={markAll}
      />
      <IconButton icon={Settings} label={t('notifications.list.settings')} href={settingsHref} />
    </div>
  </div>

  {#if feed.isPending}
    <Card>
      <ul class="skeleton" aria-hidden="true">
        {#each { length: 6 }, i (i)}
          <li>
            <Skeleton shape="block" size="var(--control-h)" width="var(--control-h)" /><Skeleton
              lines={2}
            />
          </li>
        {/each}
      </ul>
    </Card>
  {:else if feed.isError}
    <Card>
      <EmptyState title={errorText(feed.error)}>
        {#snippet action()}
          <Button onclick={() => feed.refetch()}>{t('ui.retry')}</Button>
        {/snippet}
      </EmptyState>
    </Card>
  {:else}
    {#if groups.length === 0}
      <Card>
        <EmptyState
          icon={BellOff}
          title={scope === 'close' && others.length
            ? t('notifications.list.emptyClose')
            : t('notifications.empty')}
          text={t('notifications.list.emptyText')}
        />
      </Card>
    {:else}
      <Card>
        {#each groups as group (group.day)}
          <section class="day">
            <h2 class="day-title">{t(`notifications.list.${group.day}`)}</h2>
            <ul class="items">
              {#each group.items as n (n.id)}
                <NotificationRow
                  notification={n}
                  href={hrefOf(n)}
                  today={group.day === 'today'}
                  onopen={open}
                />
              {/each}
            </ul>
          </section>
        {/each}
      </Card>
    {/if}
    {#if scope === 'close' && others.length}
      <HiddenNote href={hrefFor('all')}>
        {others.length === 1
          ? t('notifications.list.othersOne')
          : t('notifications.list.others', { n: others.length })}
      </HiddenNote>
    {/if}
  {/if}
</div>

<style>
  .page {
    display: grid;
    gap: var(--s3);
    max-width: 44rem;
  }

  .tools {
    display: flex;
    align-items: flex-start;
    gap: var(--s2);
  }

  .scope {
    flex: 1;
    min-width: 0;
  }

  .phone-actions {
    display: none;
    gap: var(--s1);
  }

  @media (width <= 767px) {
    .phone-actions {
      display: flex;
    }
  }

  .day + .day {
    border-top: var(--hairline) solid var(--border);
  }

  .day-title {
    padding: var(--s3) var(--card-pad) 0;
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .items {
    margin: 0;
    padding: 0 0 var(--s1);
    list-style: none;
  }

  .skeleton {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .skeleton li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--s3);
    padding: var(--s3) var(--card-pad);
  }
</style>
