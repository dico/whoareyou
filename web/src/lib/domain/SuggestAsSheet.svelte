<!--
  Opprydding, Familie: «Legg til som …». The link a suggestion found, added as another kind
  than the one suggested: a partner's child who is a stepchild, not a child. Any relationship
  type can be chosen (the family ones first), and the sentence below says what will be saved.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import type { CleanupPerson } from '#contracts';
  import { relationshipTypesQuery } from '#lib/api/queries/relationships.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { relationSentence } from './cleanup.ts';
  import { fullName } from './people.ts';
  import { choiceFromKey, choiceOptions, type RelationChoice } from './relations.ts';

  let {
    open = $bindable(false),
    suggestion,
    onadd
  }: {
    open: boolean;
    suggestion: { contact1: CleanupPerson; contact2: CleanupPerson; suggested_type: string } | null;
    /** «contact1 is contact2's choice», and the word for it. */
    onadd: (choice: RelationChoice, word: string) => void;
  } = $props();

  const types = createQuery(() => ({ ...relationshipTypesQuery(), enabled: open }));
  const options = $derived(choiceOptions(types.data?.types ?? []));

  let choice = $state('');
  // Starts at the kind suggested, each time it opens.
  $effect(() => {
    if (open && suggestion) choice = suggestion.suggested_type;
  });

  /** The type's name, or its inverse's: the word in «A er … til B». */
  const word = $derived.by(() => {
    const picked = choiceFromKey(choice);
    const type = types.data?.types.find((x) => x.name === picked.type);
    return picked.inverse && type ? type.inverse_name : picked.type;
  });

  function add() {
    if (!choice) return;
    onadd(choiceFromKey(choice), word);
    open = false;
  }
</script>

<Sheet bind:open title={t('cleanup.family.addAsTitle')}>
  {#if suggestion}
    <form
      id="suggest-as"
      class="form"
      onsubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <Select
        label={t('cleanup.family.asLabel', {
          a: fullName(suggestion.contact1),
          b: fullName(suggestion.contact2)
        })}
        bind:value={choice}
        options={options.length ? options : [{ value: choice, label: '…' }]}
        disabled={!options.length}
      />
      {#if choice && options.length}
        <p class="sentence">{relationSentence(suggestion.contact1, word, suggestion.contact2)}</p>
      {/if}
    </form>
  {/if}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="suggest-as" disabled={!options.length}>
      {t('cleanup.family.add')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s3);
  }

  .sentence {
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
