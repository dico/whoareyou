<!--
  «Forslag» (once «Idéer»): the plan's third tab (GiftPlanner, ?modus=forslag), the products for
  no one yet, found
  while looking at shops, kept from year to year until someone deletes them
  (domain/gifts/planning.ts, ideaBank; newest first). The field on top is ProductPicker's
  quick field («Nytt forslag eller lenke»), as on a recipient's row: a product from before, a shop's link
  (its page is read: name, picture, price) or just words. A new idea has no occasion and no
  recipient. «Gi til …» puts a copy on a recipient's row on «Gitt», as one of their gifts, from the
  household (`family`), with the gift's usual visibility; the idea stays for the next.
  A table (the owner's note, 11 Dec: 13 ideas, mostly from one shop, were hard to scan): the
  idea with its picture (opens the product's panel), the shop, who has it already, the price,
  and the actions. A click on a header sorts by it (data-table.ts, as in the plan's grid:
  up, down, back to newest first); a search over the ideas. In a narrow window the shop and
  who has it go under the name; on a phone each idea is a compact row with the price on the
  right, and the order is a select.
  «Skjul forslaget» (in ⋯, and the lock by the field for a new one): only you see it (private),
  and on your screen it is blurred with «Vis» (Secret), its shop and price too, for a small
  gift to someone in the household while the family plans beside you. The eye by ⋯
  (secret.svelte.ts) blurs every idea at «Gjør uskarpt», and at «Skjul gavene» the list is
  gone. A blurred idea is not searched, and sorts last.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createMutation } from '@tanstack/svelte-query';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Lightbulb from '@lucide/svelte/icons/lightbulb';
  import Lock from '@lucide/svelte/icons/lock';
  import LockOpen from '@lucide/svelte/icons/lock-open';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { GiftCard, GiftFamilyPerson, PlanRecipient } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { deleteGift, saveGift } from '#lib/api/queries/gifts.ts';
  import { intlLocale, t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { nextSort, sortRows, type Column, type TableSort } from '#lib/ui/data-table.ts';
  import { formatKroner, formatList } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Secret from '#lib/ui/Secret.svelte';
  import { giftLevel, giftVeil } from '#lib/ui/secret.svelte.ts';
  import Select from '#lib/ui/Select.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { giftShop, giftTitle, giftValuesFor, kroner, recipientName } from './gift-plan.ts';
  import { priceOf, type PickedThing } from './gifts.ts';
  import { fold } from './people.ts';
  import ProductPicker from './ProductPicker.svelte';
  import { productPeekLink } from './product-peek.svelte.ts';
  import { errorText } from './error-text.ts';

  let {
    event,
    ideas,
    recipients,
    family = []
  }: {
    /** The occasion's uuid: a given idea is a gift at it. */
    event: string;
    ideas: readonly GiftCard[];
    recipients: readonly PlanRecipient[];
    /** The household: who a given idea is from. */
    family?: readonly GiftFamilyPerson[];
  } = $props();

  const save = createMutation(() => saveGift);
  const remove = createMutation(() => deleteGift);

  const hidden = (idea: GiftCard) => idea.visibility === 'private';
  const keyOf = (idea: GiftCard) => `idea:${idea.uuid}`;
  /** Blurred now: hidden (private), or every idea at «Gjør uskarpt», until «Vis». */
  const veiled = (idea: GiftCard) => giftVeil(keyOf(idea), hidden(idea)) === 'blur';
  const gone = $derived(giftLevel() === 'hide');

  const same = (a: GiftCard, b: GiftCard) =>
    (a.product_uuid && a.product_uuid === b.product_uuid) || a.title === b.title;
  const holders = (idea: GiftCard) => recipients.filter((r) => r.gifts.some((g) => same(g, idea)));
  const holderNames = (idea: GiftCard) => formatList(holders(idea).map(recipientName));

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

  const failed = (err: unknown) =>
    toast(t('ui.failed', { reason: errorText(err) }), { tone: 'bad' });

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
            save.mutate(
              {
                values: {
                  ...giftValuesFor(r, event, family),
                  // A shop's link saved as the title goes on as the name in it.
                  title: idea.title && giftTitle(idea),
                  product_uuid: idea.product_uuid,
                  price: kroner(idea.price)
                }
              },
              {
                onSuccess: () =>
                  toast(t('gifts.planner.giftAdded', { name: recipientName(r) }), { tone: 'ok' }),
                onError: failed
              }
            )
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
          }),
        onError: failed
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

  // ── Search and order ──
  let query = $state('');
  /** null: newest first, the order the plan gives them in. */
  let sort = $state<TableSort>(null);

  /** The table's columns as data-table.ts knows them: what sorting goes by. */
  const columns = $derived.by((): Column<GiftCard>[] => [
    {
      key: 'name',
      label: t('gifts.planner.ideaTab.colIdea'),
      text: giftTitle,
      sortValue: (i) => (veiled(i) ? null : giftTitle(i))
    },
    {
      key: 'shop',
      label: t('gifts.planner.ideaTab.colShop'),
      text: (i) => giftShop(i) ?? '',
      sortValue: (i) => (veiled(i) ? null : giftShop(i))
    },
    {
      key: 'to',
      label: t('gifts.planner.ideaTab.colTo'),
      text: holderNames,
      sortValue: (i) => (veiled(i) ? null : holderNames(i))
    },
    {
      key: 'price',
      label: t('gifts.planner.ideaTab.colPrice'),
      numeric: true,
      text: (i) => (i.price ? formatKroner(i.price) : ''),
      sortValue: (i) => (veiled(i) ? null : kroner(i.price))
    }
  ]);

  const rows = $derived.by(() => {
    const q = fold(query.trim());
    const found = q
      ? ideas.filter(
          (i) =>
            !veiled(i) &&
            [giftTitle(i), i.title, giftShop(i) ?? '', holderNames(i)].some((v) =>
              fold(v).includes(q)
            )
        )
      : ideas;
    return sort
      ? sortRows(
          found,
          columns.find((c) => c.key === sort?.key),
          sort.dir,
          intlLocale()
        )
      : [...found];
  });

  /** The order as one choice, for the select on a phone. */
  const ORDERS = ['new', 'price:asc', 'price:desc', 'name:asc'] as const;
  type Order = (typeof ORDERS)[number];
  const orderLabels = $derived({
    new: t('gifts.planner.ideaTab.sortNew'),
    'price:asc': t('gifts.planner.ideaTab.sortPriceUp'),
    'price:desc': t('gifts.planner.ideaTab.sortPriceDown'),
    'name:asc': t('gifts.planner.ideaTab.sortName')
  });
  const orderOptions = $derived(ORDERS.map((value) => ({ value, label: orderLabels[value] })));
  function getOrder(): Order {
    const now = sort ? `${sort.key}:${sort.dir}` : 'new';
    return (ORDERS as readonly string[]).includes(now) ? (now as Order) : 'new';
  }
  function setOrder(order: Order) {
    if (order === 'new') sort = null;
    else {
      const [key, dir] = order.split(':') as [string, 'asc' | 'desc'];
      sort = { key, dir };
    }
  }
</script>

<Card>
  <div class="tools" class:alone={!ideas.length || gone}>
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
    {#if ideas.length && !gone}
      <div class="find">
        <div class="search">
          <Input
            label={t('gifts.planner.ideaTab.search')}
            hideLabel
            type="search"
            icon={Search}
            placeholder={t('gifts.planner.ideaTab.search')}
            bind:value={query}
          />
        </div>
        <div class="order">
          <Select
            label={t('gifts.planner.ideaTab.sort')}
            hideLabel
            options={orderOptions}
            bind:value={getOrder, setOrder}
          />
        </div>
      </div>
    {/if}
  </div>

  {#if gone && ideas.length}
    <p class="note"><EyeOff />{t('gifts.planner.hiddenHere')}</p>
  {:else if !ideas.length}
    <p class="note"><Lightbulb />{t('gifts.planner.ideaTab.empty')}</p>
  {:else if !rows.length}
    <p class="note">{t('gifts.planner.gridNone')}</p>
  {:else}
    <table aria-label={t('gifts.planner.shared')}>
      <thead>
        <tr>
          {#each columns as c (c.key)}
            {@const dir = sort?.key === c.key ? sort.dir : null}
            <th
              scope="col"
              class="h-{c.key}"
              class:numeric={c.numeric}
              aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}
            >
              <button type="button" class="sort" onclick={() => (sort = nextSort(sort, c.key))}>
                <span>{c.label}</span>
                {#if dir === 'asc'}<ArrowUp />{:else if dir === 'desc'}<ArrowDown />{/if}
              </button>
            </th>
          {/each}
          <th scope="col" class="h-act"><span class="sr-only">{t('ui.moreActions')}</span></th>
        </tr>
      </thead>
      <tbody>
        {#each rows as idea (idea.uuid)}
          {@const to = holders(idea)}
          {@const title = giftTitle(idea)}
          {@const shop = giftShop(idea)}
          {@const blur = veiled(idea)}
          {@const sub = [
            shop,
            to.length ? t('gifts.planner.givenTo', { names: holderNames(idea) }) : ''
          ]
            .filter(Boolean)
            .join(' · ')}
          <tr>
            <td class="name">
              <div class="name-in">
                <Secret
                  key={keyOf(idea)}
                  hidden={blur}
                  label={hidden(idea)
                    ? t('gifts.planner.ideaHidden')
                    : t('gifts.planner.sharedIdea')}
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
              </div>
            </td>
            <td class="shop">{@render cell(shop ?? '', blur)}</td>
            <td class="to">{@render cell(holderNames(idea), blur)}</td>
            <td class="price numeric">
              {@render cell(idea.price ? formatKroner(idea.price) : '', blur)}
            </td>
            <td class="act">
              <div class="act-in">
                {#if recipients.length > to.length}
                  <Menu label={t('gifts.planner.giveTo')} items={giveItems(idea)} align="end">
                    {#snippet trigger(props)}
                      <Button size="sm" {...props}>{t('gifts.planner.giveTo')}</Button>
                    {/snippet}
                  </Menu>
                {/if}
                <Menu
                  label={t('gifts.planner.got.more', { title })}
                  items={moreItems(idea)}
                  align="end"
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
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</Card>

<!-- A cell of a blurred idea is blurred too, without its own «Vis» (the name's shows the row). -->
{#snippet cell(value: string, blur: boolean)}
  {#if blur && value}
    <span class="blur" aria-hidden="true" inert>{value}</span>
  {:else}
    <span class="text">{value}</span>
  {/if}
{/snippet}

<style>
  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2) var(--s4);
    padding: var(--s3) var(--card-pad);
    border-bottom: var(--hairline) solid var(--border);
  }

  .tools.alone {
    border-bottom: 0;
  }

  .add {
    display: flex;
    flex: 1 1 20rem;
    align-items: center;
    gap: var(--s1);
    min-width: 0;
    max-width: 34rem;
  }

  .field {
    flex: 1;
    min-width: 0;
  }

  .find {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin-left: auto;
  }

  .search {
    width: 14rem;
  }

  /* The headers sort; on a phone, where there are none, the select does. */
  .order {
    display: none;
  }

  .note {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin: 0;
    padding: var(--s2) var(--card-pad) var(--s5);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .note :global(.lucide) {
    flex-shrink: 0;
    width: 15px;
    height: 15px;
  }

  /* The plan's grid's look (DataTable): a quiet header with the sort, hairlines between rows. */
  table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    table-layout: fixed;
    font-size: var(--t-sm);
  }

  .h-shop {
    width: 10rem;
  }

  .h-to {
    width: 11rem;
  }

  .h-price {
    width: 6.5rem;
  }

  .h-act {
    width: 8.5rem;
  }

  th {
    padding: var(--s2) var(--s3) var(--s1);
    border-bottom: var(--hairline) solid var(--border);
    background: var(--surface-2);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-weight: 600;
    text-align: left;
  }

  td {
    padding: var(--s2) var(--s3);
    border-bottom: var(--hairline) solid var(--border);
    vertical-align: middle;
  }

  th:first-child,
  td:first-child {
    padding-left: var(--card-pad);
  }

  th:last-child,
  td:last-child {
    padding-right: var(--s3);
  }

  .sort {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    max-width: 100%;
    min-height: 22px;
    color: inherit;
    font: inherit;
  }

  .sort:hover {
    color: var(--text);
  }

  .sort span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sort :global(svg) {
    flex: none;
    width: 14px;
    height: 14px;
    color: var(--primary);
  }

  th.numeric .sort {
    flex-direction: row-reverse;
  }

  .numeric {
    text-align: right;
  }

  tbody tr:last-child td {
    border-bottom: 0;
  }

  tbody tr:hover td {
    background: var(--surface-hover);
  }

  tbody tr:last-child td:first-child {
    border-bottom-left-radius: var(--radius-lg);
  }

  tbody tr:last-child td:last-child {
    border-bottom-right-radius: var(--radius-lg);
  }

  .text,
  .blur {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .shop,
  .to {
    color: var(--text-2);
  }

  .price {
    font-variant-numeric: tabular-nums;
    font-weight: 550;
  }

  .blur {
    filter: blur(5px);
    opacity: 0.85;
    user-select: none;
  }

  .name-in {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
  }

  .name-in > :global(:first-child) {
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

  /* The shop and who has it under the name: only where their columns are not shown. */
  .sub {
    display: none;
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

  .act-in {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--s1);
  }

  /* A narrow window: the shop and who has it go under the name. */
  @media (width <= 1100px) {
    .shop,
    .to,
    .h-shop,
    .h-to {
      display: none;
    }

    .sub {
      display: block;
    }
  }

  /* A phone: a compact row per idea, the price on the right above the actions; no header. */
  @media (width <= 767px) {
    .tools {
      gap: var(--s2);
    }

    .add {
      flex-basis: 100%;
      max-width: none;
    }

    .find {
      flex: 1;
      margin-left: 0;
    }

    .search {
      flex: 1;
      width: auto;
      min-width: 0;
    }

    .order {
      display: block;
      flex: none;
      width: 9.5rem;
    }

    /* Room for a long name: two lines beside the price and the actions. */
    .title {
      display: -webkit-box;
      overflow: hidden;
      white-space: normal;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }

    table,
    tbody {
      display: block;
    }

    thead {
      display: none;
    }

    tr {
      display: grid;
      grid-template-areas:
        'name price'
        'name act';
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      column-gap: var(--s2);
      padding: var(--s2) var(--s2) var(--s2) var(--card-pad);
      border-bottom: var(--hairline) solid var(--border);
    }

    tbody tr:last-child {
      border-bottom: 0;
    }

    td,
    td:first-child,
    td:last-child {
      display: block;
      padding: 0;
      border: 0;
    }

    tbody tr:hover td {
      background: none;
    }

    .name {
      grid-area: name;
    }

    .price {
      grid-area: price;
      padding-right: var(--s2);
    }

    .act {
      grid-area: act;
    }
  }
</style>
