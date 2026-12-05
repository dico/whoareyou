<!--
  Someone on the gift plan: face, name, a hint (what they got last time, or the idea or gift
  they have now) and, at the end, the wish count and «Legg til», or the price and status.
  The whole row selects the person (their history opens); the button is its own on top.
  On a phone the price and wish count drop away and «Legg til» is just the plus.
  Design: _design/a-oversikt/03-gaver.html ".p-row".
-->
<script lang="ts">
  import History from '@lucide/svelte/icons/history';
  import Plus from '@lucide/svelte/icons/plus';
  import type { GiftOccasion, PlanPerson } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import Tag from '#lib/ui/Tag.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import GiftStatus from './GiftStatus.svelte';
  import { giftHint, lastHint, wishCount } from './gifts.ts';
  import { fullName } from './people.ts';

  let {
    entry,
    occasion,
    href,
    selected = false,
    onadd
  }: {
    entry: PlanPerson;
    occasion: GiftOccasion | null;
    /** Selects the person (resolved by the caller). */
    href: string;
    selected?: boolean;
    onadd: (entry: PlanPerson) => void;
  } = $props();

  const name = $derived(fullName(entry.person));
  const first = $derived(entry.gifts[0]);
  const price = $derived(
    entry.gifts.reduce((sum, g) => sum + (g.price && g.status !== 'idea' ? Number(g.price) : 0), 0)
  );
</script>

<li class="row" class:selected>
  <Avatar {name} src={mediaUrl(entry.person.avatar)} />
  <span class="who">
    <!-- eslint-disable svelte/no-navigation-without-resolve -- resolved by the caller -->
    <a
      class="name"
      {href}
      aria-current={selected ? 'true' : undefined}
      data-sveltekit-reset="false"
    >
      {name}
    </a>
    <!-- eslint-enable svelte/no-navigation-without-resolve -->
    {#if entry.state === 'missing'}
      {#if entry.last}
        <span class="hint"><History /><span>{lastHint(entry.last, occasion)}</span></span>
      {/if}
    {:else if first}
      <span class="hint">
        <Thumb size="xs" src={mediaUrl(first.image)} />
        <span>{giftHint(entry.gifts)}</span>
      </span>
    {/if}
  </span>
  <span class="end">
    {#if entry.state === 'missing'}
      {#if entry.wishes}<span class="wishes"><Tag>{wishCount(entry.wishes)}</Tag></span>{/if}
      <span class="add">
        <Button
          size="sm"
          icon={Plus}
          aria-label={t('gifts.plan.addFor', { name })}
          onclick={() => onadd(entry)}
        >
          <span class="label">{t('gifts.plan.add')}</span>
        </Button>
      </span>
    {:else if first}
      {#if price}<span class="price">{formatKroner(price)}</span>{/if}
      <GiftStatus status={first.status} />
    {/if}
  </span>
</li>

<style>
  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s3) var(--card-pad);
    transition: background var(--fast);
  }

  .row:hover {
    background: var(--surface-hover);
  }

  .selected,
  .selected:hover {
    background: var(--primary-subtle);
  }

  .who {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
    outline: none;
  }

  .name::after {
    position: absolute;
    inset: 0;
    content: '';
  }

  .row:has(.name:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }

  .hint {
    display: flex;
    align-items: center;
    gap: var(--s1);
    min-width: 0;
    margin-top: calc(var(--s1) / 2);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .hint > span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hint :global(.lucide-history) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
  }

  .end {
    position: relative;
    z-index: 1;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--s3);
  }

  .price {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  @media (width <= 979px) {
    .selected {
      background: transparent;
    }
  }

  @media (width <= 767px) {
    .wishes,
    .price,
    .label {
      display: none;
    }
  }
</style>
