<!--
  One person in one group, in a Sheet. With `link` it changes a membership that is there: the
  role, from and until (an end date makes them a former member), and «Fjern fra gruppen»
  deletes it, after asking (the group page's ⋯ on a member, the pencil on a group in a
  person's «Om»). Without it, it adds the person to a group picked by name, or to a new one
  made from what was typed, with a role and a start date (⋯ → «Legg til i gruppe» and the
  «+» on Jobb, Skole and Grupper on a person's page, as v1's «Legg til i gruppe»).
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import { GROUP_TYPES, type GroupSummary, type GroupType } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { joinGroup, removeMembership, saveMembership } from '#lib/api/queries/groups.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import DateInput from '#lib/ui/DateInput.svelte';
  import FieldRow from '#lib/ui/FieldRow.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import GroupPicker from './GroupPicker.svelte';
  import { isoToday, typeLabel, type PickedGroup } from './groups.ts';
  import { errorText } from './error-text.ts';

  type Link = {
    link_id: number;
    title: string | null;
    start_date: string | null;
    end_date?: string | null;
  };

  let {
    open = $bindable(false),
    person,
    group,
    link,
    groups = [],
    exclude = [],
    newType = 'company'
  }: {
    open: boolean;
    person: { uuid: string; first_name: string };
    /** The group of the membership that is changed. */
    group?: { uuid: string; name: string };
    /** A membership to change; left out to add one. */
    link?: Link;
    /** The groups to pick from when adding (the group directory). */
    groups?: readonly GroupSummary[];
    /** Groups the person is in already. */
    exclude?: readonly string[];
    /** The kind a new group gets unless changed: «Jobb» makes a company, «Skole» a class. */
    newType?: GroupType;
  } = $props();

  const join = createMutation(() => joinGroup);
  const save = createMutation(() => saveMembership);
  const remove = createMutation(() => removeMembership);

  /** A date the API gives (a timestamp) as the day it is here, for the date field. */
  const dayOf = (value: string | null | undefined) => (value ? isoToday(new Date(value)) : '');

  let picked = $state<PickedGroup | null>(null);
  let type = $state<string>('company');
  let role = $state('');
  let from = $state('');
  let until = $state('');
  let pickError = $state('');
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    picked = null;
    type = newType;
    role = link?.title ?? '';
    from = dayOf(link?.start_date);
    until = dayOf(link?.end_date);
    pickError = '';
    failure = '';
  });

  const editing = $derived(Boolean(link && group));
  const types = GROUP_TYPES.map((value) => ({ value, label: typeLabel(value) }));
  const pending = $derived(join.isPending || save.isPending);

  const title = $derived(
    editing && group
      ? t('groups.membership.title', { name: person.first_name, group: group.name })
      : t('groups.membership.addTitle', { name: person.first_name })
  );

  function failed(error: Error, groupName: string) {
    failure =
      error instanceof ApiError && error.status === 409
        ? t('groups.membership.already', { name: person.first_name, group: groupName })
        : t('people.edit.failed', { reason: errorText(error) });
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    if (editing && link) {
      save.mutate(
        {
          linkId: link.link_id,
          values: { title: role.trim() || null, start_date: from || null, end_date: until || null }
        },
        {
          onSuccess: () => {
            open = false;
            toast(t('groups.membership.saved'), { tone: 'ok' });
          },
          onError: (error) => failed(error, group?.name ?? '')
        }
      );
      return;
    }
    if (!picked) {
      pickError = t('groups.sub.pickMissing');
      return;
    }
    const chosen = picked;
    const name = 'group' in chosen ? chosen.group.name : chosen.newName;
    join.mutate(
      {
        person: person.uuid,
        ...('group' in chosen
          ? { group: chosen.group.uuid }
          : { newGroup: { name: chosen.newName, type: type as GroupType } }),
        title: role.trim() || null,
        start_date: from || null
      },
      {
        onSuccess: () => {
          open = false;
          toast(t('groups.sheet.added', { name: person.first_name, group: name }), { tone: 'ok' });
        },
        onError: (error) => failed(error, name)
      }
    );
  }

  async function removeIt() {
    if (!link || !group) return;
    const params = { name: person.first_name, group: group.name };
    const ok = await confirmDialog({
      title: t('groups.membership.removeConfirm', params),
      text: t('groups.membership.removeText', params),
      confirmLabel: t('groups.membership.removeOk'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { linkId: link.link_id },
      {
        onSuccess: () => {
          open = false;
          toast(t('groups.membership.removed', params), { tone: 'ok' });
        }
      }
    );
  }
</script>

<Sheet
  bind:open
  {title}
  remove={editing
    ? { label: t('groups.membership.remove'), onclick: removeIt, loading: remove.isPending }
    : undefined}
>
  <form id="membership-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    {#if !editing}
      <GroupPicker
        label={t('groups.pick.label')}
        {groups}
        {exclude}
        allowNew
        bind:value={picked}
        error={pickError || undefined}
      />
      {#if picked && 'newName' in picked}
        <Select label={t('groups.membership.newType')} bind:value={type} options={types} />
      {/if}
    {/if}
    <Input
      label={t('groups.membership.role')}
      hint={t('groups.sheet.titleHint')}
      optional
      bind:value={role}
    />
    <FieldRow>
      <DateInput label={t('groups.membership.from')} optional bind:value={from} />
      {#if editing}
        <DateInput label={t('groups.membership.to')} optional bind:value={until} min={from} />
      {/if}
    </FieldRow>
    {#if editing}
      <p class="hint">{t('groups.membership.toHint', { name: person.first_name })}</p>
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="membership-form" loading={pending}>
      {editing ? t('groups.sheet.save') : t('tree.add')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .hint {
    margin-top: calc(-1 * var(--s2));
    color: var(--text-3);
    font-size: var(--t-xs);
  }
</style>
