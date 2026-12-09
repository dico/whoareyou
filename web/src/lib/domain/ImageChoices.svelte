<!--
  The pictures a shop's page has (read by the Chrome extension), as small buttons to pick the
  product's picture from: «Legg til fra nettbutikk» (/gifts/add) and ProductSheet after
  «Hent». The pictured one is pressed; «Uten bilde» (when `none`) picks none.
-->
<script lang="ts">
  import Check from '@lucide/svelte/icons/check';
  import ImageOff from '@lucide/svelte/icons/image-off';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let {
    images,
    value = $bindable(null),
    none = true
  }: {
    /** Web addresses only (checked by product-import.ts). */
    images: string[];
    value?: string | null;
    /** Offer «Uten bilde» as a choice too. */
    none?: boolean;
  } = $props();
</script>

<fieldset class="choices">
  <legend>{t('gifts.add.image')}</legend>
  {#each images as src, i (src)}
    <button
      type="button"
      class="choice"
      aria-pressed={value === src}
      aria-label={t('gifts.add.imageN', { n: i + 1 })}
      onclick={() => (value = src)}
    >
      <img {src} alt="" loading="lazy" referrerpolicy="no-referrer" />
      {#if value === src}<span class="tick">
          <Check size={14} aria-hidden="true" />
        </span>{/if}
    </button>
  {/each}
  {#if none}
    <button
      type="button"
      class="choice none"
      aria-pressed={value === null}
      aria-label={t('gifts.add.noImage')}
      title={t('gifts.add.noImage')}
      onclick={() => (value = null)}
    >
      <ImageOff size={18} aria-hidden="true" />
    </button>
  {/if}
</fieldset>

<style>
  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin: 0;
    padding: 0;
    border: 0;
  }

  .choices legend {
    margin-bottom: var(--s2);
    padding: 0;
    color: var(--text-2);
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .choice {
    position: relative;
    display: grid;
    place-items: center;
    width: 3.5rem;
    height: 3.5rem;
    padding: 0;
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    color: var(--text-3);
    cursor: pointer;
  }

  .choice img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    background: var(--surface);
  }

  .choice[aria-pressed='true'] {
    border-color: var(--primary);
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }

  .tick {
    position: absolute;
    right: var(--s1);
    bottom: var(--s1);
    display: grid;
    place-items: center;
    width: 1.125rem;
    height: 1.125rem;
    border-radius: 50%;
    background: var(--primary);
    color: var(--on-primary);
  }
</style>
