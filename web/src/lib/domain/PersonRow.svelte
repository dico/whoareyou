<!--
  One person in the person list: face, name, how you know them, groups, a birthday coming up
  or when they were last mentioned (added or opened, when the list is sorted by that), and «Følg».
  The whole row opens the person; the face (quick view, PersonPeek) and the star are their own
  buttons on top. Columns drop away on smaller screens.
  Design: _design/a-oversikt/06-personer.html ".prow".
-->
<script lang="ts">
  import Star from '@lucide/svelte/icons/star';
  import type { DirectoryPerson } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { peek } from './peek.svelte.ts';
  import { fullName, subline, whenText, type Sort } from './people.ts';

  let {
    person,
    href,
    groupNames,
    onfollow,
    sort = 'name'
  }: {
    person: DirectoryPerson;
    href: string;
    /** Group uuid → name, for the tags. */
    groupNames: ReadonlyMap<string, string>;
    onfollow: (person: DirectoryPerson, follow: boolean) => void;
    /** The list's sort: «Nyeste» and «Sist åpnet» say when instead. */
    sort?: Sort;
  } = $props();

  const name = $derived(fullName(person));
  const sub = $derived(subline(person));
  const when = $derived(whenText(person, new Date(), sort));
  // One tag per name: two groups can share a name (two classes «3B»), and real data has
  // people listed twice in the same group.
  const groups = $derived([
    ...new Set(
      person.groups.map((uuid) => groupNames.get(uuid)).filter((g): g is string => Boolean(g))
    )
  ]);
</script>

<li class="prow" class:dead={person.deceased_date}>
  <button
    type="button"
    class="face"
    aria-label={t('people.peek.of', { name })}
    title={t('people.peek.title')}
    onclick={() => peek(person.uuid)}
  >
    <Avatar {name} src={mediaUrl(person.avatar)} />
  </button>
  <span class="who">
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by the caller -->
    <a class="name" {href}>{name}</a>
    {#if sub}<span class="sub">{sub}</span>{/if}
  </span>
  <span class="groups">
    {#if person.family}<Tag tone="accent">{t('people.familyTag')}</Tag>{/if}
    {#each groups as group (group)}<Tag>{group}</Tag>{/each}
  </span>
  <span class="when" class:soon={when.soon}>{when.text}</span>
  {#if person.family}
    <span class="star on" role="img" aria-label={t('people.familyFollowed', { name })}>
      <Star />
    </span>
  {:else}
    <button
      type="button"
      class="star"
      class:on={person.is_favorite}
      aria-pressed={person.is_favorite}
      aria-label={t('people.follow', { name })}
      onclick={() => onfollow(person, !person.is_favorite)}
    >
      <Star />
    </button>
  {/if}
</li>

<style>
  .prow {
    position: relative;
    display: grid;
    grid-template-columns: auto minmax(0, 1.4fr) minmax(0, 1fr) 7.5rem auto;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--card-pad);
    transition: background var(--fast);
  }

  .prow:hover {
    background: var(--surface-hover);
  }

  .prow:has(.name:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }

  /* The face opens the quick view; it sits above the row's link, like the star. */
  .face {
    position: relative;
    display: grid;
    border-radius: var(--radius-full);
  }

  .face:hover {
    outline: 3px solid var(--surface-2);
  }

  .face:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .who {
    display: grid;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
    outline: none;
  }

  /* The name's link covers the whole row; the star sits above it. */
  .name::after {
    content: '';
    position: absolute;
    inset: 0;
  }

  .sub {
    overflow: hidden;
    color: var(--text-2);
    font-size: var(--t-sm);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .groups {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1);
    min-width: 0;
  }

  .when {
    color: var(--text-3);
    font-size: var(--t-sm);
    text-align: right;
    white-space: nowrap;
  }

  .when.soon {
    color: var(--accent);
    font-weight: 600;
  }

  .star {
    position: relative;
    display: grid;
    place-items: center;
    width: var(--control-h);
    height: var(--control-h);
    border-radius: var(--radius-md);
    color: var(--text-3);
  }

  button.star:hover {
    background: var(--surface-2);
    color: var(--text-2);
  }

  .star.on {
    color: var(--primary);
  }

  .star.on :global(svg) {
    fill: currentColor;
  }

  .dead .name {
    color: var(--text-2);
  }

  .dead .face {
    opacity: 0.65;
    filter: grayscale(1);
  }

  @media (width <= 1099px) {
    .prow {
      grid-template-columns: auto minmax(0, 1fr) 6rem auto;
    }

    .groups {
      display: none;
    }
  }

  @media (width <= 767px) {
    .prow {
      grid-template-columns: auto minmax(0, 1fr) auto;
      padding: var(--s2) var(--s4);
    }

    .when {
      display: none;
    }
  }

  @media (pointer: coarse) {
    .star {
      width: var(--tap);
      height: var(--tap);
    }
  }
</style>
