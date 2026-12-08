<!--
  A shared wishlist as the one with the link sees it, without a login (routes/(public)/w):
  whose list it is, and each open wish with its picture, a note, the price and a link to the
  shop. A link for several people gets their names at the top to jump between them. Read
  only, like v1's page: wishes that came true are left out by the API, and nothing can be
  marked as bought here, so the one who wishes never sees what is coming.
-->
<script lang="ts">
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Gift from '@lucide/svelte/icons/gift';
  import type { PublicWishlist } from '#contracts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Card from '#lib/ui/Card.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import { safeHref } from '#lib/safe-href.ts';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { fullName } from './people.ts';

  let { list }: { list: PublicWishlist } = $props();

  const one = $derived(list.people.length === 1 ? list.people[0] : undefined);
</script>

<header class="head">
  {#if one}
    <Avatar name={fullName(one)} src={one.avatar} size="xl" />
    <h1>{t('gifts.public.titleOne', { name: one.first_name })}</h1>
  {:else}
    <h1>{t('gifts.public.titleMany')}</h1>
  {/if}
  <p class="lead">{t('gifts.public.lead')}</p>
  {#if !one}
    <nav class="people" aria-label={t('gifts.public.people')}>
      {#each list.people as person, i (i)}
        <Chip
          label={person.first_name}
          avatar={{ name: fullName(person), src: person.avatar }}
          href="#person-{i}"
        />
      {/each}
    </nav>
  {/if}
</header>

{#each list.people as person, i (i)}
  <section class="person" id="person-{i}" aria-label={fullName(person)}>
    {#if !one}
      <h2>
        <Avatar name={fullName(person)} src={person.avatar} size="sm" />
        {fullName(person)}
      </h2>
    {/if}
    {#if person.items.length}
      <ul class="wishes">
        {#each person.items as wish (wish.id)}
          <li>
            <Card>
              <div class="wish">
                <Thumb size="lg" src={wish.image} />
                <div class="text">
                  <h3>{wish.title}</h3>
                  {#if wish.description}<p class="note">{wish.description}</p>{/if}
                  {#if wish.price || wish.url}
                    <div class="meta">
                      {#if wish.price}<span class="price">{formatKroner(wish.price)}</span>{/if}
                      {#if wish.url}
                        <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- a shop outside the app -->
                        <a
                          class="shop"
                          href={safeHref(wish.url)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {t('gifts.public.view')}<ExternalLink />
                        </a>
                      {/if}
                    </div>
                  {/if}
                </div>
              </div>
            </Card>
          </li>
        {/each}
      </ul>
    {:else}
      <Card>
        <EmptyState compact icon={Gift} title={t('gifts.public.empty')} />
      </Card>
    {/if}
  </section>
{/each}

<style>
  .head {
    display: grid;
    justify-items: center;
    gap: var(--s3);
    margin-bottom: var(--s6);
    text-align: center;
  }

  h1 {
    font-size: var(--t-2xl);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
    line-height: 1.15;
  }

  .lead {
    max-width: 30rem;
    color: var(--text-2);
  }

  .people {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--s2);
    margin-top: var(--s1);
  }

  .person {
    scroll-margin-top: var(--s4);
  }

  .person + .person {
    margin-top: var(--s8);
  }

  h2 {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin-bottom: var(--s3);
    font-size: var(--t-lg);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  .wishes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
    gap: var(--s3);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .wishes li {
    display: grid;
  }

  .wish {
    display: flex;
    align-items: flex-start;
    gap: var(--s4);
    height: 100%;
    padding: var(--s4);
  }

  .text {
    display: grid;
    flex: 1;
    gap: var(--s1);
    min-width: 0;
  }

  h3 {
    font-size: var(--t-md);
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .note {
    color: var(--text-2);
    font-size: var(--t-sm);
    overflow-wrap: anywhere;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s3);
    margin-top: var(--s2);
  }

  .price {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }

  .shop {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    min-height: var(--tap);
    padding: 0 var(--s3);
    border-radius: var(--radius-md);
    background: var(--primary-subtle);
    color: var(--primary);
    font-size: var(--t-sm);
    font-weight: 600;
    text-decoration: none;
  }

  .shop:hover {
    text-decoration: underline;
  }

  .shop :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }
</style>
