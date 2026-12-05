<!--
  Shows the question from confirmDialog() (./confirm.svelte.ts). Rendered once, in the layout.
  An alertdialog: Escape and the backdrop mean "Avbryt". For dangerous actions Cancel has the focus.
-->
<script lang="ts">
  import Button from './Button.svelte';
  import { answerConfirm, confirmState } from './confirm.svelte.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  const uid = $props.id();
  let dialog: HTMLDialogElement;
  let answered = false;
  const current = $derived(confirmState.current);

  $effect(() => {
    if (current && !dialog.open) {
      answered = false;
      dialog.showModal();
    } else if (!current && dialog.open) {
      dialog.close();
    }
  });

  function answer(ok: boolean) {
    answered = true;
    answerConfirm(ok);
  }

  function onclose() {
    if (!answered) answerConfirm(false);
  }
</script>

<dialog
  bind:this={dialog}
  class="confirm"
  role="alertdialog"
  aria-labelledby="{uid}-title"
  aria-describedby={current?.text ? `${uid}-text` : undefined}
  {onclose}
  onclick={(event) => event.target === dialog && answer(false)}
>
  {#if current}
    <div class="panel">
      <h2 id="{uid}-title">{current.title}</h2>
      {#if current.text}<p id="{uid}-text">{current.text}</p>{/if}
      <div class="actions">
        <Button onclick={() => answer(false)} autofocus={current.danger}>
          {current.cancelLabel ?? t('ui.cancel')}
        </Button>
        <Button
          variant={current.danger ? 'danger' : 'primary'}
          onclick={() => answer(true)}
          autofocus={!current.danger}
        >
          {current.confirmLabel}
        </Button>
      </div>
    </div>
  {/if}
</dialog>

<style>
  .confirm {
    width: min(400px, calc(100vw - var(--s8)));
    max-width: none;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xl);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-lg);
    opacity: 0;
    transform: scale(0.97);
    transition:
      opacity var(--fast),
      transform var(--fast),
      overlay var(--fast) allow-discrete,
      display var(--fast) allow-discrete;
  }

  .confirm[open] {
    opacity: 1;
    transform: none;
  }

  @starting-style {
    .confirm[open] {
      opacity: 0;
      transform: scale(0.97);
    }
  }

  .confirm::backdrop {
    background: var(--scrim);
  }

  .panel {
    display: grid;
    gap: var(--s2);
    padding: var(--s5);
  }

  h2 {
    font-size: var(--t-lg);
    font-weight: 600;
  }

  p {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--s2);
    margin-top: var(--s3);
  }

  @media (width <= 767px) {
    .actions > :global(*) {
      flex: 1;
    }
  }
</style>
