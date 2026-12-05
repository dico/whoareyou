<!--
  "Nære | Alle" above a list, with one plain sentence saying what is shown. The same component
  in the timeline, memories and notifications (design A, round 2, point 3).
-->
<script lang="ts" generics="V extends string">
  import type { Snippet } from 'svelte';
  import Segmented, { type SegmentOption } from './Segmented.svelte';

  let {
    options,
    value = $bindable(),
    label,
    onchange,
    children
  }: {
    options: SegmentOption<V>[];
    value: V;
    label: string;
    onchange?: (value: V) => void;
    /** The sentence, e.g. "Familien og de 14 du følger." */
    children?: Snippet;
  } = $props();
</script>

<div class="scope">
  <Segmented {options} bind:value {label} {onchange} />
  {#if children}<p class="what">{@render children()}</p>{/if}
</div>

<style>
  .scope {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2) var(--s3);
    margin-bottom: var(--s3);
  }

  .what {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .what :global(a) {
    color: var(--primary);
    font-weight: 500;
  }
</style>
