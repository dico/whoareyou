<!--
  «Ta med fra tidligere år»: everyone the family gave a gift to in the three years before
  the occasion, latest first, with what they got («Julen 2025: Skrujern · Julen 2024: Lego»).
  «Ta med» puts one on the list at once, «Ta med alle» the rest. Gifts with no occasion count
  too (11 Dec 2026: last Christmas alone said «Alle er på listen» to an empty list). Their
  budget from the latest list can come along. Nothing else is copied.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { EarlierRecipient, PlanRecipient } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { addRecipients, earlierQuery } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { formatList } from '#lib/ui/format.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { formatNumber, kroner, membersOf, recipientName } from './gift-plan.ts';

  let {
    open = $bindable(false),
    event,
    recipients
  }: {
    open: boolean;
    event: string;
    /** Who is on the list now. */
    recipients: readonly PlanRecipient[];
  } = $props();

  const earlier = createQuery(() => ({ ...earlierQuery(event), enabled: open }));
  const add = createMutation(() => addRecipients);

  /** The same recipient: the same people and groups. */
  const sig = (r: Pick<PlanRecipient, 'members'>) =>
    r.members
      .map((m) => m.uuid)
      .sort()
      .join(',');
  const here = $derived(new Set(recipients.filter((r) => r.members.length).map(sig)));
  const list = $derived(earlier.data?.recipients ?? []);
  const left = $derived(list.filter((r) => !here.has(sig(r))));

  let budgets = $state(true);
  /** The row being added, for its spinner. */
  let adding = $state<string | null>(null);

  /** «Julen 2025: Skrujern, Lego · Julen 2024: Bok»: per occasion (or year), latest first. */
  function gaveText(r: EarlierRecipient): string {
    const by: [string, string[]][] = [];
    for (const g of r.gave) {
      const at = g.occasion ?? g.date.slice(0, 4);
      const found = by.find(([key]) => key === at);
      if (found) found[1].push(g.title);
      else by.push([at, [g.title]]);
    }
    return by
      .slice(0, 3)
      .map(([at, titles]) => `${at}: ${formatList(titles)}`)
      .join(' · ');
  }

  const values = (r: EarlierRecipient) => ({
    ...membersOf({ label: null, members: r.members }),
    budget: budgets && r.budget ? kroner(r.budget) : null
  });

  function take(rows: readonly EarlierRecipient[], one: string | null) {
    if (!rows.length) return;
    adding = one;
    add.mutate(
      { event, recipients: rows.map(values) },
      {
        onSuccess: () => {
          toast(
            rows.length === 1
              ? t('gifts.planner.takeOverOne', {
                  name: recipientName({ label: null, members: rows[0]?.members ?? [] })
                })
              : t('gifts.planner.takeOverMany', { count: rows.length })
          );
        },
        onSettled: () => (adding = null)
      }
    );
  }
</script>

<Sheet
  bind:open
  title={t('gifts.planner.takeOverEarlier')}
  description={t('gifts.planner.takeOverLead')}
>
  {#if earlier.isPending}
    <Skeleton lines={4} />
  {:else if !list.length}
    <p class="none">{t('gifts.planner.takeOverEmpty')}</p>
  {:else}
    <ul class="list">
      {#each list as r (r.key)}
        {@const on = here.has(sig(r))}
        {@const first = r.members[0]}
        <li class:here={on}>
          <Avatar
            name={recipientName({ label: null, members: r.members })}
            src={first?.type === 'contact' ? mediaUrl(first.avatar) : undefined}
            size="sm"
          />
          <span class="who">
            <b>{recipientName({ label: null, members: r.members })}</b>
            <span class="sub">{gaveText(r)}</span>
          </span>
          {#if on}
            <Tag>{t('gifts.planner.onList')}</Tag>
          {:else}
            {#if budgets && r.budget}
              <span class="sub budget">{formatNumber(Number(r.budget))}</span>
            {/if}
            <Button
              size="sm"
              loading={add.isPending && adding === r.key}
              disabled={add.isPending}
              onclick={() => take([r], r.key)}
            >
              {t('gifts.planner.takeOne')}
            </Button>
          {/if}
        </li>
      {/each}
    </ul>
    {#if list.some((r) => r.budget)}
      <Toggle label={t('gifts.planner.takeOverBudgets')} bind:checked={budgets} />
    {/if}
  {/if}
  {#snippet footer()}
    <Button onclick={() => (open = false)}>{t('common.done')}</Button>
    <Button
      variant="primary"
      disabled={!left.length || add.isPending}
      loading={add.isPending && adding === null}
      onclick={() => take(left, null)}
    >
      {t('gifts.planner.takeAll', { count: left.length })}
    </Button>
  {/snippet}
</Sheet>

<style>
  .list {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    margin: 0 0 var(--s3);
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s1) var(--s2);
    border-radius: var(--radius-md);
  }

  li > :global(:not(.who)) {
    flex-shrink: 0;
  }

  li:hover {
    background: var(--surface-hover);
  }

  li.here {
    opacity: 0.6;
  }

  .who {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .who b {
    font-weight: 600;
  }

  .sub {
    overflow: hidden;
    color: var(--text-3);
    font-size: var(--t-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .budget {
    flex-shrink: 0;
  }

  .none {
    color: var(--text-3);
  }
</style>
