<!--
  «Ønsket av» in a product's or a wish's panel: a row per wish with this product, with the
  person's picture and name and the wish's notes (or «Oppfylt»). A press opens that wish in
  its panel (WishPeek), where it can be changed (the owner's note, 11 Dec). `exclude` leaves
  out the person whose wish is already open, and `title` names the part («Også ønsket av»).
  `bare` leaves the heading to a Fold around it (the product's and the gift's panel).
-->
<script lang="ts">
  import { useQueryClient } from '@tanstack/svelte-query';
  import type { GiftProductDetail } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import List from '#lib/ui/List.svelte';
  import Row from '#lib/ui/Row.svelte';
  import { peekWishedBy } from './wish-peek.svelte.ts';

  type Wished = GiftProductDetail['wishlist_items'][number];

  let {
    items,
    title,
    exclude,
    bare = false
  }: { items: readonly Wished[]; title: string; exclude?: string; bare?: boolean } = $props();

  const client = useQueryClient();
  const shown = $derived(items.filter((w) => w.contact_uuid !== exclude));
  const nameOf = (w: Wished) => [w.first_name, w.last_name].filter(Boolean).join(' ');
</script>

{#if shown.length}
  <section class="wished">
    {#if !bare}<h3>{title}</h3>{/if}
    <div class="rows">
      <List label={title}>
        {#each shown as w (w.id)}
          <Row
            title={nameOf(w)}
            sub={w.is_fulfilled ? t('gifts.plan.fulfilled') : (w.notes ?? undefined)}
            onclick={() => void peekWishedBy(client, w)}
            compact
          >
            {#snippet start()}
              <Avatar name={nameOf(w)} src={mediaUrl(w.avatar ?? null)} size="sm" />
            {/snippet}
          </Row>
        {/each}
      </List>
    </div>
  </section>
{/if}

<style>
  .wished {
    display: grid;
    gap: var(--s2);
  }

  h3 {
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .rows {
    --card-pad: var(--s3);

    margin: 0 calc(-1 * var(--s3));
  }

  /* As quiet as the history's rows above it */
  .rows :global(.row .title) {
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .rows :global(.row .sub) {
    font-size: var(--t-xs);
  }
</style>
