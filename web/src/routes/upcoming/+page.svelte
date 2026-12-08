<!--
  Kommer: everything coming up as a timeline, by month and then by day. Same items and links as
  «Snart» on Hjem (lib/domain/soon.ts). «3 uker | 3 måneder | 12 måneder» and «Nære | Alle»
  (whose birthdays) live in the URL: ?period=3m|12m, ?scope=all.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import { SvelteURLSearchParams } from 'svelte/reactivity';
  import type { TimelineScope, UpcomingItem } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { upcomingRangeQuery } from '#lib/api/queries/calendar.ts';
  import { fullName } from '#lib/domain/people.ts';
  import { dayDate, soonTitle } from '#lib/domain/posts.ts';
  import { GIFT_STATUS, soonHref, soonIcon, soonKey, soonMeta } from '#lib/domain/soon.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatMonthYear, formatToday } from '#lib/ui/format.ts';
  import List from '#lib/ui/List.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';

  type Period = '3w' | '3m' | '12m';
  const DAYS: Record<Period, number> = { '3w': 21, '3m': 92, '12m': 366 };

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  const params = $derived(page.url.searchParams);
  const period = $derived<Period>(
    params.get('period') === '3m' || params.get('period') === '12m'
      ? (params.get('period') as Period)
      : '3w'
  );
  const scope = $derived<TimelineScope>(params.get('scope') === 'all' ? 'all' : 'close');

  function change(next: { period?: Period; scope?: TimelineScope }) {
    const q = new SvelteURLSearchParams(page.url.search);
    const p = next.period ?? period;
    const s = next.scope ?? scope;
    if (p === '3w') q.delete('period');
    else q.set('period', p);
    if (s === 'close') q.delete('scope');
    else q.set('scope', s);
    const text = q.toString();
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- same page, new query
    void goto(text ? `?${text}` : page.url.pathname, { replace: true, reset: false });
  }

  const upcoming = createQuery(() => upcomingRangeQuery(today, DAYS[period], scope));
  const items: UpcomingItem[] = $derived(upcoming.data?.items ?? []);

  type Day = { date: string; items: UpcomingItem[] };
  type Month = { key: string; label: string; days: Day[] };

  const months = $derived.by(() => {
    const out: Month[] = [];
    for (const item of items) {
      const key = item.date.slice(0, 7);
      let month = out.at(-1);
      if (month?.key !== key) {
        const label = formatMonthYear(dayDate(item.date));
        month = { key, label: label.charAt(0).toLocaleUpperCase() + label.slice(1), days: [] };
        out.push(month);
      }
      let day = month.days.at(-1);
      if (day?.date !== item.date) {
        day = { date: item.date, items: [] };
        month.days.push(day);
      }
      day.items.push(item);
    }
    return out;
  });
</script>

<PageHeader title={t('home.soon.page.title')} eyebrow={formatToday(now)} />

<div class="bar">
  <Segmented
    label={t('home.soon.page.period')}
    options={[
      { value: '3w', label: t('home.soon.page.weeks3') },
      { value: '3m', label: t('home.soon.page.months3') },
      { value: '12m', label: t('home.soon.page.months12') }
    ]}
    value={period}
    onchange={(value: Period) => change({ period: value })}
  />
  <Segmented
    label={t('timeline.scope.label')}
    options={[
      { value: 'close', label: t('timeline.scope.close') },
      { value: 'all', label: t('timeline.scope.all') }
    ]}
    value={scope}
    onchange={(value: TimelineScope) => change({ scope: value })}
  />
  {#if upcoming.isSuccess && items.length}
    <span class="what">{t('home.soon.page.count', { count: items.length })}</span>
  {/if}
</div>

{#if upcoming.isPending}
  <div aria-busy="true"><Skeleton shape="block" size="280px" /></div>
{:else if upcoming.isError}
  <EmptyState title={t('ui.failed', { message: upcoming.error.message })}>
    {#snippet action()}
      <Button onclick={() => upcoming.refetch()}>{t('ui.retry')}</Button>
    {/snippet}
  </EmptyState>
{:else if !items.length}
  <p class="quiet">{t('home.soon.page.empty')}</p>
{:else}
  <div class="months">
    {#each months as month (month.key)}
      <section aria-labelledby="month-{month.key}">
        <h2 id="month-{month.key}">{month.label}</h2>
        {#each month.days as day (day.date)}
          <div class="day">
            <h3>{formatToday(dayDate(day.date))}</h3>
            <List inset label={formatToday(dayDate(day.date))}>
              {#each day.items as item (soonKey(item))}
                {@const Icon = soonIcon(item)}
                <Row title={soonTitle(item)} sub={soonMeta(item, now)} href={soonHref(item)}>
                  {#snippet start()}
                    {#if item.kind === 'birthday'}
                      <Avatar name={fullName(item.person)} src={mediaUrl(item.person.avatar)} />
                    {:else}
                      <span class="icon-tile"><Icon /></span>
                    {/if}
                  {/snippet}
                  {#snippet end()}
                    {#if item.kind === 'birthday' && item.gift}
                      {@const status = GIFT_STATUS[item.gift]}
                      <Status tone={status.tone}>{t(status.key)}</Status>
                    {/if}
                  {/snippet}
                </Row>
              {/each}
            </List>
          </div>
        {/each}
      </section>
    {/each}
  </div>
{/if}

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s3);
    margin-bottom: var(--s5);
  }

  .what,
  .quiet {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .months {
    display: grid;
    gap: var(--s8);
    max-width: 44rem;
  }

  section h2 {
    margin-bottom: var(--s3);
    font-size: var(--t-lg);
    font-weight: 650;
  }

  .day {
    margin-bottom: var(--s4);
  }

  .day h3 {
    margin-bottom: var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .icon-tile {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: var(--radius-full);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .icon-tile > :global(svg) {
    width: 20px;
    height: 20px;
  }
</style>
