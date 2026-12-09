<!--
  «Legg til undergruppe» on a group's page, in a Sheet, as v1's dialog: a new group under this
  one (name and kind: a class under a school, a team under a club), or a group that is there
  moved in under it («Finnes fra før»), members and dates along. The page stays open, so a
  school can get 1A, 1B and 1C one after the other.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { goto } from '$app/navigation';
  import { createMutation } from '@tanstack/svelte-query';
  import { GROUP_TYPES, type GroupSummary, type GroupType } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { moveGroup, saveGroup } from '#lib/api/queries/groups.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import GroupPicker from './GroupPicker.svelte';
  import { typeLabel, type PickedGroup } from './groups.ts';
  import { errorText, fieldErrors } from './error-text.ts';

  let {
    open = $bindable(false),
    parent,
    groups,
    exclude
  }: {
    open: boolean;
    /** The group the new or moved one goes under. */
    parent: { uuid: string; name: string; type: string };
    /** Every group, to pick one that is there. */
    groups: readonly GroupSummary[];
    /** Not offered: the group itself, the groups above it and the ones already under it. */
    exclude: readonly string[];
  } = $props();

  const create = createMutation(() => saveGroup);
  const move = createMutation(() => moveGroup);

  /** The usual kind under a kind: classes in a school, teams in a club. */
  const KIND_BELOW: Record<string, GroupType> = { school: 'class', club: 'team', team: 'team' };

  let mode = $state<'new' | 'existing'>('new');
  let name = $state('');
  let type = $state<string>('class');
  let picked = $state<PickedGroup | null>(null);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    mode = 'new';
    name = '';
    type =
      KIND_BELOW[parent.type] ??
      (GROUP_TYPES.includes(parent.type as never) ? parent.type : 'other');
    picked = null;
    errors = {};
    failure = '';
  });

  const types = GROUP_TYPES.map((value) => ({ value, label: typeLabel(value) }));
  const modes = $derived([
    { value: 'new' as const, label: t('groups.sub.new') },
    { value: 'existing' as const, label: t('groups.sub.existing') }
  ]);

  function fail(error: Error) {
    if (error instanceof ApiError && error.fields) errors = fieldErrors(error);
    else failure = t('people.edit.failed', { reason: errorText(error) });
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    if (mode === 'new') {
      if (!name.trim()) {
        errors = { name: t('groups.sheet.nameMissing') };
        return;
      }
      const made = name.trim();
      create.mutate(
        { values: { name: made, type: type as GroupType, parent_uuid: parent.uuid } },
        {
          onSuccess: (uuid) => {
            open = false;
            toast(t('groups.sub.created', { name: made, parent: parent.name }), {
              tone: 'ok',
              action: {
                label: t('groups.sub.open'),
                run: () => void goto(resolve('/groups/[uuid=uuid]', { uuid }))
              }
            });
          },
          onError: fail
        }
      );
      return;
    }
    if (!picked || !('group' in picked)) {
      errors = { group: t('groups.sub.pickMissing') };
      return;
    }
    const chosen = picked.group;
    const before = chosen.parent;
    move.mutate(
      { uuid: chosen.uuid, parent: parent.uuid },
      {
        onSuccess: () => {
          open = false;
          toast(t('groups.sub.moved', { name: chosen.name, parent: parent.name }), {
            tone: 'ok',
            action: {
              label: t('ui.undo'),
              run: () => move.mutate({ uuid: chosen.uuid, parent: before?.uuid ?? null })
            }
          });
        },
        onError: fail
      }
    );
  }
</script>

<Sheet bind:open title={t('groups.sub.title', { name: parent.name })}>
  <form id="subgroup-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Segmented label={t('groups.sub.mode')} options={modes} bind:value={mode} />
    {#if mode === 'new'}
      <Input
        label={t('groups.sheet.name')}
        bind:value={name}
        error={errors.name}
        hint={t('groups.sub.newHint')}
        required
      />
      <Select label={t('groups.sheet.type')} bind:value={type} options={types} />
    {:else}
      <GroupPicker
        label={t('groups.sub.existingLabel', { name: parent.name })}
        hint={t('groups.sub.existingHint')}
        {groups}
        {exclude}
        bind:value={picked}
        error={errors.group}
      />
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button
      variant="primary"
      type="submit"
      form="subgroup-form"
      loading={create.isPending || move.isPending}
    >
      {mode === 'new' ? t('groups.sheet.create') : t('groups.sub.moveHere')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
