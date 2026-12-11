<!--
  Kommer: everything coming up as a timeline, by month and then by day. Same items and links as
  «Snart» on Hjem (lib/domain/soon.ts). «Nylig» turns it round: what has been in the period,
  latest first («Teo fylte 8 · for 3 dager siden»). «Kommer | Nylig», «3 uker | 3 måneder |
  12 måneder» and «Nære | Alle» (whose birthdays) live in the URL: ?when=past, ?period=3m|12m,
  ?scope=all. A birthday or yearly day has
  a ⋯ to hide it: «Aldri» notifications for that person and type, which Kommer and Snart follow.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import { SvelteSet, SvelteURLSearchParams } from 'svelte/reactivity';
  import type { TimelineScope, UpcomingItem } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { upcomingRangeQuery } from '#lib/api/queries/calendar.ts';
  import { hideYearly, unhideYearly, type YearlyType } from '#lib/api/queries/notifications.ts';
  import { possessive } from '#lib/domain/group-dates.ts';
  import { fullName } from '#lib/domain/people.ts';
  import { dayDate, soonTitle } from '#lib/domain/posts.ts';
  import { GIFT_STATUS, soonHref, soonIcon, soonKey, soonMeta } from '#lib/domain/soon.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatMonthYear, formatToday } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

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
  type When = 'next' | 'past';
  const when = $derived<When>(params.get('when') === 'past' ? 'past' : 'next');
  const past = $derived(when === 'past');

  function change(next: { when?: When; period?: Period; scope?: TimelineScope }) {
    const q = new SvelteURLSearchParams(page.url.search);
    const w = next.when ?? when;
    const p = next.period ?? period;
    const s = next.scope ?? scope;
    if (w === 'next') q.delete('when');
    else q.set('when', w);
    if (p === '3w') q.delete('period');
    else q.set('period', p);
    if (s === 'close') q.delete('scope');
    else q.set('scope', s);
    const text = q.toString();
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- same page, new query
    void goto(text ? `?${text}` : page.url.pathname, { replace: true, reset: false });
  }

  /** «Nylig» is the same period back from yesterday; today is under «Kommer». */
  const from = $derived.by(() => {
    if (!past) return today;
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS[period]);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const upcoming = createQuery(() => upcomingRangeQuery(from, DAYS[period], scope));

  // «Skjul» on a birthday or yearly day: «Aldri» for that person and type (no notification,
  // and the server leaves it out from then on). Gone at once here; «Angre» puts it back.
  const hide = createMutation(() => hideYearly);
  const unhide = createMutation(() => unhideYearly);
  const hidden = new SvelteSet<string>();
  type Yearly = Extract<UpcomingItem, { kind: YearlyType }>;
  const hiddenKey = (type: YearlyType, uuid: string) => `${type}:${uuid}`;
  const isYearly = (item: UpcomingItem): item is Yearly =>
    item.kind === 'birthday' || item.kind === 'anniversary';

  const items: UpcomingItem[] = $derived.by(() => {
    const shown = (upcoming.data?.items ?? []).filter(
      (item) => !isYearly(item) || !hidden.has(hiddenKey(item.kind, item.person.uuid))
    );
    // Latest first under «Nylig»; the order within a day stays
    if (!past) return shown;
    const days = [...new Set(shown.map((item) => item.date))].reverse();
    return days.flatMap((day) => shown.filter((item) => item.date === day));
  });

  function hideItem(item: Yearly) {
    const type = item.kind;
    const contactUuid = item.person.uuid;
    const key = hiddenKey(type, contactUuid);
    const whose = possessive(item.person.first_name);
    const done =
      type === 'birthday' ? 'home.soon.page.hiddenBirthday' : 'home.soon.page.hiddenYearly';
    hidden.add(key);
    hide.mutate(
      { contactUuid, type },
      {
        onSuccess: ({ id, before }) => {
          const run = () => {
            hidden.delete(key);
            unhide.mutate({ contactUuid, type, id, before });
          };
          toast(t(done, { whose }), { tone: 'ok', action: { label: t('ui.undo'), run } });
        },
        onError: () => hidden.delete(key)
      }
    );
  }

  /** The ⋯ menu on a birthday or yearly day. */
  function menuOf(item: Yearly): MenuItem[] {
    const whose = possessive(item.person.first_name);
    return [
      {
        label: t(
          item.kind === 'birthday' ? 'home.soon.page.hideBirthday' : 'home.soon.page.hideYearly',
          { whose }
        ),
        hint: t('home.soon.page.hideHint'),
        icon: EyeOff,
        onselect: () => hideItem(item)
      }
    ];
  }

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
    label={t('home.soon.page.when')}
    options={[
      { value: 'next', label: t('home.soon.page.next') },
      { value: 'past', label: t('home.soon.page.past') }
    ]}
    value={when}
    onchange={(value: When) => change({ when: value })}
  />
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
    <span class="what">
      {t(past ? 'home.soon.page.countPast' : 'home.soon.page.count', { count: items.length })}
    </span>
  {/if}
</div>

{#if upcoming.isPending}
  <div aria-busy="true"><Skeleton shape="block" size="280px" /></div>
{:else if upcoming.isError}
  <EmptyState title={errorText(upcoming.error)}>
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
                {@const title = soonTitle(item, now)}
                <!-- Afterwards only «Gave kjøpt» says something -->
                {@const gift =
                  item.kind === 'birthday' && item.gift && (!past || item.gift === 'bought')
                    ? GIFT_STATUS[item.gift]
                    : null}
                {#snippet more()}
                  {#if isYearly(item)}
                    <Menu label={t('home.soon.page.more', { title })} items={menuOf(item)}>
                      {#snippet trigger(props)}
                        <IconButton
                          icon={Ellipsis}
                          size="sm"
                          label={t('home.soon.page.more', { title })}
                          {...props}
                        />
                      {/snippet}
                    </Menu>
                  {/if}
                {/snippet}
                <Row href={soonHref(item)} menu={isYearly(item) ? more : undefined}>
                  {#snippet start()}
                    {#if item.kind === 'birthday'}
                      <Avatar name={fullName(item.person)} src={mediaUrl(item.person.avatar)} />
                    {:else}
                      <span class="icon-tile"><Icon /></span>
                    {/if}
                  {/snippet}
                  <span class="title">{title}</span>
                  <span class="sub">{soonMeta(item, now)}</span>
                  {#if gift}
                    <span class="gift under"><Status tone={gift.tone}>{t(gift.key)}</Status></span>
                  {/if}
                  {#snippet end()}
                    {#if gift}
                      <span class="gift beside">
                        <Status tone={gift.tone}>{t(gift.key)}</Status>
                      </span>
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

  /* minmax(0, …): long names are cut with an ellipsis instead of widening the page */
  .months {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s8);
    max-width: 44rem;
    container-type: inline-size;
  }

  /* A row's text, as List's rows have it (lib/ui/Row.svelte) */
  .title,
  .sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title {
    font-weight: 550;
  }

  .sub {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .gift {
    display: flex;
  }

  .under {
    display: none;
    margin-top: var(--s1);
  }

  /* A narrow list has the gift under the text, beside the ⋯ there is room for «om 7 dager» */
  @container (width < 30rem) {
    .under {
      display: flex;
    }

    .beside {
      display: none;
    }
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
