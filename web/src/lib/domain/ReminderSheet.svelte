<!--
  Add or change a reminder about a person in a Sheet: what to remember, the day, and whether
  it comes back every year. An open one can be marked done or deleted. From the ⋯ menu on the
  person page, or the reminder line while one is active. v1's /api/reminders as it is.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import Check from '@lucide/svelte/icons/check';
  import Trash from '@lucide/svelte/icons/trash-2';
  import type { ProfileReminder } from '#contracts';
  import { completeReminder, deleteReminder, saveReminder } from '#lib/api/queries/reminders.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import DateInput from '#lib/ui/DateInput.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';

  let {
    open = $bindable(false),
    person,
    reminder
  }: {
    open: boolean;
    person: { uuid: string; first_name: string };
    /** Missing: a new one. */
    reminder?: ProfileReminder;
  } = $props();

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
    if (!title.trim() || !date) return;
    save.mutate(
      {
        contact: person.uuid,
        id: reminder?.id,
        values: { title: title.trim(), reminder_date: date, is_recurring: yearly }
      },
      {
        onSuccess: () => (open = false),
        onError: (error) => (failure = t('people.edit.failed', { message: error.message }))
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
  description={t('people.reminder.about', { name: person.first_name })}
>
  <form id="reminder-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input
      label={t('people.reminder.what')}
      placeholder={t('reminders.placeholder')}
      bind:value={title}
      error={errors.title}
      required
      autocomplete="off"
      autofocus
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
      <IconButton
        icon={Trash}
        label={t('people.reminder.delete')}
        onclick={drop}
        disabled={remove.isPending}
      />
      <Button icon={Check} onclick={done} loading={complete.isPending}>
        {t('reminders.complete')}
      </Button>
      <span class="grow"></span>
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

  .grow {
    flex: 1;
  }
</style>
