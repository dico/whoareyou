<!--
  A full date (YYYY-MM-DD) with the browser's own picker, which is the best one on phones.
  Birthdays without a year are a domain field (phase 3), not this.
-->
<script lang="ts">
  import Calendar from '@lucide/svelte/icons/calendar';
  import Input from './Input.svelte';

  let {
    label,
    value = $bindable(),
    hint,
    error,
    optional,
    min,
    max,
    required
  }: {
    label: string;
    value?: string | null;
    hint?: string;
    error?: string;
    optional?: boolean;
    min?: string;
    max?: string;
    required?: boolean;
  } = $props();
</script>

<Input
  type="date"
  {label}
  bind:value
  {hint}
  {error}
  {optional}
  {min}
  {max}
  {required}
  icon={Calendar}
/>
