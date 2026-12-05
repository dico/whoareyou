<!-- Multi-line text that grows with its content (where the browser supports it). -->
<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements';
  import Field from './Field.svelte';

  type Props = Omit<HTMLTextareaAttributes, 'value' | 'children'> & {
    label: string;
    value?: string | null;
    hint?: string;
    error?: string;
    optional?: boolean;
    hideLabel?: boolean;
  };

  let {
    label,
    value = $bindable(),
    hint,
    error,
    optional,
    hideLabel,
    rows = 3,
    ...rest
  }: Props = $props();
</script>

<Field {label} {hint} {error} {optional} {hideLabel} multiline>
  {#snippet children(control)}
    <textarea bind:value {rows} {...control} {...rest}></textarea>
  {/snippet}
</Field>

<style>
  textarea {
    field-sizing: content;
    min-height: 4.5em;
    max-height: 50dvh;
  }
</style>
