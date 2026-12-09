<!--
  One person's gifts: what the history noticed, what is planned for them, their wishlist
  (with «Velg» to make a wish this occasion's idea, and a warning when a wish looks like
  something they already got) and what they got and gave, per occasion, with who it was
  from. Answers «hva fikk han, og av hvem» at a glance. The gift page shows it in a panel
  beside the plan, or in a sheet on smaller screens.
  Design: _design/a-oversikt/03-gaver.html ".history".
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
  import type {
    GiftCard,
    GiftFamilyPerson,
    GiftOccasion,
    HistoryGroup,
    HistoryWish
  } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { historyQuery, saveGift } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { ageOn, formatKroner } from '#lib/ui/format.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { householdGivers } from './gift-plan.ts';
  import GiftStatus from './GiftStatus.svelte';
  import { fromText, groupHeading, insightHtml, namesOf } from './gifts.ts';
  import { contextText, fullName } from './people.ts';
  import { errorText } from './error-text.ts';

  let {
    uuid,
    occasion,
    head = true,
    family = [],
    onedit
  }: {
    /** The person. */
    uuid: string;
    /** «Velg» makes the wish an idea for this occasion. */
    occasion: GiftOccasion | null;
    /** The household: who a wish made an idea is from (not the person it is for). */
    family?: readonly GiftFamilyPerson[];
    /** Leave out the name when a sheet already shows it (and fit the sheet's edges). */
    head?: boolean;
    /** A gift was tapped: change it (or «Bytt produkt»). */
    onedit: (gift: GiftCard) => void;
  } = $props();

  const history = createQuery(() => historyQuery(uuid));
  const save = createMutation(() => saveGift);
  const data = $derived(history.data);

  let side = $state<'got' | 'gave'>('got');
  // Back to «Fikk» for each new person.
  $effect.pre(() => {
    void uuid;
    side = 'got';
  });

  const name = $derived(data ? fullName(data.person) : '');

  /** «Nevø · 9 år · 31 gaver siden 2017» */
  const line = $derived.by(() => {
    if (!data) return '';
    const p = data.person;
    const parts = [contextText(p.context)];
    if (p.birth_year)
      parts.push(t('people.profile.age', { age: ageOn(p.birth_year, p.birth_month, p.birth_day) }));
    if (data.count && data.since)
      parts.push(t('gifts.hist.countSince', { count: data.count, year: data.since }));
    return parts.filter(Boolean).join(' · ');
  });

  const insight = $derived(data ? insightHtml(data.insight) : null);
  const groups: HistoryGroup[] = $derived(
    side === 'got' ? (data?.received ?? []) : (data?.given ?? [])
  );

  function choose(wish: HistoryWish) {
    if (!data) return;
    save.mutate(
      {
        values: {
          title: wish.title,
          product_uuid: wish.product_uuid,
          event_uuid: occasion?.uuid ?? null,
          status: 'idea',
          // Shared like every new gift in v2; the recipient does not see it until it is given.
          visibility: 'shared',
          recipient_uuids: [data.person.uuid],
          giver_uuids: householdGivers(family, [data.person.uuid]).map((p) => p.uuid),
          wishlist_item_id: wish.id
        }
      },
      {
        onSuccess: () => toast(t('gifts.hist.chosen', { title: wish.title }), { tone: 'ok' }),
        onError: (error) => toast(t('ui.failed', { reason: errorText(error) }), { tone: 'bad' })
      }
    );
  }

  /** «fra dere» for what they got; «til Ola og Kari» for what they gave. */
  function whoText(gift: GiftCard): string {
    return side === 'got' ? fromText(gift) : namesOf(gift.recipients);
  }
</script>

<div class="history" class:flush={!head}>
  {#if !data && history.error}
    <p class="failed" role="alert">{errorText(history.error)}</p>
  {:else if !data}
    <div class="loading" aria-busy="true">
      <Skeleton shape="circle" size="40px" />
      <Skeleton lines={3} />
    </div>
  {:else}
    {#if head}
      <div class="head">
        <Avatar {name} src={mediaUrl(data.person.avatar)} />
        <div class="who">
          <h3>{name}</h3>
          {#if line}<p class="line">{line}</p>{/if}
        </div>
      </div>
    {:else if line}
      <p class="line solo">{line}</p>
    {/if}

    {#if insight}
      <p class="insight">
        <Sparkles />
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- tHtml escapes the params -->
        <span>{@html insight}</span>
      </p>
    {/if}

    {#if data.planned.length}
      <div class="label"><b>{t('gifts.hist.planned')}</b></div>
      <ul class="rows">
        {#each data.planned as gift (gift.uuid)}
          <li>
            <button type="button" class="row" onclick={() => onedit(gift)}>
              <Thumb src={mediaUrl(gift.image)} />
              <span class="main">
                <span class="title">{gift.title}</span>
                {#if gift.from_wishlist}<span class="from">
                    {t('gifts.plan.fromWishlist')}
                  </span>{/if}
              </span>
              <GiftStatus status={gift.status} />
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    {#if data.wishes.length}
      <div class="label">
        <b>{t('gifts.hist.wishlist')}</b><span>
          {t('gifts.plan.wishes', { count: data.wishes.length })}
        </span>
      </div>
      <ul class="rows">
        {#each data.wishes as wish (wish.id)}
          <li class="row">
            <Thumb src={mediaUrl(wish.image)} />
            <span class="main">
              <span class="title">{wish.title}</span>
              {#if wish.chosen}
                <span class="from">{t('gifts.hist.chosenAsIdea')}</span>
              {:else if wish.similar}
                <span class="dupe">
                  <TriangleAlert />{t('gifts.hist.similar', {
                    title: wish.similar.title,
                    when: wish.similar.occasion ?? wish.similar.date.slice(0, 4)
                  })}
                </span>
              {:else if wish.notes}
                <span class="from">{wish.notes}</span>
              {/if}
            </span>
            {#if wish.chosen}
              <GiftStatus status="idea" />
            {:else}
              <Button size="sm" onclick={() => choose(wish)} disabled={save.isPending}>
                {t('gifts.hist.choose')}
              </Button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if data.given.length}
      <div class="tools">
        <Segmented
          label={t('gifts.hist.side')}
          size="sm"
          bind:value={side}
          options={[
            { value: 'got', label: t('gifts.hist.got') },
            { value: 'gave', label: t('gifts.hist.gave') }
          ]}
        />
      </div>
    {/if}

    {#each groups as group (group.occasion?.uuid ?? group.date)}
      {@const heading = groupHeading(group)}
      <div class="label">
        <b>{heading.title}</b>{#if heading.date}<span>{heading.date}</span>{/if}
      </div>
      <ul class="rows">
        {#each group.gifts as gift (gift.uuid)}
          <li>
            <button
              type="button"
              class="row"
              class:ours={side === 'got' && gift.ours}
              onclick={() => onedit(gift)}
            >
              <Thumb src={mediaUrl(gift.image)} />
              <span class="main">
                <span class="title">{gift.title}</span>
                <span class="from">
                  {side === 'got' ? t('gifts.hist.from') : t('gifts.hist.to')}
                  <b>{whoText(gift)}</b>
                </span>
              </span>
              {#if gift.price}<span class="price">{formatKroner(gift.price)}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      {#if !data.planned.length && !data.wishes.length}
        <EmptyState compact title={t('gifts.hist.empty')} text={t('gifts.hist.emptyText')} />
      {/if}
    {/each}
  {/if}
</div>

<style>
  .history {
    display: flex;
    flex-direction: column;
    padding-bottom: var(--s3);
  }

  /* In a Sheet: rows reach its edges, and the text lines up with its title. */
  .flush {
    --card-pad: var(--s5);

    margin-inline: calc(-1 * var(--s5));
  }

  .failed {
    padding: var(--s4) var(--card-pad);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .loading {
    display: flex;
    gap: var(--s3);
    padding: var(--s4) var(--card-pad);
  }

  .head {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s4) var(--card-pad);
    border-bottom: var(--hairline) solid var(--border);
  }

  .who {
    min-width: 0;
  }

  h3 {
    font-size: var(--t-lg);
    font-weight: 650;
  }

  .line {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .line.solo {
    padding: 0 var(--card-pad);
  }

  .insight {
    display: flex;
    gap: var(--s3);
    margin: var(--s4) var(--card-pad) var(--s2);
    padding: var(--s3) var(--s4);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-size: var(--t-sm);
    line-height: 1.5;
  }

  .insight :global(.lucide) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
    margin-top: calc(var(--s1) / 2);
    color: var(--primary);
  }

  .tools {
    padding: var(--s3) var(--card-pad) 0;
  }

  .label {
    display: flex;
    align-items: baseline;
    gap: var(--s2);
    padding: var(--s4) var(--card-pad) var(--s1);
  }

  .label b {
    font-weight: 650;
  }

  .label span {
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    padding: var(--s2) var(--card-pad);
    text-align: left;
  }

  button.row:hover {
    background: var(--surface-hover);
  }

  .main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .title {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .from {
    overflow: hidden;
    color: var(--text-2);
    font-size: var(--t-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .from b {
    color: var(--text);
    font-weight: 550;
  }

  .ours .from b {
    color: var(--primary);
  }

  .dupe {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    color: var(--warn);
    font-size: var(--t-xs);
    font-weight: 550;
  }

  .dupe :global(.lucide) {
    flex-shrink: 0;
    width: 13px;
    height: 13px;
  }

  .price {
    flex-shrink: 0;
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }
</style>
