<!--
  One card in the TV screen's feed: the post's picture (or collage) with its words over it,
  or only the text, in the middle. With «Bytt mellom bilder» the card's pictures take turns,
  as often as the cards are swapped. A card that comes in fades in.
-->
<script lang="ts">
  import type { SignageConfig, SignagePost } from '#contracts';
  import { intervalMs, picturesOf } from './signage.ts';
  import SignageCaption from './SignageCaption.svelte';
  import SignagePictures from './SignagePictures.svelte';

  let {
    post,
    config,
    token,
    entering = false
  }: {
    post: SignagePost;
    config: SignageConfig;
    token: string;
    /** Swapped in for another card: fades in. */
    entering?: boolean;
  } = $props();

  let turn = $state(0);
  let fading = $state(false);
  const rotating = $derived(config.multi_image === 'rotate' && post.images.length > 1);
  const pictures = $derived(
    rotating ? post.images.slice(turn, turn + 1) : picturesOf(post, config)
  );

  $effect(() => {
    if (!rotating) return;
    const count = post.images.length;
    let swap: ReturnType<typeof setTimeout> | undefined;
    const timer = setInterval(() => {
      fading = true;
      // A moment to fade out before the next picture
      swap = setTimeout(() => (turn = (turn + 1) % count), 150);
    }, intervalMs(config));
    return () => {
      clearInterval(timer);
      clearTimeout(swap);
    };
  });
</script>

<div class="card" class:plain={!post.images.length} class:entering>
  {#if pictures.length}
    <div class="pictures">
      <SignagePictures
        images={pictures}
        {token}
        fit={config.image_fit}
        {fading}
        onload={() => (fading = false)}
      />
    </div>
  {/if}
  <SignageCaption {post} {config} variant={post.images.length ? 'card' : 'plain'} />
</div>

<style>
  .card {
    position: relative;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    border-radius: 1.2vmin;
    background: var(--screen-card);
  }

  .card.entering {
    animation: enter 0.4s ease;
  }

  .card.plain {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 3vmin;
  }

  .pictures {
    position: relative;
    width: 100%;
    height: 100%;
  }

  @keyframes enter {
    from {
      opacity: 0;
    }
  }
</style>
