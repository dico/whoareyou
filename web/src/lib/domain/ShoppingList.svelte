<!--
  The shopping list (/gifts/shopping), made for the phone on a trip to town: every gift at «Skal
  kjøpes», under the shop to buy it at (the product's top shop in «Butikklenker»; shopping.ts).
  The shop's name is a heading on the page, and each line is a card of its own, like the rows of
  the gift plan (the owner's note, 12 Dec): a box, «2× Lego» and the price. Ticking it sets its
  gifts to «Kjøpt»; the line stays, struck through, until the page is left, and unticking it sets
  them back. The name opens the gift's panel (one gift) or the product's (several): who it is
  for, the other shops. A gift for someone in the household is blurred with «Vis» (only those:
  the occasion's eye does not count here), and the shop's sum is left out while one is, so it
  does not give the price away.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ShoppingCart from '@lucide/svelte/icons/shopping-cart';
  import { setGiftStatus, shoppingQuery } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Card from '#lib/ui/Card.svelte';
  import Checkbox from '#lib/ui/Checkbox.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import Secret from '#lib/ui/Secret.svelte';
  import { isShown } from '#lib/ui/secret.svelte.ts';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { peekGift, peekProduct } from './product-peek.svelte.ts';
  import { shopGroups, shoppingLines, type ShoppingLine } from './shopping.ts';

  const list = createQuery(() => shoppingQuery());
  const setStatus = createMutation(() => setGiftStatus);

  /** Ticked on this visit: kept on the list, struck through, so a slip can be undone. */
  let done = $state<ShoppingLine[]>([]);
  const doneKeys = $derived(new Set(done.map((l) => l.key)));
  const doneGifts = $derived(new Set(done.flatMap((l) => l.gifts.map((g) => g.uuid))));
  const open = $derived(
    shoppingLines((list.data?.gifts ?? []).filter((g) => !doneGifts.has(g.uuid)))
  );
  const groups = $derived(shopGroups([...open, ...done]));

  function tick(line: ShoppingLine, bought: boolean) {
    for (const g of line.gifts)
      setStatus.mutate({ uuid: g.uuid, status: bought ? 'purchased' : 'planned' });
    done = bought ? [...done, line] : done.filter((l) => l.key !== line.key);
  }

  const secretKey = (line: ShoppingLine) => `shopping:${line.hiddenFrom ?? ''}`;
  /**
   * Only gifts for the household are blurred here, whatever the occasion's eye says: in the shop
   * you need to read the list, and the eye cannot be changed from this page.
   */
  const veiled = (line: ShoppingLine) => line.hiddenFrom !== null && !isShown(secretKey(line));

  function show(line: ShoppingLine) {
    const [first] = line.gifts;
    if (!first) return;
    if (line.gifts.length > 1 && first.product_uuid) peekProduct(first.product_uuid);
    else peekGift(first, { secret: secretKey(line) });
  }

  const left = (lines: readonly ShoppingLine[]) => lines.filter((l) => !doneKeys.has(l.key));
  /** What is left at a shop, in kroner; null while a line in it is hidden. */
  function sum(lines: readonly ShoppingLine[]): number | null {
    if (lines.some(veiled)) return null;
    return lines.reduce((s, l) => s + l.gifts.reduce((n, g) => n + (Number(g.price) || 0), 0), 0);
  }
</script>

{#if !list.data}
  <Skeleton lines={6} />
{:else if !groups.length}
  <Card>
    <EmptyState
      icon={ShoppingCart}
      title={t('gifts.shopping.empty')}
      text={t('gifts.shopping.emptyText')}
    />
  </Card>
{:else}
  <div class="shops">
    {#each groups as group (group.shop ?? '')}
      {@const remaining = left(group.lines)}
      {@const total = sum(remaining)}
      <section class="shop">
        <header class="head">
          <h2>{group.shop ?? t('gifts.shopping.noShop')}</h2>
          {#if remaining.length}<span class="left">{remaining.length}</span>{/if}
          {#if total}<span class="total">{formatKroner(total)}</span>{/if}
        </header>
        <ul class="lines">
          {#each [...remaining, ...group.lines.filter( (l) => doneKeys.has(l.key) )] as line (line.key)}
            {@const bought = doneKeys.has(line.key)}
            {@const label = line.hiddenFrom
              ? t('gifts.planner.secret', { name: line.hiddenFrom })
              : line.title}
            <li class="line" class:bought>
              <Checkbox
                checked={bought}
                label={t('gifts.shopping.bought', { title: label })}
                hideLabel
                onchange={() => tick(line, !bought)}
              />
              <Secret key={secretKey(line)} hidden={line.hiddenFrom !== null} {label} fill>
                <button type="button" class="name" onclick={() => show(line)}>
                  {#if line.gifts.length > 1}<span class="count">{line.gifts.length}×</span>{/if}
                  <span class="title">{line.title}</span>
                  {#if line.price}<span class="price">{formatKroner(line.price)}</span>{/if}
                </button>
              </Secret>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
{/if}

<style>
  .shops {
    display: grid;
    gap: var(--s6);
  }

  .shop {
    display: grid;
    gap: var(--s2);
  }

  /* The shop's name on the page, its count beside it and the sum at the right. */
  .head {
    display: flex;
    align-items: baseline;
    gap: var(--s2);
    padding: 0 var(--s1);
  }

  h2 {
    font-size: var(--t-md);
    font-weight: 650;
  }

  .left {
    color: var(--text-3);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  .total {
    margin-left: auto;
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  .lines {
    display: grid;
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* A line is a card, like a row on the gift plan: the box, then the name and the price over the
     rest of the width (blurred together for the household). Tall enough for a thumb. */
  .line {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: calc(var(--control-h) + var(--s3));
    padding: var(--s1) var(--card-pad);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    transition: border-color var(--fast);
  }

  .line:hover {
    border-color: var(--border-strong);
  }

  .name {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: var(--s1);
    width: 100%;
    min-width: 0;
    color: var(--text);
    font-size: var(--t-base);
    text-align: left;
  }

  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .count {
    color: var(--text-2);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .price {
    margin-left: auto;
    padding-left: var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .bought {
    background: transparent;
  }

  .bought .name,
  .bought .price {
    color: var(--text-3);
    text-decoration: line-through;
  }
</style>
