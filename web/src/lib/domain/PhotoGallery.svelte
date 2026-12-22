<!--
  The photos (and videos) from posts, as a grid of squares that open large in the PhotoViewer:
  the Bilder tab on a person's page and on a group's page (GET /api/posts/gallery). Videos are
  a still with a play mark, and play in the viewer. With `postHref` the viewer links to the post
  the photo is on, with its comments (v1's lightbox had them). A photo with an `id` (the app's,
  not the portal's) has its tags (PhotoTagLayer, PhotoTagBar).
-->
<script lang="ts">
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import type { GalleryImage } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Photo from '#lib/ui/Photo.svelte';
  import PhotoViewer from '#lib/ui/PhotoViewer.svelte';
  import { PhotoTagging } from './photo-tagging.svelte.ts';
  import PhotoTagBar from './PhotoTagBar.svelte';
  import PhotoTagLayer from './PhotoTagLayer.svelte';

  /** A photo from the app's gallery, or the portal's (which has only the files, and no tags). */
  type Item = Pick<GalleryImage, 'file_path' | 'thumbnail_path'> &
    Partial<Pick<GalleryImage, 'id' | 'file_type' | 'post_uuid' | 'post_body' | 'comment_count'>>;

  let {
    images,
    title,
    postHref
  }: {
    images: readonly Item[];
    title: string;
    /** Where the post a photo is on opens (its timeline with `?post=`). */
    postHref?: (postUuid: string) => string;
  } = $props();

  const isVideo = (image: Item) => Boolean(image.file_type?.startsWith('video/'));
  /** The still in the grid: a video's poster, otherwise the small picture. */
  const still = (image: Item) =>
    isVideo(image)
      ? mediaUrl(image.thumbnail_path)
      : mediaUrl(image.thumbnail_path ?? image.file_path);
  const textOf = (image: Item, max: number) =>
    image.post_body ? image.post_body.slice(0, max) : '';

  let open = $state(false);
  let at = $state(0);
  const tagging = new PhotoTagging();
  const photos = $derived(
    images.map((image) => ({
      kind: isVideo(image) ? ('video' as const) : ('image' as const),
      src: mediaUrl(image.file_path),
      thumb: still(image),
      alt: textOf(image, 120),
      caption: textOf(image, 200) || undefined
    }))
  );
</script>

<ul class="gallery">
  {#each images as image, i (image.file_path)}
    <li>
      <button
        type="button"
        aria-label={t('ui.photoOf', { n: i + 1, count: images.length })}
        onclick={() => {
          at = i;
          open = true;
        }}
      >
        <Photo
          src={still(image)}
          video={isVideo(image) ? mediaUrl(image.file_path) : null}
          play={isVideo(image)}
          alt={textOf(image, 120)}
          ratio="1 / 1"
        />
      </button>
    </li>
  {/each}
</ul>

{#snippet tags(index: number)}
  {@const image = images[index]}
  {#if image?.id && !isVideo(image)}
    <PhotoTagLayer {tagging} photo={{ media: image.id }} />
  {/if}
{/snippet}

<PhotoViewer bind:open bind:index={at} {title} {photos} overlay={tags}>
  {#snippet actions(index: number)}
    {@const image = images[index]}
    {#if image?.id && !isVideo(image)}
      <PhotoTagBar {tagging} photo={{ media: image.id }} />
    {/if}
    {#if image?.post_uuid && postHref}
      <Button icon={MessageCircle} href={postHref(image.post_uuid)} onclick={() => (open = false)}>
        {image.comment_count ? t('timeline.post.openWithComments') : t('timeline.post.open')}
      </Button>
    {/if}
  {/snippet}
</PhotoViewer>

<style>
  .gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .gallery button {
    display: block;
    width: 100%;
    padding: 0;
    overflow: hidden;
    border: 0;
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .gallery button:hover {
    opacity: 0.9;
  }

  @media (width <= 767px) {
    .gallery {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--s1);
    }
  }
</style>
