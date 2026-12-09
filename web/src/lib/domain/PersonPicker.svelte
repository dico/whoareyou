<!--
  Pick a person by name (built on Combobox), or make a new one from what was typed. Searches
  the list it is given, so it is instant; once picked it shows the person with a way to undo.
-->
<script lang="ts">
  import type { PickPerson, Picked } from './people.ts';
  import X from '@lucide/svelte/icons/x';
  import UserPlus from '@lucide/svelte/icons/user-plus';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Combobox from '#lib/ui/Combobox.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import { fold, fullName } from './people.ts';

  let {
    label,
    people,
    exclude = [],
    allowNew = true,
    value = $bindable(null),
    hint,
    error,
    autofocus = false
  }: {
    label: string;
    people: readonly PickPerson[];
    /** Not offered (the person you start from, those already linked). */
    exclude?: readonly string[];
    allowNew?: boolean;
    value?: Picked | null;
    hint?: string;
    error?: string;
    /** The sheet starts here (Combobox). */
    autofocus?: boolean;
  } = $props();

  const MAX = 8;
  let query = $state('');

  type Option = { kind: 'person'; person: PickPerson } | { kind: 'new'; name: string };

  const options = $derived.by((): Option[] => {
    const q = fold(query.trim());
    if (!q) return [];
    const words = q.split(/\s+/);
    const skip = new Set(exclude);
    const scored: { person: PickPerson; score: number }[] = [];
    for (const person of people) {
      if (skip.has(person.uuid)) continue;
      const name = fold(fullName(person));
      if (!words.every((w) => name.includes(w))) continue;
      scored.push({ person, score: name.startsWith(q) ? 0 : 1 });
    }
    scored.sort(
      (a, b) => a.score - b.score || fullName(a.person).localeCompare(fullName(b.person), 'nb')
    );
    const found: Option[] = scored.slice(0, MAX).map(({ person }) => ({ kind: 'person', person }));
    return allowNew ? [...found, { kind: 'new', name: query.trim() }] : found;
  });

  const keyOf = (o: Option) => (o.kind === 'person' ? o.person.uuid : '+new');
  const textOf = (o: Option) =>
    o.kind === 'person' ? fullName(o.person) : t('people.relation.newPerson', { name: o.name });

  function pick(o: Option) {
    value = o.kind === 'person' ? { person: o.person } : { newName: o.name };
    query = '';
  }
</script>

{#if value}
  <div class="picked">
    <span class="label">{label}</span>
    <div class="chosen">
      {#if 'person' in value}
        <Avatar name={fullName(value.person)} src={mediaUrl(value.person.avatar)} size="sm" />
        <span class="name">{fullName(value.person)}</span>
      {:else}
        <span class="new"><UserPlus /></span>
        <span class="name">{t('people.relation.newPerson', { name: value.newName })}</span>
      {/if}
      <IconButton icon={X} label={t('ui.clear')} size="sm" onclick={() => (value = null)} />
    </div>
  </div>
{:else}
  <Combobox
    {label}
    bind:query
    items={options}
    key={keyOf}
    text={textOf}
    onselect={pick}
    {hint}
    {error}
    {autofocus}
  >
    {#snippet item(o: Option)}
      {#if o.kind === 'person'}
        <Avatar name={fullName(o.person)} src={mediaUrl(o.person.avatar)} size="sm" />
        <span class="option-text">
          <span>{fullName(o.person)}</span>
          {#if o.person.sub}<span class="sub">{o.person.sub}</span>{/if}
        </span>
      {:else}
        <span class="new"><UserPlus /></span>
        <span class="option-text">{textOf(o)}</span>
      {/if}
    {/snippet}
  </Combobox>
{/if}

<style>
  .picked {
    display: grid;
    gap: var(--s2);
  }

  .label {
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .chosen {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--control-h);
    padding: var(--s1) var(--s1) var(--s1) var(--s2);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .new {
    display: grid;
    place-items: center;
    width: var(--control-h-sm);
    height: var(--control-h-sm);
    border-radius: var(--radius-full);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .new :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .option-text {
    display: grid;
    min-width: 0;
  }

  .sub {
    color: var(--text-3);
    font-size: var(--t-xs);
  }
</style>
