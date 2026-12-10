<!--
  One person's wishlist as a card: their wishes (open ones first, by priority), each with
  picture, notes and price, «Ønske» to add one, and «Del» to send it as a link (says
  «delt med lenke» when it is). A wish kept off the shared links (for dearer wishes the
  household keeps to itself, the owner's decision of 8 Dec) says «Bare hjemme» under its
  title. Wishes that came true hide behind «Vis oppfylte».
  On your own list it is «Vis det som er kjøpt», off by default so nothing is spoiled by
  accident: it also shows what others marked as bought by hand (?bought=1), which you can
  see but not undo. The page owns the sheets and the panel (onadd, onopen, onshare).
  A press on a wish opens it in a panel (WishPeek) with its product, notes, switches and
  «Slett ønske» in one place (the owner's note, 11 Dec); the open one is marked.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import Plus from '@lucide/svelte/icons/plus';
  import Share from '@lucide/svelte/icons/share-2';
  import type { WishlistItem } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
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
    current = null,
    onadd,
    onopen,
    onshare
  }: {
    person: { uuid: string; first_name: string; last_name: string | null; avatar: string | null };
    /** Their wishlist; null when they have none yet. */
    list: string | null;
    /** A link shows their list. */
    shared?: boolean;
    /** The wish open in the panel. */
    current?: number | null;
    onadd: () => void;
    /** With whether the list was read with what others bought (?bought=1). */
    onopen: (wish: WishlistItem, bought: boolean) => void;
    onshare: () => void;
  } = $props();

  const me = createQuery(() => meQuery());
  /** The caller's own list: what others bought for them stays hidden until they ask. */
  const own = $derived(Boolean(me.data && me.data.user.linked_contact_uuid === person.uuid));
  let showDone = $state(false);
  const bought = $derived(own && showDone);
  const detail = createQuery(() => ({
    ...wishlistQuery(list ?? '', bought),
    enabled: Boolean(list)
  }));
  const items = $derived(detail.data?.items ?? []);
  const open = $derived(items.filter((i) => !i.is_fulfilled));
  const done = $derived(items.filter((i) => i.is_fulfilled));
  const home = $derived(open.filter((i) => !i.on_shared_links).length);
  const name = $derived(fullName(person));
  /** «2 ønsker · 1 bare hjemme · delt med lenke» */
  const countLine = $derived(
    [
      list ? wishCount(open.length) : t('gifts.noWishes'),
      home ? t('gifts.wish.homeCount', { count: home }) : '',
      shared ? t('gifts.sharing.shared') : ''
    ]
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
        {@const atHome = !wish.on_shared_links}
        <li class="row" class:done={wish.is_fulfilled}>
          <!-- The wish in its panel: product, notes, switches and «Slett ønske». -->
          <button
            type="button"
            class="main"
            aria-current={wish.id === current || undefined}
            onclick={() => onopen(wish, bought)}
          >
            <Thumb src={mediaUrl(wish.product_image_url)} />
            <span class="text">
              <span class="title">{wish.title}</span>
              {#if wish.bought_by_other}
                <span class="sub">{t('gifts.wish.boughtByOther')}</span>
              {:else if wish.is_fulfilled}
                <span class="sub">{t('gifts.plan.fulfilled')}</span>
              {:else if wish.notes || atHome}
                <span class="sub">
                  {#if atHome}<span class="home-note">
                      {t('gifts.wish.homeOnly')}{wish.notes ? ' · ' : ''}
                    </span>{/if}{wish.notes ?? ''}
                </span>
              {/if}
            </span>
            {#if wish.default_price}
              <span class="price">{formatKroner(wish.default_price)}</span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
    {#if own || done.length}
      <button
        type="button"
        class="toggle"
        aria-pressed={showDone}
        onclick={() => (showDone = !showDone)}
      >
        {#if own}
          {showDone ? t('gifts.wish.hideBought') : t('gifts.wish.showBought')}
        {:else}
          {showDone
            ? t('gifts.hideFulfilled', { count: done.length })
            : t('gifts.showFulfilled', { count: done.length })}
        {/if}
      </button>
    {/if}
    {#if own && showDone && !done.length}
      <p class="none">{t('gifts.wish.noneBought')}</p>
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

  .main {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: var(--tap);
    padding: var(--s2) var(--card-pad);
    text-align: left;
  }

  .main:hover {
    background: var(--surface-hover);
  }

  /* The wish open in the panel */
  .main[aria-current='true'] {
    background: var(--primary-subtle);
  }

  .done .main {
    opacity: 0.6;
  }

  .text {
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

  .none {
    padding: 0 var(--card-pad) var(--s3);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  /* «Bare hjemme» under the title: kept off the shared links. */
  .home-note {
    color: var(--primary);
    font-weight: 550;
  }

  @media (width <= 767px) {
    .label {
      display: none;
    }
  }
</style>
