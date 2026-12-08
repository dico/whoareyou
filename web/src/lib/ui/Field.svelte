<!--
  Label, control, and hint or error below, wired together for screen readers. Input, Textarea,
  Select, DateInput and Combobox are built on it; it also draws the control's frame, so every
  form looks the same. The snippet gets the id and aria attributes for the control.
-->
<script lang="ts" module>
  export type ControlProps = {
    id: string;
    'aria-describedby': string | undefined;
    'aria-invalid': true | undefined;
  };
</script>

<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let {
    label,
    hint,
    error,
    optional = false,
    hideLabel = false,
    icon: Icon,
    framed = true,
    multiline = false,
    end,
    action,
    children
  }: {
    label: string;
    hint?: string;
    /** Shown instead of the hint, in red, and marks the control invalid. */
    error?: string;
    optional?: boolean;
    /** Keeps the label for screen readers only (a search field with a placeholder). */
    hideLabel?: boolean;
    icon?: Component;
    framed?: boolean;
    multiline?: boolean;
    /** Something at the end inside the frame (a clear button, a chevron). */
    end?: Snippet;
    /** Something beside the label, at the right (a «Glemt passordet?» link). */
    action?: Snippet;
    children: Snippet<[ControlProps]>;
  } = $props();

  const id = $props.id();
  const note = $derived(error ?? hint);
  const control: ControlProps = $derived({
    id,
    'aria-describedby': note ? `${id}-note` : undefined,
    'aria-invalid': error ? true : undefined
  });
</script>

{#snippet labelText()}
  <label for={id} class:sr-only={hideLabel}>
    {label}{#if optional}<span class="optional">({t('ui.optional')})</span>{/if}
  </label>
{/snippet}

<div class="field" class:invalid={error}>
  {#if action}
    <div class="top">{@render labelText()}{@render action()}</div>
  {:else}
    {@render labelText()}
  {/if}
  {#if framed}
    <div class="frame" class:multiline>
      {#if Icon}<Icon />{/if}
      {@render children(control)}
      {#if end}{@render end()}{/if}
    </div>
  {:else}
    {@render children(control)}
  {/if}
  {#if note}<p class="note" id="{id}-note">{note}</p>{/if}
</div>

<style>
  /* The column may shrink below the control's own width (an <input> is about 20 characters
     wide), so fields side by side share the row instead of overflowing each other. */
  .field {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
    min-width: 0;
  }

  label {
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--s3);
  }

  .optional {
    margin-left: 0.3em;
    color: var(--text-3);
    font-weight: 400;
  }

  .frame {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: var(--control-h);
    padding: 0 var(--s3);
    border: var(--hairline) solid var(--border-strong);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text-3);
    transition:
      border-color var(--fast),
      box-shadow var(--fast);
  }

  .frame:hover {
    border-color: var(--text-3);
  }

  .frame:focus-within {
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--primary-subtle);
  }

  .multiline {
    align-items: flex-start;
    padding: var(--s2) var(--s3);
  }

  .invalid .frame {
    border-color: var(--bad);
  }

  .invalid .frame:focus-within {
    box-shadow: 0 0 0 3px var(--bad-subtle);
  }

  /* The control itself (Input, Select, Textarea …) fills the frame without its own border,
     so a field is as tall as a Button beside it (--control-h, frame included). */
  .frame :global(:is(input, select, textarea)) {
    flex: 1;
    min-width: 0;
    min-height: calc(var(--control-h) - 2 * var(--hairline));
    padding: 0;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--text);
    font-size: max(16px, var(--t-md));
  }

  .frame :global(textarea) {
    min-height: 0;
    padding: 2px 0;
    resize: vertical;
    line-height: var(--leading);
  }

  .frame :global(:is(input, textarea)::placeholder) {
    color: var(--text-3);
  }

  .frame > :global(.lucide) {
    flex-shrink: 0;
  }

  .note {
    color: var(--text-2);
    font-size: var(--t-xs);
  }

  .invalid .note {
    color: var(--bad);
    font-weight: 500;
  }
</style>
