<!--
  A person's own fields in a Sheet: name, birthday (day and month without a year is fine),
  when they died, how you met, a note, and who sees them. Makes a new person when there is no
  `person`. The person page and the tree use the same sheet.
-->
<script lang="ts" module>
  /** What the sheet edits; the person page's profile and the tree both have it. */
  export type EditablePerson = {
    uuid: string;
    first_name: string;
    last_name: string | null;
    nickname: string | null;
    birth_day: number | null;
    birth_month: number | null;
    birth_year: number | null;
    deceased_date: string | null;
    how_we_met: string | null;
    notes: string | null;
    visibility: 'shared' | 'family' | 'private';
    is_sensitive: boolean;
  };
</script>

<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import type { ContactPatch } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { savePerson } from '#lib/api/queries/contacts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import DateInput from '#lib/ui/DateInput.svelte';
  import { monthNames } from '#lib/ui/format.ts';
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { fullName } from './people.ts';

  let {
    open = $bindable(false),
    person,
    onsaved
  }: {
    open: boolean;
    /** Missing: a new person. */
    person?: EditablePerson;
    onsaved?: (uuid: string) => void;
  } = $props();

  const save = createMutation(() => savePerson);

  let first = $state('');
  let last = $state('');
  let nickname = $state('');
  let day = $state('');
  let month = $state(0);
  let year = $state('');
  let deceased = $state('');
  let howWeMet = $state('');
  let notes = $state('');
  let visibility = $state<'shared' | 'private'>('shared');
  let sensitive = $state(false);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  // Fill the form each time the sheet opens, from the person as they are now.
  $effect(() => {
    if (!open) return;
    first = person?.first_name ?? '';
    last = person?.last_name ?? '';
    nickname = person?.nickname ?? '';
    day = person?.birth_day ? String(person.birth_day) : '';
    month = person?.birth_month ?? 0;
    year = person?.birth_year ? String(person.birth_year) : '';
    deceased = person?.deceased_date ? localDate(person.deceased_date) : '';
    howWeMet = person?.how_we_met ?? '';
    notes = person?.notes ?? '';
    visibility = person?.visibility === 'private' ? 'private' : 'shared';
    sensitive = person?.is_sensitive ?? false;
    errors = {};
    failure = '';
  });

  /** A DATE column arrives as an ISO time; the form wants the calendar day here. */
  function localDate(iso: string): string {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  const months = $derived([
    { value: 0, label: t('people.edit.noMonth') },
    ...monthNames().map((label, i) => ({ value: i + 1, label }))
  ]);

  const numberOrNull = (text: string) => (text.trim() ? Number(text) : null);

  function values(): ContactPatch {
    return {
      first_name: first,
      last_name: last || null,
      nickname: nickname || null,
      birth_day: numberOrNull(day),
      birth_month: month || null,
      birth_year: numberOrNull(year),
      deceased_date: deceased || null,
      how_we_met: howWeMet || null,
      notes: notes || null,
      // 'family' is kept as it is: v1 treats it like shared
      visibility:
        visibility === 'shared' && person?.visibility === 'family' ? 'family' : visibility,
      is_sensitive: sensitive
    };
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    save.mutate(
      { uuid: person?.uuid, values: values() },
      {
        onSuccess: (uuid) => {
          open = false;
          toast(t('people.edit.saved'), { tone: 'ok' });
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

<Sheet
  bind:open
  title={person ? t('people.edit.title', { name: fullName(person) }) : t('people.edit.newTitle')}
>
  <form id="person-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <div class="pair">
      <Input
        label={t('people.edit.firstName')}
        bind:value={first}
        error={errors.first_name}
        required
        autocomplete="off"
        autofocus={!person}
      />
      <Input
        label={t('people.edit.lastName')}
        bind:value={last}
        error={errors.last_name}
        autocomplete="off"
      />
    </div>
    <Input
      label={t('people.edit.nickname')}
      bind:value={nickname}
      error={errors.nickname}
      optional
      autocomplete="off"
    />
    <fieldset class="birthday">
      <legend>{t('people.edit.birthday')}</legend>
      <Input
        label={t('people.edit.day')}
        bind:value={day}
        error={errors.birth_day}
        inputmode="numeric"
        maxlength={2}
      />
      <Select
        label={t('people.edit.month')}
        bind:value={month}
        options={months}
        error={errors.birth_month}
      />
      <Input
        label={t('people.edit.year')}
        bind:value={year}
        error={errors.birth_year}
        inputmode="numeric"
        maxlength={4}
      />
    </fieldset>
    <DateInput
      label={t('people.edit.deceased')}
      bind:value={deceased}
      hint={t('people.edit.deceasedHint')}
      error={errors.deceased_date}
      optional
    />
    <Textarea
      label={t('people.edit.howWeMet')}
      bind:value={howWeMet}
      error={errors.how_we_met}
      optional
    />
    <Textarea label={t('people.edit.notes')} bind:value={notes} error={errors.notes} optional />
    <Select
      label={t('people.edit.visibility')}
      bind:value={visibility}
      options={[
        { value: 'shared', label: t('people.edit.visShared') },
        { value: 'private', label: t('people.edit.visPrivate') }
      ]}
    />
    <Toggle
      label={t('people.edit.sensitive')}
      hint={t('people.edit.sensitiveHint')}
      bind:checked={sensitive}
    />
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="person-form" loading={save.isPending}>
      {t('people.edit.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--s3);
  }

  .birthday {
    display: grid;
    grid-template-columns: 1fr 2fr 1.4fr;
    gap: var(--s3);
    margin: 0;
    padding: 0;
    border: 0;
  }

  .birthday legend {
    margin-bottom: var(--s2);
    padding: 0;
    color: var(--text);
    font-size: var(--t-sm);
    font-weight: 600;
  }

  @media (width <= 479px) {
    .pair {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
