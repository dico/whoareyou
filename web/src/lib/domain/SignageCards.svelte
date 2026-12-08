<!--
  The TV screen's feed: 1–6 cards side by side or above each other, in a grid from 4 on.
  One card is swapped for a post that is not showing at each interval, one place after the
  other, so the screen never changes all at once (as v1's frontend/js/signage.js).
-->
<script lang="ts">
  import type { SignageFeed } from '#contracts';
  import { cardsOf, intervalMs, nextCard, slotCount } from './signage.ts';
  import SignageCard from './SignageCard.svelte';

  let { feed, token }: { feed: SignageFeed; token: string } = $props();

  const config = $derived(feed.config);
  const pool = $derived(cardsOf(feed.posts, config));
  const count = $derived(slotCount(feed.posts, config));

  /** What each place shows (a post in the pool); a swapped card gets a new id, so it fades in. */
  function firstCards() {
    return Array.from({ length: count }, (_, i) => ({ post: i, id: i }));
  }
  let cards = $state(firstCards());

  $effect(() => {
    const size = pool.length;
    const places = count;
    let cursor = places;
    let place = 0;
    let id = places;
    const timer = setInterval(() => {
      const pick = nextCard(
        size,
        cards.map((c) => c.post),
        cursor
      );
      if (pick >= 0) {
        cursor = (pick + 1) % size;
        cards[place] = { post: pick, id: id++ };
      }
      place = (place + 1) % places;
    }, intervalMs(config));
    return () => clearInterval(timer);
  });
</script>

<div class="cards {config.feed_layout} n{count}">
  {#each cards as card (card.id)}
    {@const post = pool[card.post]}
    {#if post}
      <SignageCard {post} {config} {token} entering={card.id >= count} />
    {/if}
  {/each}
</div>

<style>
  .cards {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: minmax(0, 1fr);
    gap: 1.2vmin;
    width: 100%;
    height: 100%;
    padding: 1.5vmin;
    background: var(--screen-well);
  }

  /* Side by side up to 3, then a grid of 2 × 2 or 3 × 2; above each other up to 3, then 2 wide */
  .horizontal.n2,
  .horizontal.n4,
  .vertical.n4,
  .vertical.n5,
  .vertical.n6 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .horizontal.n3,
  .horizontal.n5,
  .horizontal.n6 {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
</style>
