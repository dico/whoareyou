<!--
  The card for a link: the page's picture, the site and the title, opening the page in a new
  tab. On a post (PostCard), and in the composer while writing, where it can be removed
  before sharing (v1 showed the same card in both places).
-->
<script lang="ts">
  import X from '@lucide/svelte/icons/x';
  import type { LinkPreview } from '#contracts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import { safeHref } from '#lib/safe-href.ts';
  import { siteOf } from './posts.ts';

  let {
    link,
    onremove
  }: {
    link: LinkPreview;
    /** In the composer: the post is shared without the card. */
    onremove?: () => void;
  } = $props();

  let failed = $state(false);
  $effect.pre(() => {
    void link.image_url;
    failed = false;
  });
</script>

<div class="card" class:removable={Boolean(onremove)}>
  <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- another site -->
  <a class="link" href={safeHref(link.url)} target="_blank" rel="noopener noreferrer">
    {#if safeHref(link.image_url) && !failed}
      <img src={safeHref(link.image_url)} alt="" loading="lazy" onerror={() => (failed = true)} />
    {/if}
    <span class="text">
      <small>{siteOf(link)}</small>
      <b>{link.title ?? link.url}</b>
    </span>
  </a>
  {#if onremove}
    <span class="remove">
      <IconButton icon={X} size="sm" label={t('timeline.composer.linkRemove')} onclick={onremove} />
    </span>
  {/if}
</div>

<style>
  .card {
    position: relative;
  }

  .link {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    color: inherit;
  }

  .link img {
    width: var(--s16);
    height: 100%;
    min-height: var(--s16);
    object-fit: cover;
  }

  .text {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--s1);
    min-width: 0;
    padding: var(--s3) var(--s4);
  }

  /* Room for the remove button */
  .removable .text {
    padding-right: var(--s12);
  }

  small {
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 550;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  b {
    font-weight: 600;
    line-height: var(--leading-tight);
    overflow-wrap: anywhere;
  }

  .remove {
    position: absolute;
    top: var(--s1);
    right: var(--s1);
  }
</style>
