<!--
  The shopping list (/gifts/shopping), made for the phone on a trip to town: every gift at Â«Skal
  kjÃ¸pesÂ», under the shop to buy it at (the product's top shop in Â«ButikklenkerÂ»; shopping.ts).
  A line is only a box, Â«2Ã— LegoÂ» and the price. Ticking it sets its gifts to Â«KjÃ¸ptÂ»; the line
  stays, struck through, until the page is left, and unticking it sets them back. The name opens
  the gift's panel (one gift) or the product's (several): who it is for, the other shops.
  A gift for someone in the household is blurred with Â«VisÂ», as on the gift plan.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ShoppingCart from '@lucide/svelte/icons/shopping-cart';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { setGiftStatus, shoppingQuery } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Card from '#lib/ui/Card.svelte';
  import Checkbox from '#lib/ui/Checkbox.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import Secret from '#lib/ui/Secret.svelte';
  import { giftVeil, useGiftLevel } from '#lib/ui/secret.svelte.ts';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { peekGift, peekProduct } from './product-peek.svelte.ts';
  import { shopGroups, shoppingLines, type ShoppingLine } from './shopping.ts';

  const list = createQuery(() => shoppingQuery());
  const me = createQuery(() => meQuery());
  $effect.pre(() => {
    if (me.data) useGiftLevel(me.data.user.uuid);
  });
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

  function show(line: ShoppingLine) {
    const [first] = line.gifts;
    if (!first) return;
    if (line.gifts.length > 1 && first.product_uuid) peekProduct(first.product_uuid);
    else peekGift(first, { secret: secretKey(line) });
  }

  const left = (lines: readonly ShoppingLine[]) => lines.filter((l) => !doneKeys.has(l.key));
  const sum = (lines: readonly ShoppingLine[]) =>
    lines.reduce((s, l) => s + l.gifts.reduce((n, g) => n + (Number(g.price) || 0), 0), 0);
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
      <Card
        title={group.shop ?? t('gifts.shopping.noShop')}
        count={remaining.length || undefined}
        flush
      >
        {#snippet action()}
          {#if sum(remaining)}
            <span class="total">{formatKroner(sum(remaining))}</span>
          {/if}
        {/snippet}
        <ul class="lines">
          {#each [...remaining, ...group.lines.filter( (l) => doneKeys.has(l.key) )] as line (line.key)}
            {@const bought = doneKeys.has(line.key)}
            {@const veil = giftVeil(secretKey(line), line.hiddenFrom !== null)}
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
              {#if veil === 'hide'}
                <span class="name quiet">{t('gifts.planner.secretCell')}</span>
              {:else}
                <Secret key={secretKey(line)} hidden={veil === 'blur'} {label} fill>
                  <button type="button" class="name" onclick={() => show(line)}>
                    {#if line.gifts.length > 1}<span class="count">{line.gifts.length}Ã—</span>{/if}
                    <span class="title">{line.title}</span>
                    {#if line.price}<span class="price">{formatKroner(line.price)}</span>{/if}
                  </button>
                </Secret>
              {/if}
            </li>
          {/each}
        </ul>
      </Card>
    {/each}
  </div>
{/if}

<style>
  .shops {
    display: grid;
    gap: var(--s4);
    max-width: 40rem;
  }

  .total {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  .lines {
    margin: var(--s2) 0 0;
    padding: 0;
    list-style: none;
  }

  /* A line: the box, then the name and the price over the rest of the width (blurred together
     for the household). Tall enough for a thumb. */
  .line {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: calc(var(--control-h) + var(--s2));
    padding: var(--s1) var(--card-pad);
    border-top: var(--hairline) solid var(--border);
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

  .quiet {
    color: var(--text-3);
  }

  .price {
    margin-left: auto;
    padding-left: var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .bought .name,
  .bought .price {
    color: var(--text-3);
    text-decoration: line-through;
  }
</style>
