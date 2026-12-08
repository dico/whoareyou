<!--
  A group's own fields in a Sheet: a new group (name, kind, description), the same fields for
  one that exists (from its page also «Vis familier»), or only its note («Bursdager: hele
  klassen …»). The group list and the group page use the same sheet.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import { GROUP_TYPES, type GroupPatch } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { saveGroup } from '#lib/api/queries/groups.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { typeLabel } from './groups.ts';

  type Group = {
    uuid: string;
    name: string;
    type: string;
    description: string | null;
    notes: string | null;
    /** Whether its page shows «Familier»; only the group page knows (and offers the switch). */
    show_families?: boolean;
  };

  let {
    open = $bindable(false),
    mode = 'edit',
    group,
    onsaved
  }: {
    open: boolean;
    /** new: a new group; edit: name, kind and description; note: only the note. */
    mode?: 'new' | 'edit' | 'note';
    group?: Group;
    onsaved?: (uuid: string) => void;
  } = $props();

  const save = createMutation(() => saveGroup);

  let name = $state('');
  let type = $state('class');
  let description = $state('');
  let notes = $state('');
  let families = $state(false);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  // Fill the form each time the sheet opens, from the group as it is now.
  $effect(() => {
    if (!open) return;
    name = mode === 'new' ? '' : (group?.name ?? '');
    type = mode === 'new' ? 'class' : (group?.type ?? 'other');
    description = mode === 'new' ? '' : (group?.description ?? '');
    notes = group?.notes ?? '';
    families = group?.show_families ?? false;
    errors = {};
    failure = '';
  });

  const types = $derived(
    // A type v1 made that v2 has no word for is kept as it is.
    [...GROUP_TYPES, ...(GROUP_TYPES.includes(type as never) ? [] : [type])].map((value) => ({
      value,
      label: typeLabel(value)
    }))
  );

  const title = $derived(
    mode === 'new'
      ? t('groups.sheet.new')
      : mode === 'note'
        ? t('groups.sheet.note', { name: group?.name ?? '' })
        : t('groups.sheet.edit', { name: group?.name ?? '' })
  );

  function values(): GroupPatch {
    if (mode === 'note') return { notes: notes || null };
    return {
      name,
      ...(GROUP_TYPES.includes(type as never) ? { type: type as GroupPatch['type'] } : {}),
      description: description || null,
      // Only when changed: untouched, it keeps following the kind of group
      ...(mode === 'edit' && group?.show_families !== undefined && families !== group.show_families
        ? { show_families: families }
        : {})
    };
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    if (mode !== 'note' && !name.trim()) {
      errors = { name: t('groups.sheet.nameMissing') };
      return;
    }
    save.mutate(
      { uuid: mode === 'new' ? undefined : group?.uuid, values: values() },
      {
        onSuccess: (uuid) => {
          open = false;
          toast(t('groups.sheet.saved'), { tone: 'ok' });
          onsaved?.(uuid);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fields) errors = { ...error.fields };
          else failure = t('people.edit.failed', { message: error.message });
        }
      }
    );
  }
</script>

<Sheet bind:open {title}>
  <form id="group-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    {#if mode === 'note'}
      <Textarea
        label={t('groups.page.note')}
        hideLabel
        rows={6}
        placeholder={t('groups.page.noteEmpty')}
        bind:value={notes}
        error={errors.notes}
      />
    {:else}
      <Input label={t('groups.sheet.name')} bind:value={name} error={errors.name} required />
      <Select label={t('groups.sheet.type')} bind:value={type} options={types} />
      <Textarea
        label={t('groups.sheet.description')}
        optional
        bind:value={description}
        error={errors.description}
      />
      {#if mode === 'edit' && group?.show_families !== undefined}
        <Toggle
          label={t('groups.sheet.showFamilies')}
          hint={t('groups.sheet.showFamiliesHint')}
          bind:checked={families}
        />
      {/if}
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="group-form" loading={save.isPending}>
      {mode === 'new' ? t('groups.sheet.create') : t('groups.sheet.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
