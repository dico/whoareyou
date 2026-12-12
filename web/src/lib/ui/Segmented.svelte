<!--
  A few mutually exclusive choices side by side ("Nære | Alle", "Lys | Mørk | Auto").
  Options with `href` are links (filters that live in the URL); otherwise buttons that set `value`.
  `full` fills the width with equal parts (a field in a panel: the steps of a gift).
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
    nav = false,
    full = false,
    onchange
  }: {
    options: SegmentOption<V>[];
    value: V;
    label: string;
    size?: 'sm' | 'md';
    /** A page's sub-navigation: on a phone, pills that scroll sideways (_design 03-gaver ".sub-nav"). */
    nav?: boolean;
    /** As wide as the column, the choices in equal parts. */
    full?: boolean;
    onchange?: (value: V) => void;
  } = $props();

  let group: HTMLDivElement;
  // A sub-navigation that scrolls sideways shows where you are.
  $effect(() => {
    if (!nav) return;
    const frame = requestAnimationFrame(() => {
      const current = group.querySelector('[aria-current="page"]');
      if (!current) return;
      const box = group.getBoundingClientRect();
      const at = current.getBoundingClientRect();
      if (at.right > box.right) group.scrollLeft += at.right - box.right + at.width / 2;
    });
    return () => cancelAnimationFrame(frame);
  });

  function choose(next: V) {
    value = next;
    onchange?.(next);
  }
</script>

<div
  class="segmented {size}"
  class:nav
  class:full
  role="group"
  aria-label={label}
  bind:this={group}
>
  {#each options as option (option.value)}
    {#if option.href}
      <a
        href={option.href}
        aria-current={option.value === value ? (nav ? 'page' : 'true') : undefined}
        data-sveltekit-reset={nav ? undefined : 'false'}
        data-sveltekit-replacestate={nav ? undefined : ''}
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

    /* With the 3px padding around: as tall as a Button or an Input (--control-h) */
    min-height: calc(var(--control-h) - 6px);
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

  .full {
    display: flex;
    width: 100%;
  }

  /* Equal parts; a long word («Skal kjøpes») wraps to two lines rather than overlap. */
  .full a,
  .full button {
    flex: 1 1 0;
    justify-content: center;
    min-width: 0;
    padding: 2px var(--s1);
    line-height: 1.15;
    text-align: center;
    white-space: normal;
  }

  .sm a,
  .sm button {
    min-height: 24px;
    padding: 0 var(--s2);
    font-size: var(--t-xs);
  }

  [aria-pressed='true'],
  [aria-current='true'],
  [aria-current='page'] {
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-sm);
  }

  @media (width <= 767px) {
    .nav {
      display: flex;
      width: auto;
      max-width: none;
      gap: var(--s2);
      margin: 0 calc(-1 * var(--s4));
      padding: 0 var(--s4);
      overflow-x: auto;
      background: none;
      scrollbar-width: none;
    }

    .nav a,
    .nav button {
      min-height: 32px;
      padding: 0 14px;
      border-radius: var(--radius-full);
      background: var(--surface-2);
    }

    .nav [aria-pressed='true'],
    .nav [aria-current='page'] {
      background: var(--text);
      color: var(--bg);
      box-shadow: none;
    }
  }
</style>
