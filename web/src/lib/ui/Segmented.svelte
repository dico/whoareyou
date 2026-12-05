<!--
  A few mutually exclusive choices side by side ("Nære | Alle", "Lys | Mørk | Auto").
  Options with `href` are links (filters that live in the URL); otherwise buttons that set `value`.
  Design: _design/a-oversikt app.css ".segmented".
-->
<script lang="ts" module>
  export type SegmentOption<T extends string> = { value: T; label: string; href?: string };
</script>

<script lang="ts" generics="V extends string">
  let {
    options,
    value = $bindable(),
    label,
    size = 'md',
    onchange
  }: {
    options: SegmentOption<V>[];
    value: V;
    label: string;
    size?: 'sm' | 'md';
    onchange?: (value: V) => void;
  } = $props();

  function choose(next: V) {
    value = next;
    onchange?.(next);
  }
</script>

<div class="segmented {size}" role="group" aria-label={label}>
  {#each options as option (option.value)}
    {#if option.href}
      <a
        href={option.href}
        aria-current={option.value === value ? 'true' : undefined}
        data-sveltekit-reset="false"
        data-sveltekit-replacestate
      >
        {option.label}
      </a>
    {:else}
      <button
        type="button"
        aria-pressed={option.value === value}
        onclick={() => choose(option.value)}
      >
        {option.label}
      </button>
    {/if}
  {/each}
</div>

<style>
  .segmented {
    display: inline-flex;
    width: max-content;
    max-width: 100%;
    gap: 2px;
    padding: 3px;
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  a,
  button {
    display: inline-flex;
    align-items: center;
    min-height: 30px;
    padding: 0 var(--s3);
    border-radius: calc(var(--radius-md) - 3px);
    color: var(--text-2);
    font-size: var(--t-sm);
    font-weight: 550;
    white-space: nowrap;
  }

  a:hover,
  button:hover {
    color: var(--text);
  }

  .sm a,
  .sm button {
    min-height: 24px;
    padding: 0 var(--s2);
    font-size: var(--t-xs);
  }

  [aria-pressed='true'],
  [aria-current='true'] {
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-sm);
  }
</style>
