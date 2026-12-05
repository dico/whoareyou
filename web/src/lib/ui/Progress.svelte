<!--
  A thin progress bar ("4 av 7 gaver"). `label` is read by screen readers; show the numbers
  as text next to it as well.
  Design: _design/a-oversikt app.css ".progress".
-->
<script lang="ts">
  let {
    value,
    max = 1,
    label,
    tone = 'primary'
  }: { value: number; max?: number; label: string; tone?: 'primary' | 'ok' | 'warn' } = $props();

  const percent = $derived(max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0);
</script>

<div
  class="progress {tone}"
  role="progressbar"
  aria-label={label}
  aria-valuemin={0}
  aria-valuemax={max}
  aria-valuenow={value}
>
  <span style:width="{percent}%"></span>
</div>

<style>
  .progress {
    height: 6px;
    overflow: hidden;
    border-radius: var(--radius-full);
    background: var(--surface-2);
  }

  span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--primary);
    transition: width var(--base);
  }

  .ok span {
    background: var(--ok);
  }

  .warn span {
    background: var(--warn);
  }
</style>
