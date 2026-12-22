<!--
  On/off switch with its label and hint beside it. The whole row is the tap area.
  A checkbox with role="switch", so it works with the keyboard and screen readers.
-->
<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  type Props = Omit<HTMLInputAttributes, 'type' | 'checked' | 'children'> & {
    label: string;
    checked?: boolean;
    hint?: string;
  };

  let { label, checked = $bindable(false), hint, ...rest }: Props = $props();
  const id = $props.id();
</script>

<label class="toggle">
  <span class="text">
    <span class="label">{label}</span>
    {#if hint}<span class="hint" id="{id}-hint">{hint}</span>{/if}
  </span>
  <input
    type="checkbox"
    role="switch"
    bind:checked
    aria-describedby={hint ? `${id}-hint` : undefined}
    {...rest}
  />
</label>

<style>
  .toggle {
    display: flex;
    align-items: center;
    gap: var(--s4);
    min-height: var(--tap);
    cursor: pointer;
  }

  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  /* The sizes of a Field's label and note: a switch in a form reads like the fields around it */
  .label {
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .hint {
    color: var(--text-2);
    font-size: var(--t-xs);
  }

  input {
    position: relative;
    flex-shrink: 0;
    width: 44px;
    height: 26px;
    margin: 0;
    border-radius: var(--radius-full);
    background: var(--border-strong);
    cursor: pointer;
    transition: background var(--fast);
    appearance: none;
  }

  input::before {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 20px;
    height: 20px;
    border-radius: var(--radius-full);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
    transition: translate var(--fast);
  }

  input:checked {
    background: var(--primary);
  }

  input:checked::before {
    translate: 18px 0;
  }

  input:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
