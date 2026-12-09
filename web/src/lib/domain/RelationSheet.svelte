<!--
  Add a relative, or change or remove a relationship, in a Sheet. Speaks in what the other
  person is to the one you start from («Forelder» for Ella), and turns that into the stored
  direction (relations.ts). A new person can be made from the name typed in the picker, and a
  child can get both parents in one go. The tree and the person page use the same sheet.
  Anyone with «Endre personer» (also «Bare egne») may add; a relationship someone else added
  is shown locked to a user with «Bare egne».
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Unlink from '@lucide/svelte/icons/unlink';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    addRelative,
    relationshipTypesQuery,
    removeRelation,
    updateRelation
  } from '#lib/api/queries/relationships.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toggle from '#lib/ui/Toggle.svelte';
  import PersonPicker from './PersonPicker.svelte';
  import { fullName, type PickPerson, type Picked } from './people.ts';
  import { allowed, deniedText } from './permissions.ts';
  import {
    QUICK,
    type EditRelation,
    changeFor,
    choiceFromKey,
    choiceKey,
    choiceOf,
    choiceOptions,
    rowFor,
    splitName,
    type QuickKind
  } from './relations.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    person,
    kind,
    relation,
    other,
    people,
    partners = [],
    exclude = [],
    onsaved
  }: {
    open: boolean;
    /** The one you start from. */
    person: { uuid: string; first_name: string };
    /** Adding: which kind to start with. */
    kind?: QuickKind;
    /** Changing: the relationship, and who is at its other end. */
    relation?: EditRelation;
    other?: PickPerson;
    /** Who can be picked. */
    people: readonly PickPerson[];
    /** The person's partners: a new child can be theirs too. */
    partners?: readonly PickPerson[];
    /** Not offered in the picker (already linked). */
    exclude?: readonly string[];
    onsaved?: (relative: string) => void;
  } = $props();

  const types = createQuery(() => relationshipTypesQuery());
  const me = createQuery(() => meQuery());
  /**
   * Anyone with «Endre personer», also «Bare egne», may relate two people; a relationship that
   * is there can be changed by whoever added it, or with «Endre personer» for all.
   */
  const mayChange = $derived(
    allowed(me.data?.permissions, 'contacts.edit', relation ? (relation.mine ?? false) : undefined)
  );
  const add = createMutation(() => addRelative);
  const update = createMutation(() => updateRelation);
  const remove = createMutation(() => removeRelation);

  const typeList = $derived(types.data?.types ?? []);
  const options = $derived(
    choiceOptions(typeList).map((o) => ({ value: o.value, label: o.label }))
  );

  let choice = $state('');
  let picked = $state<Picked | null>(null);
  let alsoOf = $state<string[]>([]);
  let failure = $state('');
  let pickError = $state('');

  // Start from the relationship as it is, or the quick kind, each time the sheet opens.
  $effect(() => {
    if (!open) return;
    choice = relation
      ? choiceKey(choiceOf(relation, person.uuid, typeList))
      : choiceKey(QUICK[kind ?? 'parent']);
    picked = null;
    alsoOf = kind === 'child' && partners.length === 1 ? [partners[0].uuid] : [];
    failure = '';
    pickError = '';
  });

  const isChild = $derived(choice === choiceKey(QUICK.child));
  const title = $derived(
    relation
      ? t('people.relation.edit')
      : kind
        ? t(`people.relation.${kind}`)
        : t('people.relation.add')
  );
  const busy = $derived(add.isPending || update.isPending);

  function explain(error: Error): string {
    if (error instanceof ApiError && error.status === 409) return t('people.relation.exists');
    return t('people.edit.failed', { reason: errorText(error) });
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    const c = choiceFromKey(choice);
    if (relation) {
      update.mutate(
        { id: relation.id, ...changeFor(relation, person.uuid, c, typeList) },
        {
          onSuccess: () => {
            open = false;
            onsaved?.(relation.a === person.uuid ? relation.b : relation.a);
          },
          onError: (error) => (failure = explain(error))
        }
      );
      return;
    }
    if (!picked) {
      pickError = t('people.relation.pick');
      return;
    }
    const chosen = picked;
    const parents = isChild ? alsoOf : [];
    add.mutate(
      {
        ...('person' in chosen
          ? { person: chosen.person.uuid }
          : { newPerson: splitName(chosen.newName) }),
        rows: (relative) => [
          rowFor(person.uuid, relative, c),
          ...parents.map((p) => rowFor(p, relative, c))
        ]
      },
      {
        onSuccess: (relative) => {
          open = false;
          const name = 'person' in chosen ? fullName(chosen.person) : chosen.newName;
          toast(t('people.relation.added', { name }), { tone: 'ok' });
          onsaved?.(relative);
        },
        onError: (error) => (failure = explain(error))
      }
    );
  }

  async function unlink() {
    if (!relation || !other) return;
    const ok = await confirmDialog({
      title: t('people.relation.removeConfirm', { a: person.first_name, b: other.first_name }),
      text: t('people.relation.removeText'),
      confirmLabel: t('people.relation.remove'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { id: relation.id },
      {
        onSuccess: () => {
          open = false;
          toast(t('people.relation.removed'), { tone: 'ok' });
        }
      }
    );
  }

  function toggleAlso(uuid: string, on: boolean) {
    alsoOf = on ? [...alsoOf, uuid] : alsoOf.filter((u) => u !== uuid);
  }
</script>

<Sheet
  bind:open
  {title}
  remove={relation && mayChange
    ? {
        label: t('people.relation.remove'),
        icon: Unlink,
        onclick: () => void unlink(),
        loading: remove.isPending
      }
    : undefined}
>
  <form id="relation-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    {#if relation && other}
      <div class="other">
        <Avatar name={fullName(other)} src={mediaUrl(other.avatar)} size="sm" />
        <span>{fullName(other)}</span>
      </div>
      {#if !mayChange}
        <p class="locked">{t('people.relation.notYours')}</p>
      {/if}
    {:else}
      <PersonPicker
        label={t('people.relation.person')}
        hint={t('people.relation.personHint')}
        {people}
        exclude={[person.uuid, ...exclude]}
        bind:value={picked}
        error={pickError || undefined}
      />
    {/if}
    <Select
      label={t('people.relation.kind', { name: person.first_name })}
      bind:value={choice}
      {options}
      disabled={!mayChange}
    />
    {#if !relation && isChild}
      {#each partners as partner (partner.uuid)}
        <Toggle
          label={t('people.relation.alsoChildOf', { name: fullName(partner) })}
          checked={alsoOf.includes(partner.uuid)}
          onchange={(e: Event) =>
            toggleAlso(partner.uuid, (e.currentTarget as HTMLInputElement).checked)}
        />
      {/each}
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button
      variant="primary"
      type="submit"
      form="relation-form"
      loading={busy}
      disabled={!mayChange}
      title={mayChange ? undefined : deniedText()}
    >
      {relation ? t('people.edit.save') : t('tree.add')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .other {
    display: flex;
    align-items: center;
    gap: var(--s3);
    font-weight: 600;
  }

  .locked {
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
