<!--
  «Ta med fra Jul 2025»: the list from the same kind of occasion before, to tick who comes
  along (all who are not on the list yet are ticked), with what they got then. The budgets
  can come along too. Nothing else is copied: the gifts stay where they were.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { GiftOccasion, PlanRecipient } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { addRecipients, planningQuery } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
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
    previous,
    recipients
  }: {
    open: boolean;
    event: string;
    previous: GiftOccasion;
    /** Who is on the list now. */
    recipients: readonly PlanRecipient[];
  } = $props();

  const before = createQuery(() => ({ ...planningQuery(previous.uuid), enabled: open }));
  const add = createMutation(() => addRecipients);

  /** The same recipient: the same people and groups, or the same name. */
  const sig = (r: PlanRecipient) =>
    r.members.length
      ? r.members
          .map((m) => m.uuid)
          .sort()
          .join(',')
      : `l:${(r.label ?? '').toLowerCase()}`;
  const here = $derived(new Set(recipients.map(sig)));
  const list = $derived(before.data?.recipients ?? []);

  let picked = $state<Record<string, boolean>>({});
  let budgets = $state(true);

  // Everyone not on the list yet is ticked, once the old list is here.
  $effect(() => {
    if (!open || !before.data) return;
    const rows = before.data.recipients;
    untrack(() => {
      picked = Object.fromEntries(rows.map((r) => [r.key, !here.has(sig(r))]));
    });
  });

  const chosen = $derived(list.filter((r) => picked[r.key] && !here.has(sig(r))));

  const got = (r: PlanRecipient) =>
    r.gifts
      .filter((g) => g.chosen)
      .map((g) => g.title)
      .join(', ');

  function save() {
    if (!chosen.length) return;
    add.mutate(
      {
        event,
        recipients: chosen.map((r) => ({
          ...membersOf(r),
          budget: budgets ? kroner(r.budget) : null
        }))
      },
      {
        onSuccess: () => {
          toast(t('gifts.planner.takeOverDone', { count: chosen.length, name: previous.name }));
          open = false;
        }
      }
    );
  }
</script>

<Sheet
  bind:open
  title={t('gifts.planner.takeOver', { name: previous.name })}
  description={t('gifts.planner.takeOverLead')}
>
  {#if !before.data}
    <Skeleton lines={4} />
  {:else if !list.length}
    <p class="none">{t('gifts.planner.takeOverNone')}</p>
  {:else}
    <ul class="list">
      {#each list as r (r.key)}
        {@const on = here.has(sig(r))}
        {@const first = r.members[0]}
        <li>
          <label class:here={on}>
            <input
              type="checkbox"
              checked={on || picked[r.key]}
              disabled={on}
              onchange={(e) => (picked[r.key] = e.currentTarget.checked)}
            />
            <Avatar
              name={recipientName(r)}
              src={first?.type === 'contact' ? mediaUrl(first.avatar) : undefined}
              size="sm"
            />
            <span class="who">
              <b>{recipientName(r)}</b>
              {#if got(r)}
                <span class="sub">{t('gifts.planner.gotLast', { titles: got(r) })}</span>
              {/if}
            </span>
            {#if on}
              <Tag>{t('gifts.planner.onList')}</Tag>
            {:else if r.budget}
              <span class="sub">{formatNumber(Number(r.budget))}</span>
            {/if}
          </label>
        </li>
      {/each}
    </ul>
    <Toggle label={t('gifts.planner.takeOverBudgets')} bind:checked={budgets} />
  {/if}
  {#snippet footer()}
    <Button onclick={() => (open = false)}>{t('common.cancel')}</Button>
    <Button variant="primary" disabled={!chosen.length} loading={add.isPending} onclick={save}>
      {t('gifts.planner.takeOverOk', { count: chosen.length })}
    </Button>
  {/snippet}
</Sheet>

<style>
  .list {
    display: grid;
    margin: 0 0 var(--s3);
    padding: 0;
    list-style: none;
  }

  label {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s1) var(--s2);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  label:hover {
    background: var(--surface-hover);
  }

  label.here {
    opacity: 0.6;
    cursor: default;
  }

  input {
    width: 18px;
    height: 18px;
    accent-color: var(--primary);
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

  .none {
    color: var(--text-3);
  }
</style>
