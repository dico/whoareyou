<!--
  Status as a dot plus words, never colour alone (plan §4.3). Tones: ok, warn, bad, idea, none.
  Design: _design/a-oversikt app.css ".status".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    tone = 'none',
    children
  }: { tone?: 'ok' | 'warn' | 'bad' | 'idea' | 'none'; children: Snippet } = $props();
</script>

<span class="status {tone}">{@render children()}</span>

<style>
  .status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 9px;
    border-radius: var(--radius-full);
    background: var(--surface-2);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-weight: 550;
    white-space: nowrap;
  }

  .status::before {
    content: '';
    flex-shrink: 0;
    width: 7px;
    height: 7px;
    border-radius: var(--radius-full);
    background: currentColor;
  }

  .ok {
    background: var(--ok-subtle);
    color: var(--ok);
  }

  .warn {
    background: var(--warn-subtle);
    color: var(--warn);
  }

  .bad {
    background: var(--bad-subtle);
    color: var(--bad);
  }

  .idea {
    background: var(--primary-subtle);
    color: var(--primary);
  }
</style>
