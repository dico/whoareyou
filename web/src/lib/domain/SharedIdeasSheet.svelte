<!--
  «Felles idéer»: ideas for the occasion that could suit anyone (a board game, a gift card).
  «Gi til …» puts a copy on a recipient's row, as one of their ideas, from the household
  (`family`); the shared one stays for the next. Shows who has it already.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { GiftCard, GiftFamilyPerson, PlanRecipient } from '#contracts';
  import { deleteGift, saveGift } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatList } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { formatNumber, giftValuesFor, kroner, recipientName } from './gift-plan.ts';

  let {
    open = $bindable(false),
    event,
    ideas,
    recipients,
    family = []
  }: {
    open: boolean;
    event: string;
    ideas: readonly GiftCard[];
    recipients: readonly PlanRecipient[];
    /** The household: who a given-on idea is from. */
    family?: readonly GiftFamilyPerson[];
  } = $props();

  const save = createMutation(() => saveGift);
  const remove = createMutation(() => deleteGift);
  let text = $state('');

  const same = (a: GiftCard, b: GiftCard) =>
    (a.product_uuid && a.product_uuid === b.product_uuid) || a.title === b.title;
  const holders = (idea: GiftCard) => recipients.filter((r) => r.gifts.some((g) => same(g, idea)));

  async function addIdea(e: SubmitEvent) {
    e.preventDefault();
    const title = text.trim();
    if (!title) return;
    await save.mutateAsync({ values: { event_uuid: event, title, visibility: 'shared' } });
    text = '';
  }

  function giveItems(idea: GiftCard): MenuItem[] {
    const has = new Set(holders(idea).map((r) => r.key));
    return [
      { heading: t('gifts.planner.giveToTitle', { title: idea.title }) },
      ...recipients
        .filter((r) => !has.has(r.key))
        .map((r) => ({
          label: recipientName(r),
          icon: Plus,
          onselect: () =>
            save.mutate({
              values: {
                ...giftValuesFor(r, event, family),
                title: idea.title,
                product_uuid: idea.product_uuid,
                price: kroner(idea.price)
              }
            })
        }))
    ];
  }

  async function removeIdea(idea: GiftCard) {
    const ok = await confirmDialog({
      title: t('gifts.deleteGift'),
      text: idea.title,
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: idea.uuid },
      { onSuccess: () => toast(t('gifts.planner.ideaRemoved', { title: idea.title })) }
    );
  }
</script>

<Sheet bind:open title={t('gifts.planner.shared')}>
  <form onsubmit={addIdea}>
    <Input
      label={t('gifts.planner.sharedNew')}
      hideLabel
      icon={Plus}
      placeholder={t('gifts.planner.sharedNew')}
      bind:value={text}
      autocomplete="off"
      enterkeyhint="done"
    />
  </form>
  {#if !ideas.length}
    <p class="none">{t('gifts.planner.sharedNone')}</p>
  {:else}
    <ul class="list">
      {#each ideas as idea (idea.uuid)}
        {@const to = holders(idea)}
        <li>
          <span class="what">
            <b>{idea.title}</b>
            <span class="sub">
              {[
                idea.shop,
                idea.price
                  ? t('gifts.planner.about', { amount: formatNumber(Number(idea.price)) })
                  : '',
                to.length
                  ? t('gifts.planner.givenTo', { names: formatList(to.map(recipientName)) })
                  : ''
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
          {#if recipients.length > to.length}
            <Menu label={t('gifts.planner.giveTo')} items={giveItems(idea)} inSheet>
              {#snippet trigger(props)}
                <Button size="sm" {...props}>{t('gifts.planner.giveTo')}</Button>
              {/snippet}
            </Menu>
          {/if}
          <IconButton
            icon={Trash2}
            size="sm"
            label={t('gifts.planner.removeIdea', { title: idea.title })}
            onclick={() => void removeIdea(idea)}
          />
        </li>
      {/each}
    </ul>
  {/if}
</Sheet>

<style>
  .none {
    margin-top: var(--s4);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .list {
    display: grid;
    gap: var(--s1);
    margin: var(--s4) 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: var(--tap);
    padding: var(--s1) 0;
    border-bottom: var(--hairline) solid var(--border);
  }

  .what {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .what b {
    font-weight: 600;
  }

  .sub {
    color: var(--text-3);
    font-size: var(--t-xs);
  }
</style>
