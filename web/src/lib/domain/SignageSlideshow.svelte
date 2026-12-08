<!--
  The TV screen's slideshow: one post at a time, fading into the next at each interval
  (as v1's frontend/js/signage.js). The slide on screen and the next three load their
  pictures at once, the rest as they come near.
-->
<script lang="ts">
  import type { SignageFeed } from '#contracts';
  import { intervalMs, picturesOf, slidesOf } from './signage.ts';
  import SignageCaption from './SignageCaption.svelte';
  import SignagePictures from './SignagePictures.svelte';

  let { feed, token }: { feed: SignageFeed; token: string } = $props();

  const config = $derived(feed.config);
  const slides = $derived(slidesOf(feed.posts, config));
  let current = $state(0);

  function near(i: number): boolean {
    return (i - current + slides.length) % slides.length <= 3;
  }

  $effect(() => {
    const count = slides.length;
    if (count < 2) return;
    const timer = setInterval(() => (current = (current + 1) % count), intervalMs(config));
    return () => clearInterval(timer);
  });
</script>

<div class="slideshow">
  {#each slides as slide, i (i)}
    <div class="slide" class:active={i === current} aria-hidden={i !== current}>
      <SignagePictures
        images={picturesOf(slide, config)}
        {token}
        fit={config.image_fit}
        lazy={!near(i)}
      />
      <SignageCaption post={slide} {config} variant="slide" />
    </div>
  {/each}
</div>

<style>
  .slideshow {
    position: relative;
    width: 100%;
    height: 100%;
  }

  .slide {
    display: flex;
    position: absolute;
    inset: 0;
    align-items: center;
    justify-content: center;
    background: var(--screen-bg);
    opacity: 0;
    transition: opacity 1.2s ease;
  }

  .slide.active {
    z-index: 1;
    opacity: 1;
  }
</style>
