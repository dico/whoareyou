<!--
  Text, e-mail, phone, number and search fields, with label, hint and error (Field).
  Extra attributes (placeholder, autocomplete, inputmode …) go to the <input>.
-->
<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import type { HTMLInputAttributes } from 'svelte/elements';
  import Field from './Field.svelte';

  type Props = Omit<HTMLInputAttributes, 'value' | 'children'> & {
    label: string;
    value?: string | number | null;
    hint?: string;
    error?: string;
    optional?: boolean;
    hideLabel?: boolean;
    icon?: Component;
    end?: Snippet;
    /** Beside the label, at the right (Field's `action`). */
    action?: Snippet;
    /** The <input>, for focusing it from outside. */
    element?: HTMLInputElement;
  };

  let {
    label,
    value = $bindable(),
    hint,
    error,
    optional,
    hideLabel,
    icon,
    end,
    action,
    element = $bindable(),
    type = 'text',
    ...rest
  }: Props = $props();
</script>

<Field {label} {hint} {error} {optional} {hideLabel} {icon} {end} {action}>
  {#snippet children(control)}
    <input bind:this={element} {type} bind:value {...control} {...rest} />
  {/snippet}
</Field>
