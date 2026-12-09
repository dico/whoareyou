<!--
  Make a label into a group (admins), as v1: a group with the label's name and everyone who
  has it, of the kind chosen here. The label can be deleted at the same time. Opens the group.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { createMutation } from '@tanstack/svelte-query';
  import { GROUP_TYPES, type GroupType, type LabelBase } from '#contracts';
  import { labelToGroup } from '#lib/api/queries/labels.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { typeLabel } from './groups.ts';
  import { errorText } from './error-text.ts';

  let { open = $bindable(false), label }: { open: boolean; label: LabelBase } = $props();

  const formId = $props.id();
  const make = createMutation(() => labelToGroup);

  let type = $state<GroupType>('other');
  let deleteLabel = $state(false);
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    type = 'other';
    deleteLabel = false;
    failure = '';
  });

  const types = GROUP_TYPES.map((value) => ({ value, label: typeLabel(value) }));

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    const name = label.name;
    make.mutate(
      { id: label.id, type, deleteLabel },
      {
        onSuccess: (uuid) => {
          open = false;
          toast(t('labels.toGroupDone', { name }), { tone: 'ok' });
          void goto(resolve('/groups/[uuid=uuid]', { uuid }));
        },
        onError: (error) => (failure = t('ui.failed', { reason: errorText(error) }))
      }
    );
  }
</script>

<Sheet bind:open title={t('groups.importFromLabel')}>
  <form id={formId} class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <p class="text">{t('labels.toGroupText', { name: label.name })}</p>
    <Select label={t('groups.importType')} bind:value={type} options={types} />
    <Toggle label={t('groups.importDeleteLabel')} bind:checked={deleteLabel} />
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form={formId} loading={make.isPending}>
      {t('groups.importFromLabel')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .text {
    color: var(--text-2);
  }
</style>
