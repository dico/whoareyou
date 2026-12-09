<!--
  Adds someone to a group in a Sheet: pick a person (or type a new name) and, for a member, a
  role («Trener») and when they started. As «Legg til familie» it asks for the child; the parents are added on the
  card afterwards, through RelationSheet.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import { ApiError } from '#lib/api/client.ts';
  import { addMember } from '#lib/api/queries/groups.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import DateInput from '#lib/ui/DateInput.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import PersonPicker from './PersonPicker.svelte';
  import { fullName, type PickPerson, type Picked } from './people.ts';
  import { splitName } from './relations.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    group,
    family = false,
    people,
    exclude = [],
    onsaved
  }: {
    open: boolean;
    group: { uuid: string; name: string };
    /** «Legg til familie»: the person is a child, and there is no role. */
    family?: boolean;
    people: readonly PickPerson[];
    /** Already members. */
    exclude?: readonly string[];
    onsaved?: (uuid: string) => void;
  } = $props();

  const add = createMutation(() => addMember);

  let picked = $state<Picked | null>(null);
  let role = $state('');
  let from = $state('');
  let pickError = $state('');
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    picked = null;
    role = '';
    from = '';
    pickError = '';
    failure = '';
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    if (!picked) {
      pickError = t('people.relation.pick');
      return;
    }
    const chosen = picked;
    const name = 'person' in chosen ? fullName(chosen.person) : chosen.newName;
    add.mutate(
      {
        group: group.uuid,
        ...('person' in chosen
          ? { person: chosen.person.uuid }
          : { newPerson: splitName(chosen.newName) }),
        title: family ? null : role.trim() || null,
        start_date: family ? null : from || null
      },
      {
        onSuccess: (uuid) => {
          open = false;
          toast(t('groups.sheet.added', { name, group: group.name }), { tone: 'ok' });
          onsaved?.(uuid);
        },
        onError: (error) => {
          failure =
            error instanceof ApiError && error.status === 409
              ? t('groups.sheet.already', { name })
              : t('people.edit.failed', { reason: errorText(error) });
        }
      }
    );
  }
</script>

<Sheet
  bind:open
  title={family
    ? t('groups.sheet.familyTitle', { name: group.name })
    : t('groups.sheet.memberTitle', { name: group.name })}
>
  <form id="member-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <PersonPicker
      label={family ? t('groups.sheet.child') : t('groups.sheet.member')}
      hint={family ? t('groups.sheet.familyHint') : undefined}
      {people}
      {exclude}
      bind:value={picked}
      error={pickError || undefined}
    />
    {#if !family}
      <Input
        label={t('groups.sheet.title')}
        hint={t('groups.sheet.titleHint')}
        optional
        bind:value={role}
      />
      <DateInput label={t('groups.membership.from')} optional bind:value={from} />
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="member-form" loading={add.isPending}>
      {t('tree.add')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
