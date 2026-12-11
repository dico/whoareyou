<!--
  «Idéer uten mottaker»: ideas for no one yet, found while looking at shops, kept from year to
  year until someone deletes them (domain/gifts/planning.ts, ideaBank). The field is
  ProductPicker's quick field, like a recipient's «Ny idé eller lenke»: a product from before,
  a shop's link (its page is read: name, picture, price) or just words. A new idea has no
  occasion and no recipient. «Gi til …» puts a copy on a recipient's row, as one of their
  ideas, from the household (`family`), with the gift's usual visibility; the idea stays for
  the next. Each line says who has it already.
  «Skjul idéen» (in ⋯, and the lock by the field for a new one): only you see it (private),
  and on your screen it is blurred with «Vis» (Secret), for a small gift to someone in the
  household while the family plans beside you. The eye by ⋯ (secret.svelte.ts) blurs every
  idea at «Gjør uskarpt», and at «Skjul gavene» the list is gone.
  On the plan under the rows (GiftPlanner) and in SharedIdeasSheet: the same lines.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createMutation } from '@tanstack/svelte-query';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Lock from '@lucide/svelte/icons/lock';
  import LockOpen from '@lucide/svelte/icons/lock-open';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { GiftCard, GiftFamilyPerson, PlanRecipient } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { deleteGift, saveGift } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatList } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Secret from '#lib/ui/Secret.svelte';
  import { giftLevel, giftVeil } from '#lib/ui/secret.svelte.ts';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import {
    formatNumber,
    giftShop,
    giftTitle,
    giftValuesFor,
    kroner,
    recipientName
  } from './gift-plan.ts';
  import { priceOf, type PickedThing } from './gifts.ts';
  import ProductPicker from './ProductPicker.svelte';
  import { productPeekLink } from './product-peek.svelte.ts';
  import { errorText } from './error-text.ts';

  let {
    event,
    ideas,
    recipients,
    family = [],
    inSheet = false
  }: {
    /** The occasion's uuid: a given idea is a gift at it. */
    event: string;
    ideas: readonly GiftCard[];
    recipients: readonly PlanRecipient[];
    /** The household: who a given idea is from. */
    family?: readonly GiftFamilyPerson[];
    /** In a sheet: menus open as popovers. */
    inSheet?: boolean;
  } = $props();

  const save = createMutation(() => saveGift);
  const remove = createMutation(() => deleteGift);

  const hidden = (idea: GiftCard) => idea.visibility === 'private';
  const keyOf = (idea: GiftCard) => `idea:${idea.uuid}`;
  const gone = $derived(giftLevel() === 'hide');

  const same = (a: GiftCard, b: GiftCard) =>
    (a.product_uuid && a.product_uuid === b.product_uuid) || a.title === b.title;
  const holders = (idea: GiftCard) => recipients.filter((r) => r.gifts.some((g) => same(g, idea)));

  // ── A new idea (ProductPicker's quick field) ──
  let text = $state('');
  let adding = $state(false);
  /** The lock by the field: the new idea is hidden (private, and blurred here). */
  let hideNew = $state(false);
  async function add(thing: PickedThing) {
    if (adding) return;
    adding = true;
    const visibility = hideNew ? ('private' as const) : ('shared' as const);
    try {
      if ('product' in thing) {
        const p = thing.product;
        await save.mutateAsync({
          values: {
            title: p.name,
            product_uuid: p.uuid,
            price: p.default_price ? priceOf(p.default_price) : null,
            visibility
          }
        });
      } else {
        await save.mutateAsync({ values: { title: thing.title, visibility } });
      }
      text = '';
      if (hideNew) toast(t('gifts.planner.ideaAddedHidden'), { tone: 'ok' });
    } catch (err) {
      toast(t('ui.failed', { reason: errorText(err) }), { tone: 'bad' });
    } finally {
      adding = false;
    }
  }

  function giveItems(idea: GiftCard): MenuItem[] {
    const has = new Set(holders(idea).map((r) => r.key));
    return [
      { heading: t('gifts.planner.giveToTitle', { title: giftTitle(idea) }) },
      ...recipients
        .filter((r) => !has.has(r.key))
        .map((r) => ({
          label: recipientName(r),
          icon: Plus,
          onselect: () =>
            save.mutate({
              values: {
                ...giftValuesFor(r, event, family),
                // A shop's link saved as the title goes on as the name in it.
                title: idea.title && giftTitle(idea),
                product_uuid: idea.product_uuid,
                price: kroner(idea.price)
              }
            })
        }))
    ];
  }

  function moreItems(idea: GiftCard): MenuItem[] {
    return [
      hidden(idea)
        ? {
            label: t('gifts.planner.ideaUnhide'),
            icon: LockOpen,
            onselect: () => setHidden(idea, false)
          }
        : {
            label: t('gifts.planner.ideaHide'),
            hint: t('gifts.planner.ideaHideHint'),
            icon: Lock,
            onselect: () => setHidden(idea, true)
          },
      { separator: true },
      {
        label: t('common.delete'),
        icon: Trash2,
        danger: true,
        onselect: () => void removeIdea(idea)
      }
    ];
  }

  function setHidden(idea: GiftCard, on: boolean) {
    save.mutate(
      { uuid: idea.uuid, values: { visibility: on ? 'private' : 'shared' } },
      {
        onSuccess: () =>
          toast(t(on ? 'gifts.planner.ideaHiddenDone' : 'gifts.planner.ideaShownDone'), {
            tone: 'ok'
          })
      }
    );
  }

  async function removeIdea(idea: GiftCard) {
    const title = giftTitle(idea);
    const ok = await confirmDialog({
      title: t('gifts.planner.removeIdea', { title }),
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: idea.uuid },
      { onSuccess: () => toast(t('gifts.planner.ideaRemoved', { title }), { tone: 'ok' }) }
    );
  }

  function subOf(idea: GiftCard, to: readonly PlanRecipient[]): string {
    return [
      giftShop(idea),
      idea.price ? t('gifts.planner.about', { amount: formatNumber(Number(idea.price)) }) : '',
      to.length ? t('gifts.planner.givenTo', { names: formatList(to.map(recipientName)) }) : ''
    ]
      .filter(Boolean)
      .join(' · ');
  }
</script>

<div class="ideas">
  <div class="add">
    <div class="field">
      <ProductPicker
        label={t('gifts.planner.newBankIdea')}
        hideLabel
        placeholder={t('gifts.planner.newIdea')}
        newText={(title: string) => t('gifts.pick.typed', { title })}
        bind:query={text}
        disabled={adding}
        onpick={(thing: PickedThing) => void add(thing)}
      />
    </div>
    <IconButton
      icon={hideNew ? Lock : LockOpen}
      label={t('gifts.planner.ideaHideNew')}
      aria-pressed={hideNew}
      onclick={() => (hideNew = !hideNew)}
    />
  </div>

  {#if gone && ideas.length}
    <p class="none"><EyeOff />{t('gifts.planner.hiddenHere')}</p>
  {:else if ideas.length}
    <ul class="list">
      {#each ideas as idea (idea.uuid)}
        {@const to = holders(idea)}
        {@const title = giftTitle(idea)}
        {@const sub = subOf(idea, to)}
        <li>
          <Secret
            key={keyOf(idea)}
            hidden={giftVeil(keyOf(idea), hidden(idea)) === 'blur'}
            label={hidden(idea) ? t('gifts.planner.ideaHidden') : t('gifts.planner.sharedIdea')}
            block
            start
          >
            <span class="thing">
              <Thumb size="sm" src={mediaUrl(idea.image)} />
              <span class="what">
                {#if idea.product_uuid}
                  <a
                    class="title"
                    href={resolve('/gifts/products/[uuid=uuid]', { uuid: idea.product_uuid })}
                    onclick={productPeekLink(idea.product_uuid)}
                    title={idea.title}
                  >
                    {title}
                  </a>
                {:else}
                  <span class="title" title={idea.title}>{title}</span>
                {/if}
                {#if sub}<span class="sub">{sub}</span>{/if}
              </span>
            </span>
          </Secret>
          {#if hidden(idea)}
            <span class="lock" title={t('gifts.planner.ideaHidden')}>
              <Lock aria-label={t('gifts.planner.ideaHidden')} />
            </span>
          {/if}
          {#if recipients.length > to.length}
            <Menu label={t('gifts.planner.giveTo')} items={giveItems(idea)} align="end" {inSheet}>
              {#snippet trigger(props)}
                <Button size="sm" {...props}>{t('gifts.planner.giveTo')}</Button>
              {/snippet}
            </Menu>
          {/if}
          <Menu
            label={t('gifts.planner.got.more', { title })}
            items={moreItems(idea)}
            align="end"
            {inSheet}
          >
            {#snippet trigger(props)}
              <IconButton
                icon={Ellipsis}
                size="sm"
                label={t('gifts.planner.got.more', { title })}
                {...props}
              />
            {/snippet}
          </Menu>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .add {
    display: flex;
    align-items: center;
    gap: var(--s1);
  }

  .field {
    flex: 1;
    min-width: 0;
  }

  .list {
    margin: var(--s2) 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: var(--tap);
    padding: var(--s2) 0;
  }

  li + li {
    border-top: var(--hairline) solid var(--border);
  }

  li > :global(:first-child) {
    flex: 1;
    min-width: 0;
  }

  .thing {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-width: 0;
  }

  .what {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .title {
    overflow: hidden;
    color: inherit;
    font-size: var(--t-sm);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  a.title:hover {
    color: var(--primary);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .sub {
    overflow: hidden;
    color: var(--text-3);
    font-size: var(--t-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .lock {
    display: inline-grid;
    flex-shrink: 0;
    color: var(--text-3);
  }

  .lock :global(.lucide) {
    width: 14px;
    height: 14px;
  }

  .none {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin-top: var(--s3);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .none :global(.lucide) {
    flex-shrink: 0;
    width: 15px;
    height: 15px;
  }
</style>
