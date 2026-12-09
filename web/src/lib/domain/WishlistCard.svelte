<!--
  One person's wishlist as a card: their wishes (open ones first, by priority), each with
  picture, notes and price, «Ønske» to add one, and «Del» to send it as a link (says
  «delt med lenke» when it is). Each wish has a quick «Bare hjemme» switch beside it: off
  the shared links, for dearer wishes the household keeps to itself (the owner's decision,
  8 Dec), and the pill says so on the wish. Wishes that came true hide behind «Vis oppfylte».
  On your own list it is «Vis det som er kjøpt», off by default so nothing is spoiled by
  accident: it also shows what others marked as bought by hand (?bought=1), which you can
  see but not undo. The page owns the sheets (onadd, onedit, onshare).
  A wish with a product opens the product's panel (ProductPeek: «Endre» puts its name, price
  and picture right; ⌘/Ctrl-click opens the page), with a pen for the wish itself; a wish
  that is only text opens the wish (the owner's note, 9 Dec).
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import House from '@lucide/svelte/icons/house';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Plus from '@lucide/svelte/icons/plus';
  import Share from '@lucide/svelte/icons/share-2';
  import type { WishlistItem } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { saveWish, wishlistQuery } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { wishCount } from './gifts.ts';
  import { fullName } from './people.ts';
  import { productPeekLink } from './product-peek.svelte.ts';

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

  const me = createQuery(() => meQuery());
  /** The caller's own list: what others bought for them stays hidden until they ask. */
  const own = $derived(Boolean(me.data && me.data.user.linked_contact_uuid === person.uuid));
  let showDone = $state(false);
  const detail = createQuery(() => ({
    ...wishlistQuery(list ?? '', own && showDone),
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

  const save = createMutation(() => saveWish);
  function toggleLinks(wish: WishlistItem) {
    if (!list) return;
    const on = !wish.on_shared_links;
    save.mutate(
      { list, id: wish.id, values: { on_shared_links: on } },
      {
        onSuccess: () =>
          toast(
            on
              ? t('gifts.wish.nowOnLinks', { title: wish.title })
              : t('gifts.wish.nowHome', { title: wish.title })
          )
      }
    );
  }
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
          {#snippet body()}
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
          {/snippet}
          {#if wish.product_uuid}
            <!-- A product opens its panel (name, price, pictures: «Endre»), as in the plan. -->
            <a
              class="main"
              href={resolve('/gifts/products/[uuid=uuid]', { uuid: wish.product_uuid })}
              onclick={productPeekLink(wish.product_uuid)}
            >
              {@render body()}
            </a>
            <IconButton
              icon={PenLine}
              size="sm"
              variant="ghost"
              label={`${t('gifts.editWish')}: ${wish.title}`}
              onclick={() => onedit(wish)}
            />
          {:else}
            <button type="button" class="main" onclick={() => onedit(wish)}>
              {@render body()}
            </button>
          {/if}
          {#if !wish.is_fulfilled}
            <!-- On the shared links, or only for the household: one tap either way. -->
            <button
              type="button"
              class="home"
              class:on={atHome}
              aria-pressed={atHome}
              aria-label={t('gifts.wish.homeOnlyFor', { title: wish.title })}
              title={atHome ? t('gifts.wish.homeHint') : t('gifts.wish.linksHint')}
              onclick={() => toggleLinks(wish)}
            >
              <House />
              {#if atHome}<span>{t('gifts.wish.homeOnly')}</span>{/if}
            </button>
          {/if}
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

  .row {
    display: flex;
    align-items: center;
    gap: var(--s2);
    padding-right: var(--s3);
  }

  .row:hover {
    background: var(--surface-hover);
  }

  .main {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--s3);
    min-width: 0;
    min-height: var(--tap);
    padding: var(--s2) 0 var(--s2) var(--card-pad);
    text-align: left;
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

  /* «Bare hjemme»: a quiet house when the wish is on the links, a pill with the words when not. */
  .home {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    gap: var(--s1);
    min-width: var(--control-h-sm);
    height: var(--control-h-sm);
    padding: 0 var(--s2);
    border: var(--hairline) dashed var(--border-strong);
    border-radius: var(--radius-full);
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
    white-space: nowrap;
  }

  .home:hover {
    border-color: var(--primary);
    color: var(--primary);
  }

  .home.on {
    border-style: solid;
    border-color: transparent;
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .home :global(.lucide) {
    width: 14px;
    height: 14px;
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

  /* On the phone the pill is only the house, and the words go under the title instead, so
     the title keeps its width. */
  .home-note {
    display: none;
    color: var(--primary);
    font-weight: 550;
  }

  @media (width <= 767px) {
    .label,
    .home.on span {
      display: none;
    }

    .home-note {
      display: inline;
    }
  }
</style>
