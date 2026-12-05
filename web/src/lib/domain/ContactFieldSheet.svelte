<!-- Add, change or remove one way to reach a person (phone, e-mail, website …) in a Sheet. -->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Trash from '@lucide/svelte/icons/trash-2';
  import type { ContactField } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { fieldTypesQuery, removeField, saveField } from '#lib/api/queries/contacts.ts';
  import { hasMessage, t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';

  let {
    open = $bindable(false),
    uuid,
    field
  }: {
    open: boolean;
    /** The person. */
    uuid: string;
    /** Missing: a new field. */
    field?: ContactField;
  } = $props();

  const types = createQuery(() => fieldTypesQuery());
  const save = createMutation(() => saveField);
  const remove = createMutation(() => removeField);

  let typeId = $state(0);
  let value = $state('');
  let label = $state('');
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  const typeList = $derived(types.data?.types ?? []);
  const typeName = (name: string) => {
    const key = `fieldTypes.${name}`;
    return hasMessage(key) ? t(key) : name;
  };

  $effect(() => {
    if (!open) return;
    typeId =
      typeList.find((ty) => ty.name === (field?.type ?? 'phone'))?.id ?? typeList[0]?.id ?? 0;
    value = field?.value ?? '';
    label = field?.label ?? '';
    errors = {};
    failure = '';
  });

  const kind = $derived(typeList.find((ty) => ty.id === typeId)?.name);
  const inputType = $derived(kind === 'phone' ? 'tel' : kind === 'email' ? 'email' : 'text');

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    save.mutate(
      { uuid, fieldId: field?.id, values: { field_type_id: typeId, value, label: label || null } },
      {
        onSuccess: () => (open = false),
        onError: (error) => {
          if (error instanceof ApiError && error.fields) errors = { ...error.fields };
          else failure = t('people.edit.failed', { message: error.message });
        }
      }
    );
  }

  async function drop() {
    if (!field) return;
    const ok = await confirmDialog({
      title: t('people.edit.removeField', { value: field.value }),
      confirmLabel: t('people.edit.remove'),
      danger: true
    });
    if (ok) remove.mutate({ uuid, fieldId: field.id }, { onSuccess: () => (open = false) });
  }
</script>

<Sheet bind:open title={field ? t('people.edit.fieldEdit') : t('people.edit.fieldNew')}>
  <form id="field-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Select
      label={t('people.edit.fieldType')}
      bind:value={typeId}
      options={typeList.map((ty) => ({ value: ty.id, label: typeName(ty.name) }))}
      error={errors.field_type_id}
    />
    <Input
      label={t('people.edit.fieldValue')}
      type={inputType}
      bind:value
      error={errors.value}
      required
      autocomplete="off"
      autofocus
    />
    <Input
      label={t('people.edit.fieldLabel')}
      hint={t('people.edit.fieldLabelHint')}
      bind:value={label}
      error={errors.label}
      optional
    />
  </form>
  {#snippet footer()}
    {#if field}
      <Button variant="danger" icon={Trash} onclick={drop} loading={remove.isPending}>
        {t('people.edit.remove')}
      </Button>
      <span class="grow"></span>
    {/if}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="field-form" loading={save.isPending}>
      {t('people.edit.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .grow {
    flex: 1;
  }
</style>
