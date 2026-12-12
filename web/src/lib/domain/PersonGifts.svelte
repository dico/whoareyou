<!--
  The gift card on a person page. Only there when they have gifts or wishes, or for someone
  you give gifts to when an occasion is less than six weeks away (the rule is the backend's:
  profile sectionsFor()). Shows what
  is planned for them, the last thing you gave them, their gift note («Gavenotat», written on
  the gift page) and what the history noticed, with a link to them on the gift page. A gift
  opens in the gift's panel (peekGift: its product and its own fields); ⌘/Ctrl-click opens
  them on the gift page.
  Design: _design/a-oversikt/02-person.html (the «Gaver» card).
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createQuery } from '@tanstack/svelte-query';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import NotebookPen from '@lucide/svelte/icons/notebook-pen';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import type { GiftCard } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { familyQuery, historyQuery } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Card from '#lib/ui/Card.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import Secret from '#lib/ui/Secret.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import GiftStatus from './GiftStatus.svelte';
  import { insightHtml, nearText } from './gifts.ts';
  import { giftPeekLink } from './product-peek.svelte.ts';

  let { uuid }: { uuid: string } = $props();

  const history = createQuery(() => historyQuery(uuid));
  const data = $derived(history.data);
  const href = $derived(`${resolve('/gifts')}?person=${encodeURIComponent(uuid)}`);

  /** The last thing the family gave them, with the occasion it was for. */
  const last = $derived.by((): { gift: GiftCard; when: string } | null => {
    for (const group of data?.received ?? []) {
      const gift = group.gifts.find((g) => g.ours);
      if (gift) return { gift, when: group.occasion?.name ?? group.date.slice(0, 4) };
    }
    return null;
  });
  const insight = $derived(data ? insightHtml(data.insight) : null);

  // Someone in the household: what is planned for them is blurred until «Vis» (Secret).
  const family = createQuery(() => familyQuery());
  const member = $derived(family.data?.members.find((m) => m.linked_contact_uuid === uuid));
</script>

<Card>
  <header class="head">
    <h2>{t('gifts.title')}</h2>
    {#if data?.occasion}<Tag>{nearText(data.occasion)}</Tag>{/if}
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
    <a class="link" {href}>
      {data?.count ? t('gifts.card.historyCount', { count: data.count }) : t('gifts.history')}
      <ChevronRight />
    </a>
  </header>
  {#if !data}
    <div class="loading"><Skeleton lines={2} /></div>
  {:else}
    {#if data.planned.length || last}
      <ul class="rows">
        {#each data.planned.slice(0, 3) as gift (gift.uuid)}
          <li>
            <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
            <a class="row" {href} onclick={giftPeekLink(gift, { secret: `person:${uuid}` })}>
              <Secret
                key="person:{uuid}"
                hidden={Boolean(member)}
                label={t('gifts.planner.secret', { name: member?.first_name ?? '' })}
              >
                <Thumb src={mediaUrl(gift.image)} />
                <span class="main">
                  <span class="title">{gift.title}</span>
                  {#if gift.from_wishlist}
                    <span class="sub">{t('gifts.card.fromWishlist')}</span>
                  {/if}
                </span>
              </Secret>
              <GiftStatus status={gift.status} />
            </a>
          </li>
        {/each}
        {#if last}
          <li>
            <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
            <a class="row" {href} onclick={giftPeekLink(last.gift)}>
              <Thumb src={mediaUrl(last.gift.image)} />
              <span class="main">
                <span class="title">{last.gift.title}</span>
                <span class="sub">
                  {[
                    t('gifts.card.fromUs', { when: last.when }),
                    last.gift.price ? formatKroner(last.gift.price) : ''
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </a>
          </li>
        {/if}
      </ul>
    {/if}
    {#if data.note}
      <!-- The gift note («Gavenotat»): written on the gift page, never shown to them. -->
      <p class="note" title={t('gifts.planner.noteInfo')}>
        <NotebookPen />
        <span><b>{t('gifts.planner.noteShort')}</b> {data.note}</span>
      </p>
    {/if}
    {#if insight}
      <p class="insight">
        <Sparkles />
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- tHtml escapes the params -->
        <span>{@html insight}</span>
      </p>
    {/if}
  {/if}
</Card>

<style>
  .head {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: var(--control-h);
    padding: var(--s3) var(--card-pad) 0;
  }

  h2 {
    font-size: var(--t-md);
    font-weight: 600;
  }

  .link {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    margin-left: auto;
    color: var(--primary);
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .link :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }

  .rows {
    margin: 0;
    padding: var(--s2) 0 var(--s3);
    list-style: none;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s2) var(--card-pad);
  }

  .row:hover {
    background: var(--surface-hover);
  }

  .main {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .title {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .note {
    display: flex;
    gap: var(--s2);
    align-items: flex-start;
    margin: 0 var(--card-pad) var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
    line-height: 1.5;
    white-space: pre-line;
  }

  .note b {
    color: var(--text);
    font-weight: 600;
  }

  .note :global(.lucide) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
    margin-top: calc(var(--s1) / 2);
    color: var(--text-3);
  }

  .insight {
    display: flex;
    gap: var(--s2);
    align-items: flex-start;
    margin: 0 var(--card-pad) var(--card-pad);
    padding: var(--s3) var(--s4);
    border-radius: var(--radius-md);
    background: var(--primary-subtle);
    font-size: var(--t-sm);
    line-height: 1.5;
  }

  .insight :global(.lucide) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    margin-top: calc(var(--s1) / 2);
    color: var(--primary);
  }
</style>
