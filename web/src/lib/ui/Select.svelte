<!--
  A short list of fixed choices (the native select, which works best on phones).
  For long or searchable lists use Combobox.
-->
<script lang="ts" generics="V extends string | number">
  import type { HTMLSelectAttributes } from 'svelte/elements';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Field from './Field.svelte';

  type Props = Omit<HTMLSelectAttributes, 'value' | 'children'> & {
    label: string;
    value: V;
    options: { value: V; label: string; disabled?: boolean }[];
    hint?: string;
    error?: string;
    optional?: boolean;
    hideLabel?: boolean;
  };

  let {
    label,
    value = $bindable(),
    options,
    hint,
    error,
    optional,
    hideLabel,
    ...rest
  }: Props = $props();
</script>

<Field {label} {hint} {error} {optional} {hideLabel}>
  {#snippet children(control)}
    <select bind:value {...control} {...rest}>
      {#each options as option (option.value)}
        <option value={option.value} disabled={option.disabled}>{option.label}</option>
      {/each}
    </select>
  {/snippet}
  {#snippet end()}
    <ChevronDown />
  {/snippet}
</Field>

<style>
  select {
    appearance: none;
    cursor: pointer;
  }

  /* With a mouse, the open list looks like our menus where the browser allows it (customizable
     select). Phones, and browsers without it, keep the native picker. */
  @supports (appearance: base-select) {
    @media (pointer: fine) {
      select,
      select::picker(select) {
        appearance: base-select;
      }

      select {
        align-items: center;
      }

      select::picker-icon {
        display: none;
      }

      select::picker(select) {
        /* Below the field when it fits (Chrome's default picks the side with more room) */
        position-try-order: normal;
        margin-block: 4px;
        padding: 6px;
        border: var(--hairline) solid var(--border);
        border-radius: var(--radius-lg);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--shadow-lg);
      }

      option {
        display: flex;
        align-items: center;
        gap: var(--s3);
        padding: 7px 10px;
        border-radius: calc(var(--radius-lg) - 6px);
        font-size: var(--t-sm);
        cursor: pointer;
      }

      option:hover,
      option:focus-visible {
        outline: none;
        background: var(--surface-2);
      }

      option:checked {
        font-weight: 600;
      }

      option::checkmark {
        order: 1;
        margin-left: auto;
        color: var(--primary);
      }

      option:disabled {
        opacity: 0.5;
        cursor: default;
      }
    }
  }
</style>
