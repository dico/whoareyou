<!--
  One person's wishlist as a card: their wishes (open ones first, by priority), each with
  picture, notes and price, «Ønske» to add one, and «Del» to send it as a link (says
  «delt med lenke» when it is). Wishes that came true hide behind «Vis oppfylte». The page
  owns the sheets (onadd, onedit, onshare).
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import Plus from '@lucide/svelte/icons/plus';
  import Share from '@lucide/svelte/icons/share-2';
  import type { WishlistItem } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { wishlistQuery } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { wishCount } from './gifts.ts';
  import { fullName } from './people.ts';

  let {
    person,
    list,
    shared = false,
    onadd,
    onedit,
    onshare
  }: {
    person: { uuid: string; first_name: string; last_name: string | null; avatar: string | null };
    /** Their wishlist; null when they have none yet. */
    list: string | null;
    /** A link shows their list. */
    shared?: boolean;
    onadd: () => void;
    onedit: (wish: WishlistItem) => void;
    onshare: () => void;
  } = $props();

  const detail = createQuery(() => ({ ...wishlistQuery(list ?? ''), enabled: Boolean(list) }));
  const items = $derived(detail.data?.items ?? []);
  const open = $derived(items.filter((i) => !i.is_fulfilled));
  const done = $derived(items.filter((i) => i.is_fulfilled));
  let showDone = $state(false);
  const name = $derived(fullName(person));
  /** «2 ønsker · delt med lenke» */
  const countLine = $derived(
    [list ? wishCount(open.length) : t('gifts.noWishes'), shared ? t('gifts.sharing.shared') : '']
      .filter(Boolean)
      .join(' · ')
  );
</script>

<Card flush>
  <div class="head">
    <Avatar {name} src={mediaUrl(person.avatar)} />
    <div class="who">
      <h2>{name}</h2>
      <span class="count">{countLine}</span>
    </div>
    <IconButton
      icon={Share}
      size="sm"
      variant={shared ? 'secondary' : 'ghost'}
      label={t('gifts.sharing.shareFor', { name })}
      onclick={onshare}
    />
    <Button size="sm" icon={Plus} onclick={onadd} aria-label={t('gifts.plan.wishFor', { name })}>
      <span class="label">{t('gifts.plan.wish')}</span>
    </Button>
  </div>
  {#if list && !detail.data}
    <div class="loading"><Skeleton lines={2} /></div>
  {:else if items.length}
    <ul class="rows">
      {#each showDone ? [...open, ...done] : open as wish (wish.id)}
        <li>
          <button
            type="button"
            class="row"
            class:done={wish.is_fulfilled}
            onclick={() => onedit(wish)}
          >
            <Thumb src={mediaUrl(wish.product_image_url)} />
            <span class="main">
              <span class="title">{wish.title}</span>
              {#if wish.is_fulfilled}
                <span class="sub">{t('gifts.plan.fulfilled')}</span>
              {:else if wish.notes}
                <span class="sub">{wish.notes}</span>
              {/if}
            </span>
            {#if wish.default_price}
              <span class="price">{formatKroner(wish.default_price)}</span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
    {#if done.length}
      <button type="button" class="toggle" onclick={() => (showDone = !showDone)}>
        {showDone
          ? t('gifts.hideFulfilled', { count: done.length })
          : t('gifts.showFulfilled', { count: done.length })}
      </button>
    {/if}
  {/if}
</Card>

<style>
  .head {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s4) var(--card-pad);
  }

  .who {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  h2 {
    font-size: var(--t-md);
    font-weight: 650;
  }

  .count,
  .sub {
    overflow: hidden;
    color: var(--text-2);
    font-size: var(--t-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .loading {
    padding: 0 var(--card-pad) var(--s4);
  }

  .rows {
    margin: 0;
    padding: 0;
    border-top: var(--hairline) solid var(--border);
    list-style: none;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: var(--tap);
    padding: var(--s2) var(--card-pad);
    text-align: left;
  }

  .row:hover {
    background: var(--surface-hover);
  }

  .done {
    opacity: 0.6;
  }

  .main {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .title {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .price {
    flex-shrink: 0;
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  .toggle {
    padding: var(--s2) var(--card-pad) var(--s3);
    color: var(--primary);
    font-size: var(--t-sm);
    font-weight: 550;
  }

  @media (width <= 767px) {
    .label {
      display: none;
    }
  }
</style>
