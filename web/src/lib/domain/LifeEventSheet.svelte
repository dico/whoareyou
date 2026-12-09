<!--
  Add, change or delete a life event (married, moved, a new job …) in a Sheet: the kind, the
  date, a few words, others it is about, and whether to be reminded every year. From the ⋯
  menu on a person page, or a milestone in their timeline. v1's /api/life-events as it is.
  Without `person` (the + sheet, QuickAdd) it asks who it is about first, and can make a new
  person from the name.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { ProfileLifeEvent } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import {
    deleteLifeEvent,
    lifeEventTypesQuery,
    saveLifeEvent
  } from '#lib/api/queries/life-events.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import DateInput from '#lib/ui/DateInput.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { lifeEventIcon, lifeEventTone, lifeEventType } from './life.ts';
  import { fullName, type PickPerson, type Picked } from './people.ts';
  import PersonPicker from './PersonPicker.svelte';
  import { aboutPicked, type About } from './picked.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    person,
    event,
    start = null,
    onsaved
  }: {
    open: boolean;
    /** Whose page it is on: a new event is theirs. Missing: asked for (the + sheet). */
    person?: { uuid: string; first_name?: string };
    /** Missing: a new one. */
    event?: ProfileLifeEvent;
    /** Without `person`: who is picked when it opens (the person page you are on). */
    start?: PickPerson | null;
    /** After a save: whose it is, and their first name. */
    onsaved?: (uuid: string, firstName: string) => void;
  } = $props();

  let who = $state<Picked | null>(null);
  /** Whose it is: the page's person, or the one picked. */
  const mainUuid = $derived(person?.uuid ?? (who && 'person' in who ? who.person.uuid : null));

  const types = createQuery(() => lifeEventTypesQuery());
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open }));
  const save = createMutation(() => saveLifeEvent);
  const remove = createMutation(() => deleteLifeEvent);

  let typeId = $state(0);
  let date = $state<string | null>(null);
  let description = $state('');
  let annually = $state(false);
  let others = $state<PickPerson[]>([]);
  let adding = $state<Picked | null>(null);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  const typeList = $derived(types.data?.types ?? []);

  $effect(() => {
    if (!open) return;
    untrack(() => {
      typeId = typeList.find((ty) => ty.name === event?.type)?.id ?? 0;
      date = event?.date ?? null;
      description = event?.description ?? '';
      annually = event?.remind_annually ?? false;
      others = event?.people.map((p) => ({ ...p, avatar: null })) ?? [];
      who = start ? { person: start } : null;
      errors = {};
      failure = '';
    });
  });

  // The kinds arrive after the sheet opens the first time.
  $effect(() => {
    if (open && !typeId && event && typeList.length) {
      typeId = typeList.find((ty) => ty.name === event.type)?.id ?? 0;
    }
  });

  $effect(() => {
    if (!adding) return;
    const picked = adding;
    adding = null;
    if (!('person' in picked)) return;
    const p = picked.person;
    if (!others.some((o) => o.uuid === p.uuid)) others = [...others, p];
  });

  function submit(e: SubmitEvent) {
    e.preventDefault();
    errors = {};
    failure = '';
    if (!typeId) errors.event_type_id = t('lifeEvents.chooseType');
    if (!date) errors.event_date = t('people.life.dateMissing');
    if (!person && !who) errors.who = t('quickAdd.whoMissing');
    const about: About | null = person
      ? { contact: person.uuid, first: person.first_name ?? '' }
      : who && aboutPicked(who);
    if (!typeId || !date || !about) return;
    save.mutate(
      {
        contact: about.contact,
        newPerson: about.newPerson,
        uuid: event?.uuid,
        values: {
          event_type_id: typeId,
          event_date: date,
          description: description.trim() || null,
          remind_annually: annually,
          linked_contact_uuids: others.map((o) => o.uuid)
        }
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

  async function drop() {
    if (!event) return;
    const ok = await confirmDialog({
      title: t('people.life.deleteConfirm'),
      confirmLabel: t('people.edit.remove'),
      danger: true
    });
    if (ok) remove.mutate({ uuid: event.uuid }, { onSuccess: () => (open = false) });
  }
</script>

<Sheet
  bind:open
  title={event ? t('people.life.edit') : t('lifeEvents.add')}
  remove={event
    ? { label: t('people.edit.remove'), onclick: () => void drop(), loading: remove.isPending }
    : undefined}
>
  <form id="life-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    {#if !person}
      <PersonPicker
        label={t('quickAdd.who')}
        people={directory.data?.people ?? []}
        bind:value={who}
        error={errors.who}
      />
    {/if}
    <!-- The kinds as a grid of coloured icons, one tap each (as v1). -->
    <fieldset class="kinds">
      <legend>{t('lifeEvents.eventType')}</legend>
      <div class="kind-grid">
        {#each typeList as ty (ty.id)}
          <label class="kind" class:on={typeId === ty.id}>
            <input type="radio" name="life-kind" value={ty.id} bind:group={typeId} />
            <IconTile icon={lifeEventIcon(ty.name)} tone={lifeEventTone(ty.name)} size="sm" />
            <span>{lifeEventType(ty.name)}</span>
          </label>
        {/each}
      </div>
      {#if errors.event_type_id}<p class="err">{errors.event_type_id}</p>{/if}
    </fieldset>
    <DateInput label={t('lifeEvents.date')} bind:value={date} error={errors.event_date} required />
    <Input
      label={t('people.life.description')}
      bind:value={description}
      optional
      autocomplete="off"
    />
    <fieldset class="people">
      <legend>{t('lifeEvents.linkedContacts')}</legend>
      {#if others.length}
        <div class="chips">
          {#each others as o (o.uuid)}
            <Chip
              label={fullName(o)}
              avatar={{ name: fullName(o), src: mediaUrl(o.avatar) }}
              onremove={() => (others = others.filter((x) => x.uuid !== o.uuid))}
            />
          {/each}
        </div>
      {/if}
      <PersonPicker
        label={t('lifeEvents.linkContact')}
        people={directory.data?.people ?? []}
        exclude={[...(mainUuid ? [mainUuid] : []), ...others.map((o) => o.uuid)]}
        allowNew={false}
        bind:value={adding}
      />
    </fieldset>
    <Toggle label={t('lifeEvents.remindAnnually')} bind:checked={annually} />
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="life-form" loading={save.isPending}>
      {t('people.edit.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .kinds {
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .kind-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
    gap: var(--s2);
  }

  .kind {
    position: relative;
    display: grid;
    justify-items: center;
    gap: var(--s1);
    padding: var(--s3) var(--s2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    font-size: var(--t-sm);
    text-align: center;
    cursor: pointer;
    transition:
      background var(--fast),
      border-color var(--fast);
  }

  .kind:hover {
    background: var(--surface-hover);
  }

  .kind.on {
    border-color: var(--primary);
    background: var(--primary-subtle);
    font-weight: 600;
  }

  .kind:has(input:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .kind input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .err {
    margin: var(--s1) 0 0;
    color: var(--bad);
    font-size: var(--t-sm);
  }

  .people {
    display: grid;
    gap: var(--s2);
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: var(--s2);
    padding: 0;
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
</style>
