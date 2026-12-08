<!--
  Photos for a form: pick files, take one with the camera (phones), or drop them on the box
  on a desktop. The chosen ones show as previews that can be removed. `kept` are photos that
  are saved already (a post being changed): first in the list, with the same ×, which asks
  the form to take them away (`onunkeep`). With `max={1}` it holds
  one picture, and a new one replaces it. Cropping is not here yet (see docs/v2-plan.md §4.5).
  `bare` shows only the previews, for a form with its own
  buttons (the composer's toolbar): it calls pick(), shoot() and add() (dropped files).
  Replaces v1's media-picker.js.
-->
<script lang="ts">
  import ImagePlus from '@lucide/svelte/icons/image-plus';
  import Camera from '@lucide/svelte/icons/camera';
  import X from '@lucide/svelte/icons/x';
  import FileIcon from '@lucide/svelte/icons/file';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from './Button.svelte';
  import IconButton from './IconButton.svelte';
  import Photo from './Photo.svelte';

  let {
    files = $bindable([]),
    label,
    hint,
    accept = 'image/*,video/*',
    max = 50,
    camera = true,
    bare = false,
    kept = [],
    onunkeep
  }: {
    files: File[];
    label: string;
    hint?: string;
    accept?: string;
    max?: number;
    /** Offer «Ta bilde» (opens the camera on a phone). */
    camera?: boolean;
    /** Only the previews; the caller has the buttons. */
    bare?: boolean;
    /** Saved already: shown first. `video` is the file of a video (its poster is `src`). */
    kept?: readonly {
      key: string | number;
      src: string | null;
      video?: string | null;
      name: string;
    }[];
    /** × on a kept photo. */
    onunkeep?: (key: string | number) => void;
  } = $props();

  let picker = $state<HTMLInputElement>();
  let shooter = $state<HTMLInputElement>();
  let dragging = $state(false);

  // Previews, released when the list changes or the form goes away
  const previews = $derived(
    files.map((file) => ({
      file,
      url: file.type.startsWith('image/') ? URL.createObjectURL(file) : null
    }))
  );
  $effect(() => {
    const shown = previews;
    return () => {
      for (const p of shown) if (p.url) URL.revokeObjectURL(p.url);
    };
  });

  const single = $derived(max === 1);

  /** Adds files (picked or dropped), up to `max`. One picture: the new one takes its place. */
  export function add(list: FileList | readonly File[] | null | undefined) {
    if (!list?.length) return;
    files = single ? Array.from(list).slice(0, 1) : [...files, ...Array.from(list)].slice(0, max);
  }

  /** Opens the file picker. */
  export function pick() {
    picker?.click();
  }

  /** Opens the camera (a phone) or the file picker. */
  export function shoot() {
    shooter?.click();
  }

  function chosen(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    add(input.files);
    input.value = '';
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    add(event.dataTransfer?.files);
  }

  function remove(index: number) {
    files = files.filter((_, i) => i !== index);
  }
</script>

{#snippet chosenList()}
  <ul
    class="previews"
    aria-label={t('ui.photoInput.chosen', { count: kept.length + previews.length })}
  >
    {#each kept as photo (photo.key)}
      <li>
        <Photo src={photo.src} video={photo.video} play={Boolean(photo.video)} alt={photo.name} />
        {#if onunkeep}
          <span class="remove">
            <IconButton
              icon={X}
              size="sm"
              variant="secondary"
              label={t('ui.photoInput.remove', { name: photo.name })}
              onclick={() => onunkeep(photo.key)}
            />
          </span>
        {/if}
      </li>
    {/each}
    {#each previews as preview, i (preview)}
      <li>
        {#if preview.url}
          <Photo src={preview.url} alt={preview.file.name} />
        {:else}
          <span class="file"><FileIcon /><span>{preview.file.name}</span></span>
        {/if}
        <span class="remove">
          <IconButton
            icon={X}
            size="sm"
            variant="secondary"
            label={t('ui.photoInput.remove', { name: preview.file.name })}
            onclick={() => remove(i)}
          />
        </span>
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet inputs()}
  <input bind:this={picker} type="file" {accept} multiple={!single} hidden onchange={chosen} />
  <input
    bind:this={shooter}
    type="file"
    accept="image/*"
    capture="environment"
    hidden
    onchange={chosen}
  />
{/snippet}

{#if bare}
  {#if previews.length || kept.length}{@render chosenList()}{/if}
  {@render inputs()}
{:else}
  <fieldset class="photo-input">
    <legend>{label}</legend>
    <div
      class="drop"
      class:dragging
      role="group"
      aria-label={label}
      ondragover={(event) => {
        event.preventDefault();
        dragging = true;
      }}
      ondragleave={() => (dragging = false)}
      ondrop={drop}
    >
      <div class="buttons">
        <Button size="sm" icon={ImagePlus} onclick={() => picker?.click()}>
          {single ? t('ui.photoInput.chooseOne') : t('ui.photoInput.choose')}
        </Button>
        {#if camera}
          <Button size="sm" variant="ghost" icon={Camera} onclick={() => shooter?.click()}>
            {t('ui.photoInput.camera')}
          </Button>
        {/if}
        <span class="or">{single ? t('ui.photoInput.dropOne') : t('ui.photoInput.drop')}</span>
      </div>
      {#if previews.length || kept.length}{@render chosenList()}{/if}
    </div>
    {#if hint}<p class="hint">{hint}</p>{/if}
    {@render inputs()}
  </fieldset>
{/if}

<style>
  .photo-input {
    display: grid;
    gap: var(--s2);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: var(--s2);
    padding: 0;
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .drop {
    display: grid;
    gap: var(--s3);
    padding: var(--s3);
    border: var(--hairline) dashed var(--border-strong);
    border-radius: var(--radius-md);
    transition: background var(--fast);
  }

  .drop.dragging {
    border-color: var(--primary);
    background: var(--primary-subtle);
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
  }

  .or {
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .previews {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    position: relative;
    overflow: hidden;
    aspect-ratio: 1;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .file {
    display: grid;
    place-items: center;
    align-content: center;
    gap: var(--s1);
    height: 100%;
    padding: var(--s2);
    color: var(--text-2);
    font-size: var(--t-xs);
    text-align: center;
    word-break: break-all;
  }

  .remove {
    position: absolute;
    top: var(--s1);
    right: var(--s1);
  }

  .hint {
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  @media (hover: none) {
    .or {
      display: none;
    }
  }
</style>
