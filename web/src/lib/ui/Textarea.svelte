<!--
  Multi-line text that grows with its content (where the browser supports it). `bare` drops
  the frame and shows the label to screen readers only: a page to write on (the composer).
-->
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
    bare?: boolean;
    /** The <textarea>, for the caret and focus. */
    element?: HTMLTextAreaElement;
  };

  let {
    label,
    value = $bindable(),
    hint,
    error,
    optional,
    hideLabel,
    bare = false,
    element = $bindable(),
    rows = 3,
    ...rest
  }: Props = $props();
</script>

<Field {label} {hint} {error} {optional} hideLabel={hideLabel || bare} framed={!bare} multiline>
  {#snippet children(control)}
    <textarea bind:this={element} bind:value class:bare {rows} {...control} {...rest}></textarea>
  {/snippet}
</Field>

<style>
  textarea {
    field-sizing: content;
    min-height: 4.5em;
    max-height: 50dvh;
  }

  .bare {
    width: 100%;
    min-height: 7.5em;
    padding: 0;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--text);
    font-size: max(16px, var(--t-lg));
    line-height: var(--leading);
    resize: none;
  }

  .bare::placeholder {
    color: var(--text-3);
  }
</style>
