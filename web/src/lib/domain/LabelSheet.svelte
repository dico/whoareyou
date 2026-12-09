<!--
  A label in a Sheet (admins): its name and colour. A new label when `label` is not given;
  `onsaved` gets its id, so the page can open it.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import type { LabelBase } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { saveLabel } from '#lib/api/queries/labels.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { colourChoices, DEFAULT_LABEL_COLOUR } from './labels.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    label,
    onsaved
  }: {
    open: boolean;
    label?: LabelBase;
    onsaved?: (id: number) => void;
  } = $props();

  const formId = $props.id();
  const save = createMutation(() => saveLabel);

  let name = $state('');
  let colour = $state<string>(DEFAULT_LABEL_COLOUR);
  let nameError = $state('');
  let failure = $state('');

  // Fill the form each time the sheet opens, from the label as it is then.
  $effect(() => {
    if (!open) return;
    untrack(() => {
      name = label?.name ?? '';
      colour = label?.color?.toUpperCase() ?? DEFAULT_LABEL_COLOUR;
      nameError = '';
      failure = '';
    });
  });

  const choices = $derived(colourChoices(label?.color ?? null));

  function submit(event: SubmitEvent) {
    event.preventDefault();
    nameError = '';
    failure = '';
    if (!name.trim()) {
      nameError = t('labels.nameMissing');
      return;
    }
    save.mutate(
      { id: label?.id, values: { name: name.trim(), color: colour } },
      {
        onSuccess: (id) => {
          open = false;
          toast(t('labels.saved'), { tone: 'ok' });
          onsaved?.(id);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 409) nameError = t('labels.exists');
          else failure = t('ui.failed', { reason: errorText(error) });
        }
      }
    );
  }
</script>

<Sheet bind:open title={label ? t('labels.edit') : t('labels.create')}>
  <form id={formId} class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input label={t('labels.name')} bind:value={name} error={nameError} maxlength={100} required />
    <fieldset class="colours">
      <legend>{t('labels.color')}</legend>
      <div class="swatches">
        {#each choices as choice (choice.value)}
          <input
            type="radio"
            class="swatch"
            name="{formId}-colour"
            value={choice.value}
            aria-label={choice.name}
            title={choice.name}
            style:--swatch={choice.value}
            bind:group={colour}
          />
        {/each}
      </div>
    </fieldset>
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form={formId} loading={save.isPending}>
      {t('common.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .colours {
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: var(--s2);
    padding: 0;
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s3);
  }

  /* A round colour to tap; the chosen one has a ring */
  .swatch {
    width: 32px;
    height: 32px;
    margin: 0;
    border-radius: var(--radius-full);
    background: var(--swatch);
    cursor: pointer;
    appearance: none;
  }

  .swatch:checked {
    outline: 2px solid var(--text);
    outline-offset: 3px;
  }

  .swatch:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 3px;
  }
</style>
