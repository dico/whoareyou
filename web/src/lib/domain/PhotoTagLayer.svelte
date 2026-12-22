<!--
  The tags on a photo, over it in the PhotoViewer (its `overlay`): a box with the name under
  it for each, shown under the mouse, all the time with «Tagger» on, and while tagging. A
  click on a box picks it (its tools are in PhotoTagBar). While tagging («Tagg»), a box is
  drawn by dragging, or by tapping two corners on a phone; the swipe and zoom of the viewer
  wait meanwhile. `focus` is a tag always shown (the person whose page it is).
  docs/features.md «Photo tags».
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import { photoTagsQuery, type PhotoRef } from '#lib/api/queries/photos.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import type { PhotoTagging } from './photo-tagging.svelte.ts';
  import { bigEnough, boxBetween, photoKey, pointIn, tagName, type Point } from './photo-tags.ts';

  let {
    tagging,
    photo,
    focus
  }: {
    tagging: PhotoTagging;
    photo: PhotoRef;
    /** A tag shown all the time. */
    focus?: string;
  } = $props();

  $effect(() => tagging.at(photoKey(photo)));
  // The viewer closed: tagging stops with it
  $effect(() => () => {
    tagging.stop();
    tagging.picked = null;
  });

  const query = createQuery(() => photoTagsQuery(photo));
  $effect(() => {
    if (tagging.key === photoKey(photo)) tagging.tags = query.data?.tags ?? [];
  });

  let layer = $state<HTMLDivElement>();
  let from = $state<Point | null>(null);
  let to = $state<Point | null>(null);
  const dragged = $derived(from && to ? boxBetween(from, to) : null);
  const drawn = $derived(dragged ?? tagging.draft);

  function point(event: PointerEvent): Point {
    const rect = layer?.getBoundingClientRect() ?? { left: 0, top: 0, width: 0, height: 0 };
    return pointIn(rect, event.clientX, event.clientY);
  }

  // While tagging, the pointer draws here; the viewer's own swipe and zoom never see it
  function down(event: PointerEvent) {
    if (!tagging.drawing || tagging.draft) return;
    event.stopPropagation();
    event.preventDefault();
    layer?.setPointerCapture(event.pointerId);
    from = point(event);
    to = from;
  }

  function move(event: PointerEvent) {
    if (!from) return;
    event.stopPropagation();
    to = point(event);
  }

  function up(event: PointerEvent) {
    if (!from) return;
    event.stopPropagation();
    const end = point(event);
    const box = boxBetween(from, end);
    from = to = null;
    if (bigEnough(box)) {
      tagging.draft = box;
      tagging.corner = null;
    } else if (tagging.corner) {
      // The second corner tapped
      const two = boxBetween(tagging.corner, end);
      tagging.corner = null;
      if (bigEnough(two)) tagging.draft = two;
    } else tagging.corner = end;
  }

  function cancel() {
    from = to = null;
  }

  const pct = (v: number) => `${v * 100}%`;
</script>

<!-- Drawing is for a mouse or a finger; naming the box (and «Ferdig») is in the footer, for
     everyone. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="layer"
  class:drawing={tagging.drawing}
  class:shown={tagging.shown || tagging.drawing}
  bind:this={layer}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={cancel}
>
  {#each tagging.tags as tag (tag.uuid)}
    <button
      type="button"
      class="tag"
      class:picked={tagging.picked === tag.uuid}
      class:focus={focus === tag.uuid}
      style:left={pct(tag.box.x)}
      style:top={pct(tag.box.y)}
      style:width={pct(tag.box.w)}
      style:height={pct(tag.box.h)}
      aria-pressed={tagging.picked === tag.uuid}
      onclick={() => (tagging.picked = tagging.picked === tag.uuid ? null : tag.uuid)}
    >
      <span class="name">{tagName(tag)}</span>
    </button>
  {/each}
  {#if drawn}
    <span
      class="draft"
      style:left={pct(drawn.x)}
      style:top={pct(drawn.y)}
      style:width={pct(drawn.w)}
      style:height={pct(drawn.h)}
      aria-hidden="true"
    ></span>
  {/if}
  {#if tagging.corner}
    <span
      class="corner"
      style:left={pct(tagging.corner.x)}
      style:top={pct(tagging.corner.y)}
      title={t('photos.tags.corner')}
      aria-hidden="true"
    ></span>
  {/if}
</div>

<style>
  .layer {
    position: absolute;
    inset: 0;
  }

  .drawing {
    cursor: crosshair;
  }

  /* A box with the name under it: under the mouse, or all the time when shown */
  .tag {
    position: absolute;
    padding: 0;
    border: 2px solid var(--on-photo);
    border-radius: var(--radius-sm);
    background: none;
    outline: 1px solid var(--photo-scrim);
    cursor: pointer;
    opacity: 0;
    transition: opacity var(--fast);
  }

  .tag:focus-visible,
  .tag.focus {
    opacity: 1;
  }

  .tag.picked {
    border-color: var(--primary);
    opacity: 1;
  }

  .shown .tag {
    opacity: 1;
  }

  /* While drawing, a box already there is not in the way */
  .drawing .tag {
    pointer-events: none;
  }

  .layer:hover .tag {
    opacity: 1;
  }

  .name {
    position: absolute;
    top: calc(100% + var(--s1));
    left: 50%;
    max-width: 12rem;
    padding: var(--s1) var(--s2);
    overflow: hidden;
    border-radius: var(--radius-sm);
    background: var(--photo-scrim);
    color: var(--on-photo);
    font-size: var(--t-xs);
    white-space: nowrap;
    text-overflow: ellipsis;
    transform: translateX(-50%);
  }

  .draft {
    position: absolute;
    border: 2px dashed var(--on-photo);
    border-radius: var(--radius-sm);
    outline: 1px solid var(--photo-scrim);
    pointer-events: none;
  }

  .corner {
    position: absolute;
    width: var(--s3);
    height: var(--s3);
    border: 2px solid var(--on-photo);
    border-radius: var(--radius-full);
    background: var(--primary);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
</style>
