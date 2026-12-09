<!--
  A person's labels and interests in a Sheet: every label in the family as a chip, tinted when
  the person has it; a press gives it or takes it away. A new one is typed and Enter makes it
  and gives it to them. From «Merkelapper» in «Om» or the ⋯ menu.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Check from '@lucide/svelte/icons/check';
  import Plus from '@lucide/svelte/icons/plus';
  import type { ProfileLabel } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import {
    addNewLabel,
    addToLabel,
    labelsQuery,
    removeFromLabel
  } from '#lib/api/queries/labels.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    person,
    current
  }: {
    open: boolean;
    person: { uuid: string; first_name: string };
    /** The labels they have now (the profile). */
    current: readonly ProfileLabel[];
  } = $props();

  const all = createQuery(() => ({ ...labelsQuery(), enabled: open }));
  const add = createMutation(() => addToLabel);
  const remove = createMutation(() => removeFromLabel);
  const create = createMutation(() => addNewLabel);

  type Category = 'group' | 'interest';
  const has = (id: number) => current.some((l) => l.id === id);
  const inCategory = (category: Category) =>
    (all.data?.labels ?? []).filter(
      (l) => (l.category === 'interest') === (category === 'interest')
    );

  let names = $state<Record<Category, string>>({ group: '', interest: '' });
  let errors = $state<Record<Category, string>>({ group: '', interest: '' });

  function toggle(id: number) {
    if (has(id)) remove.mutate({ id, contacts: [person.uuid] });
    else add.mutate({ id, contact: person.uuid });
  }

  function make(category: Category) {
    const name = names[category].trim();
    errors[category] = '';
    if (!name) return;
    const existing = (all.data?.labels ?? []).find(
      (l) => l.name.toLocaleLowerCase() === name.toLocaleLowerCase()
    );
    if (existing) {
      if (!has(existing.id)) add.mutate({ id: existing.id, contact: person.uuid });
      names[category] = '';
      return;
    }
    create.mutate(
      { name, category, contact: person.uuid },
      {
        onSuccess: () => (names[category] = ''),
        onError: (error) =>
          (errors[category] =
            error instanceof ApiError && error.status === 409
              ? t('labels.exists')
              : t('people.edit.failed', { reason: errorText(error) }))
      }
    );
  }

  function onkeydown(category: Category) {
    return (event: KeyboardEvent) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        make(category);
      }
    };
  }

  const sections: { category: Category; title: string; placeholder: string }[] = $derived([
    {
      category: 'group',
      title: t('labels.title'),
      placeholder: t('labels.newLabel')
    },
    {
      category: 'interest',
      title: t('people.about.likes'),
      placeholder: t('interests.newInterest')
    }
  ]);
</script>

<Sheet
  bind:open
  title={t('people.labels.title', { name: person.first_name })}
  description={t('people.labels.text')}
>
  <div class="sections">
    {#each sections as section (section.category)}
      <fieldset>
        <legend>{section.title}</legend>
        <div class="chips">
          {#each inCategory(section.category) as label (label.id)}
            <Chip
              label={label.name}
              icon={has(label.id) ? Check : undefined}
              active={has(label.id)}
              aria-pressed={has(label.id)}
              onclick={() => toggle(label.id)}
            />
          {/each}
        </div>
        <Input
          label={section.placeholder}
          hideLabel
          icon={Plus}
          placeholder={section.placeholder}
          bind:value={names[section.category]}
          error={errors[section.category] || undefined}
          autocomplete="off"
          enterkeyhint="done"
          onkeydown={onkeydown(section.category)}
        />
      </fieldset>
    {/each}
  </div>
  {#snippet footer()}
    <Button variant="primary" onclick={() => (open = false)}>{t('people.edit.done')}</Button>
  {/snippet}
</Sheet>

<style>
  .sections {
    display: grid;
    gap: var(--s5);
  }

  fieldset {
    display: grid;
    gap: var(--s3);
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
