<!--
  The row at the end of a filtered list: "2 innlegg om andre denne uken · Vis".
  Pairs with ScopeSwitch: what the filter hid is one tap away, never silently gone.
  Design: _design/a-oversikt app.css ".hidden-note".
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Button from './Button.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let {
    actionLabel,
    href,
    onclick,
    children
  }: {
    /** Defaults to "Vis". */
    actionLabel?: string;
    href?: string;
    onclick?: () => void;
    children: Snippet;
  } = $props();
</script>

<div class="hidden-note">
  <EyeOff />
  <p class="grow">{@render children()}</p>
  <Button size="sm" variant="ghost" {href} {onclick}>{actionLabel ?? t('ui.show')}</Button>
</div>

<style>
  .hidden-note {
    display: flex;
    align-items: center;
    gap: var(--s3);
    margin-top: var(--s3);
    padding: var(--s2) var(--s2) var(--s2) var(--s4);
    border: var(--hairline) dashed var(--border-strong);
    border-radius: var(--radius-lg);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .hidden-note > :global(.lucide) {
    color: var(--text-3);
  }

  .grow {
    flex: 1;
    min-width: 0;
  }
</style>
