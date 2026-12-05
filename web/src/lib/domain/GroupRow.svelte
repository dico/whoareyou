<!--
  One group in the group list: its kind (or logo), name, where it belongs and how many are in
  it, who of yours is there («Ella går her»), and «Følg». The whole row opens the group; the
  star is its own button on top. Built like PersonRow.
-->
<script lang="ts">
  import Star from '@lucide/svelte/icons/star';
  import type { GroupSummary } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { groupIcon, groupSub, hereText } from './groups.ts';

  let {
    group,
    href,
    onfollow
  }: {
    group: GroupSummary;
    href: string;
    onfollow: (group: GroupSummary, follow: boolean) => void;
  } = $props();

  const here = $derived(hereText(group.type, group.yours));
</script>

<li class="group-row">
  <IconTile icon={groupIcon(group.type)} src={mediaUrl(group.logo)} />
  <span class="who">
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by the caller -->
    <a class="name" {href}>{group.name}</a>
    <span class="sub">{groupSub(group)}</span>
  </span>
  <span class="here">
    {#if here}<Tag tone="primary">{here}</Tag>{/if}
  </span>
  <button
    type="button"
    class="star"
    class:on={group.is_followed}
    aria-pressed={group.is_followed}
    aria-label={t('groups.followName', { name: group.name })}
    title={t('groups.followHint')}
    onclick={() => onfollow(group, !group.is_followed)}
  >
    <Star />
  </button>
</li>

<style>
  .group-row {
    position: relative;
    display: grid;
    grid-template-columns: auto minmax(0, 1.4fr) minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--card-pad);
    transition: background var(--fast);
  }

  .group-row:hover {
    background: var(--surface-hover);
  }

  .group-row:has(.name:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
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

  .here {
    min-width: 0;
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

  .star:hover {
    background: var(--surface-2);
    color: var(--text-2);
  }

  .star.on {
    color: var(--primary);
  }

  .star.on :global(svg) {
    fill: currentColor;
  }

  @media (width <= 767px) {
    .group-row {
      grid-template-columns: auto minmax(0, 1fr) auto;
      padding: var(--s2) var(--s4);
    }

    /* On a phone «Ella går her» goes under the name. */
    .here {
      grid-row: 2;
      grid-column: 2;
      margin-top: calc(-1 * var(--s1));
    }

    .here:empty {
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
