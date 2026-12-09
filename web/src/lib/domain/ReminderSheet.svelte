<!--
  Add or change a reminder about a person in a Sheet: what to remember, the day, and whether
  it comes back every year. An open one can be marked done or deleted. From the ⋯ menu on the
  person page, or the reminder line while one is active. v1's /api/reminders as it is.
  Without `person` (the + sheet, QuickAdd) it asks who it is about first, and can make a new
  person from the name.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Check from '@lucide/svelte/icons/check';
  import type { ProfileReminder } from '#contracts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { completeReminder, deleteReminder, saveReminder } from '#lib/api/queries/reminders.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import DateInput from '#lib/ui/DateInput.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import type { PickPerson, Picked } from './people.ts';
  import PersonPicker from './PersonPicker.svelte';
  import { aboutPicked, type About } from './picked.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    person,
    reminder,
    start = null,
    onsaved
  }: {
    open: boolean;
    /** Whose page it is on. Missing: asked for in the sheet (the + sheet). */
    person?: { uuid: string; first_name: string };
    /** Missing: a new one. */
    reminder?: ProfileReminder;
    /** Without `person`: who is picked when it opens (the person page you are on). */
    start?: PickPerson | null;
    /** After a save: whose it is, and their first name. */
    onsaved?: (uuid: string, firstName: string) => void;
  } = $props();

  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open && !person }));
  let who = $state<Picked | null>(null);

  const save = createMutation(() => saveReminder);
  const complete = createMutation(() => completeReminder);
  const remove = createMutation(() => deleteReminder);

  let title = $state('');
  let date = $state<string | null>(null);
  let yearly = $state(false);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    untrack(() => {
      title = reminder?.title ?? '';
      date = reminder?.next_date ?? null;
      yearly = reminder?.is_recurring ?? false;
      who = start ? { person: start } : null;
      errors = {};
      failure = '';
    });
  });

  function submit(e: SubmitEvent) {
    e.preventDefault();
    errors = {};
    failure = '';
    if (!title.trim()) errors.title = t('people.reminder.titleMissing');
    if (!date) errors.reminder_date = t('people.life.dateMissing');
    if (!person && !who) errors.who = t('quickAdd.whoMissing');
    const about: About | null = person
      ? { contact: person.uuid, first: person.first_name }
      : who && aboutPicked(who);
    if (Object.keys(errors).length || !date || !about) return;
    save.mutate(
      {
        contact: about.contact,
        newPerson: about.newPerson,
        id: reminder?.id,
        values: { title: title.trim(), reminder_date: date, is_recurring: yearly }
      },
      {
        onSuccess: (uuid) => {
          open = false;
          onsaved?.(uuid, about.first);
        },
        onError: (error) => (failure = t('people.edit.failed', { reason: errorText(error) }))
      }
    );
  }

  function done() {
    if (reminder) complete.mutate({ id: reminder.id }, { onSuccess: () => (open = false) });
  }

  async function drop() {
    if (!reminder) return;
    const ok = await confirmDialog({
      title: t('people.reminder.deleteConfirm'),
      confirmLabel: t('people.edit.remove'),
      danger: true
    });
    if (ok) remove.mutate({ id: reminder.id }, { onSuccess: () => (open = false) });
  }
</script>

<Sheet
  bind:open
  title={reminder ? t('people.reminder.edit') : t('people.reminder.add')}
  description={person ? t('people.reminder.about', { name: person.first_name }) : undefined}
  remove={reminder
    ? { label: t('people.reminder.delete'), onclick: () => void drop(), loading: remove.isPending }
    : undefined}
>
  <form id="reminder-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    {#if !person}
      <PersonPicker
        label={t('quickAdd.who')}
        people={directory.data?.people ?? []}
        bind:value={who}
        error={errors.who}
      />
    {/if}
    <Input
      label={t('people.reminder.what')}
      placeholder={t('reminders.placeholder')}
      bind:value={title}
      error={errors.title}
      required
      autocomplete="off"
      autofocus={Boolean(person || start)}
    />
    <DateInput
      label={t('lifeEvents.date')}
      bind:value={date}
      error={errors.reminder_date}
      required
    />
    <Toggle label={t('people.reminder.yearly')} bind:checked={yearly} />
  </form>
  {#snippet footer()}
    {#if reminder}
      <Button icon={Check} onclick={done} loading={complete.isPending}>
        {t('reminders.complete')}
      </Button>
    {:else}
      <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    {/if}
    <Button variant="primary" type="submit" form="reminder-form" loading={save.isPending}>
      {t('people.edit.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
