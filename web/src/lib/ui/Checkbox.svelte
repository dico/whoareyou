<!--
  A check box with its text beside it. `small` for a secondary choice under another one
  («bare egne» under an allowed action on Roller og tilgang). The text can be hidden when a
  column heading already says what it is (`hideLabel`).
-->
<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  let {
    checked = $bindable(false),
    label,
    hideLabel = false,
    small = false,
    ...rest
  }: Omit<HTMLInputAttributes, 'type'> & {
    checked?: boolean;
    label: string;
    hideLabel?: boolean;
    small?: boolean;
  } = $props();
</script>

<label class="check" class:small class:disabled={rest.disabled}>
  <input type="checkbox" bind:checked {...rest} />
  <span class:sr-only={hideLabel}>{label}</span>
</label>

<style>
  .check {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    min-height: var(--control-h);
    color: var(--text);
    font-size: var(--t-base);
    cursor: pointer;
  }

  .check.small {
    min-height: 0;
    gap: var(--s1);
    color: var(--text-2);
    font-size: var(--t-xs);
  }

  .check.disabled {
    color: var(--text-3);
    cursor: default;
  }

  input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--primary);
    cursor: inherit;
  }

  .small input {
    width: 14px;
    height: 14px;
  }

  input:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (pointer: coarse) {
    input {
      width: 22px;
      height: 22px;
    }
  }
</style>
