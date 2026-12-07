<!--
  Add or change a date of the group's own («Juleavslutning», «Foreldremøte»), in a Sheet:
  what, the day, maybe a time, and where or what to bring. The group page shows it under
  «Kommer» and in «Hendelser» (lib/domain/group-dates.ts).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import Clock from '@lucide/svelte/icons/clock';
  import Trash from '@lucide/svelte/icons/trash-2';
  import type { GroupDate } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { deleteGroupDate, saveGroupDate } from '#lib/api/queries/groups.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import DateInput from '#lib/ui/DateInput.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  let {
    open = $bindable(false),
    group,
    event = null
  }: {
    open: boolean;
    /** The group's uuid. */
    group: string;
    /** Missing: a new date. */
    event?: GroupDate | null;
  } = $props();

  const save = createMutation(() => saveGroupDate);
  const remove = createMutation(() => deleteGroupDate);

  let title = $state('');
  let day = $state('');
  let time = $state('');
  let note = $state('');
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect.pre(() => {
    if (open) untrack(reset);
  });

  function reset() {
    title = event?.title ?? '';
    day = event?.date ?? '';
    time = event?.time ?? '';
    note = event?.note ?? '';
    errors = {};
    failure = '';
  }

  function submit(submitEvent: SubmitEvent) {
    submitEvent.preventDefault();
    errors = {};
    failure = '';
    if (!title.trim()) errors.title = t('groupDates.needTitle');
    if (!day) errors.date = t('groupDates.needDate');
    if (Object.keys(errors).length) return;
    save.mutate(
      {
        group,
        id: event?.id,
        values: { title: title.trim(), date: day, time: time || null, note: note.trim() || null }
      },
      {
        onSuccess: () => {
          open = false;
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fields) errors = { ...error.fields };
          else failure = t('ui.failed', { message: error.message });
        }
      }
    );
  }

  async function drop() {
    if (!event) return;
    const { id, title: name } = event;
    const ok = await confirmDialog({
      title: t('groupDates.deleteConfirm', { title: name }),
      text: t('groupDates.deleteText'),
      confirmLabel: t('groupDates.deleteOk'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { id },
      {
        onSuccess: () => {
          open = false;
          toast(t('groupDates.deleted', { title: name }), { tone: 'ok' });
        }
      }
    );
  }
</script>

<Sheet bind:open title={event ? t('groupDates.edit') : t('groupDates.new')}>
  <form id="group-date-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input
      label={t('groupDates.title')}
      hint={t('groupDates.titleHint')}
      bind:value={title}
      error={errors.title}
      required
    />
    <div class="when">
      <DateInput label={t('groupDates.date')} bind:value={day} error={errors.date} required />
      <Input
        type="time"
        label={t('groupDates.time')}
        icon={Clock}
        bind:value={time}
        error={errors.time}
        optional
      />
    </div>
    <Input label={t('groupDates.note')} bind:value={note} error={errors.note} optional />
    {#if event}
      <div class="danger">
        <Button variant="ghost" icon={Trash} onclick={drop} loading={remove.isPending}>
          {t('groupDates.delete')}
        </Button>
      </div>
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="group-date-form" loading={save.isPending}>
      {t('groupDates.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .when {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    align-items: start;
    gap: var(--s3);
  }

  .danger {
    display: flex;
  }
</style>
