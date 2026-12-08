<!--
  The words on a post on the TV screen, as the screen is set up: the date in the corner, and
  at the bottom the text, the newest comments, who it is about and the hearts. Over a picture
  on a slide or a card, with a dark fade behind; a card without pictures has the text in the
  middle, bigger the shorter it is.
-->
<script lang="ts">
  import type { SignageConfig, SignagePost } from '#contracts';
  import { formatShortDate } from '#lib/ui/format.ts';
  import { namesOf, textOf, textSize } from './signage.ts';

  let {
    post,
    config,
    variant
  }: {
    post: SignagePost;
    config: SignageConfig;
    /** Over a slide, over a card's picture, or a card with only text. */
    variant: 'slide' | 'card' | 'plain';
  } = $props();

  const text = $derived(textOf(post, config));
  const comments = $derived(config.show_comments ? (post.comments ?? []) : []);
  const names = $derived(namesOf(post, config));
  const hearts = $derived(config.show_reactions ? (post.reactions ?? 0) : 0);
  const size = $derived(variant === 'plain' ? textSize(text) : '');
</script>

{#if config.show_date && post.post_date}
  <div class="date {variant}">{formatShortDate(post.post_date)}</div>
{/if}
{#if text || comments.length || names || hearts}
  <div class="caption {variant}">
    {#if text}<div class="body {size}">{text}</div>{/if}
    {#if comments.length}
      <div class="comments">
        {#each comments as comment, i (i)}
          <div class="comment"><strong>{comment.author}</strong>{comment.body}</div>
        {/each}
      </div>
    {/if}
    {#if names}<div class="names">{names}</div>{/if}
    {#if hearts}<div class="hearts">❤ {hearts}</div>{/if}
  </div>
{/if}

<style>
  .date {
    position: absolute;
    top: 1.5vmin;
    right: 2vmin;
    z-index: 2;
    color: var(--screen-date);
    font-size: 1.5vmin;
    text-shadow: 0 1px 4px var(--screen-shadow);
    pointer-events: none;
  }

  .date.plain {
    color: var(--screen-date-quiet);
  }

  .caption {
    display: flex;
    flex-direction: column;
    color: var(--screen-text);
  }

  .caption.slide,
  .caption.card {
    position: absolute;
    inset: auto 0 0;
  }

  strong {
    font-weight: 600;
  }

  /* On a slide */
  .caption.slide {
    z-index: 2;
    gap: 0.8vmin;
    padding: 6vmin 4vmin 2.5vmin;
    background: linear-gradient(
      transparent 0%,
      var(--screen-scrim-mid) 40%,
      var(--screen-scrim) 100%
    );
  }

  .slide .body {
    max-height: 3em;
    overflow: hidden;
    font-size: 2.2vmin;
    line-height: 1.4;
    text-overflow: ellipsis;
    text-shadow:
      0 1px 4px var(--screen-shadow-strong),
      0 0 16px var(--screen-glow);
    opacity: 0.9;
  }

  .slide .comments {
    display: flex;
    flex-direction: column;
    gap: 0.5vmin;
    margin-top: 0.3vmin;
    font-size: 1.8vmin;
    text-shadow: 0 1px 4px var(--screen-shadow-strong);
    opacity: 0.8;
  }

  .slide .comment {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .slide strong {
    margin-right: 0.6vmin;
  }

  .slide .names {
    font-size: 1.8vmin;
    text-shadow: 0 1px 4px var(--screen-shadow);
    opacity: 0.6;
  }

  .slide .hearts {
    font-size: 2vmin;
    text-shadow: 0 1px 4px var(--screen-shadow-strong);
    opacity: 0.75;
  }

  /* On a card, over its picture or alone */
  .caption.card {
    z-index: 1;
    gap: 0.4vmin;
    padding: 4vmin 2vmin 1.5vmin;
    background: linear-gradient(
      transparent 0%,
      var(--screen-scrim-mid) 30%,
      var(--screen-scrim) 100%
    );
  }

  .caption.plain {
    gap: 0.4vmin;
    max-height: 100%;
    overflow: auto;
    text-align: center;
  }

  .card .body,
  .plain .body {
    font-size: 1.8vmin;
    line-height: 1.4;
  }

  .card .body {
    max-height: 2.8em;
    overflow: hidden;
    text-shadow: 0 1px 4px var(--screen-shadow-strong);
  }

  .plain .body {
    line-height: 1.5;
    opacity: 0.9;
  }

  .plain .body.xl {
    font-size: 3.5vmin;
  }

  .plain .body.lg {
    font-size: 2.8vmin;
  }

  .plain .body.md {
    font-size: 2.2vmin;
  }

  .card .comments,
  .plain .comments {
    font-size: 1.4vmin;
    opacity: 0.7;
  }

  .card strong,
  .plain strong {
    margin-right: 0.4vmin;
  }

  .card .names,
  .card .hearts,
  .plain .names,
  .plain .hearts {
    font-size: 1.4vmin;
    opacity: 0.6;
  }

  .card .comments,
  .card .names,
  .card .hearts {
    text-shadow: 0 1px 3px var(--screen-shadow);
  }
</style>
