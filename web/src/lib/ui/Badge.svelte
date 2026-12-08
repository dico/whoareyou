<!--
  A filled number: a red (accent) circle or pill with white text, for what is unread
  (notifications in the menu, on the bell). Over 99 it says «99+». Nothing for 0. Not
  interactive; Tag is the quiet label and the grey number in the menu is plain text.
-->
<script lang="ts">
  let { count, label }: { count: number; label?: string } = $props();

  const text = $derived(count > 99 ? '99+' : String(count));
</script>

{#if count > 0}
  <span class="badge" role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
    {text}
  </span>
{/if}

<style>
  .badge {
    display: inline-grid;
    place-items: center;
    flex-shrink: 0;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: var(--radius-full);
    background: var(--accent);
    color: var(--on-primary);
    font-size: var(--t-2xs);
    font-variant-numeric: tabular-nums;
    font-weight: 650;
    line-height: 1;
  }
</style>
