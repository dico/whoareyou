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
</style>
