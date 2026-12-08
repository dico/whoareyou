<!--
  The pictures of a post on the TV screen: one, filling the space as the screen is set up
  (the whole picture, or cropped to fill), or a collage of up to 4. Through the token's
  media route, since the screen has no login.
-->
<script lang="ts">
  import type { SignageImage, SignageImageFit } from '#contracts';
  import { signageImageUrl } from '#lib/api/queries/signage.ts';

  let {
    images,
    token,
    fit,
    lazy = false,
    fading = false,
    onload
  }: {
    images: readonly SignageImage[];
    token: string;
    fit: SignageImageFit;
    /** Load when the browser gets to it (slides far from the one on screen). */
    lazy?: boolean;
    /** Faded out while the next picture loads. */
    fading?: boolean;
    onload?: () => void;
  } = $props();

  const loading = $derived(lazy ? 'lazy' : 'eager');
</script>

{#if images.length > 1}
  <div class="collage n{images.length}">
    {#each images as image, i (i)}
      <img src={signageImageUrl(token, image.file_path)} alt="" {loading} />
    {/each}
  </div>
{:else if images[0]}
  <img
    class="one"
    class:fading
    src={signageImageUrl(token, images[0].file_path)}
    alt=""
    {loading}
    style:object-fit={fit}
    {onload}
  />
{/if}

<style>
  .one {
    display: block;
    width: 100%;
    height: 100%;
    transition: opacity 0.3s ease;
  }

  .one.fading {
    opacity: 0;
  }

  .collage {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: minmax(0, 1fr);
    gap: 0.4vmin;
    width: 100%;
    height: 100%;
    background: var(--screen-well);
  }

  .collage.n3 > :first-child {
    grid-row: span 2;
  }

  .collage img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
