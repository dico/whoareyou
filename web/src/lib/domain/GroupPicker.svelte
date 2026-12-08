<!--
  Pick a group by name (built on Combobox), from the list it is given (the group directory), so
  it is instant. Each match shows its logo or kind and where it sits («Haukås skole › 3B»).
  With `allowNew` what was typed can become a new group («Ny gruppe «Fosen IKT»»). Once picked
  it shows the group with a way to undo, as PersonPicker does with a person.
  Used for a group's parent (GroupSheet), «Flytt hit en gruppe» (SubgroupSheet), «Legg til i
  gruppe» on a person's page (MembershipSheet) and «Flytt til en gruppe» for a post
  (PostMoveSheet).
-->
<script lang="ts">
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import type { GroupSummary } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Combobox from '#lib/ui/Combobox.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import { groupIcon, typeLabel, type PickedGroup } from './groups.ts';
  import { fold } from './people.ts';

  let {
    label,
    groups,
    exclude = [],
    allowNew = false,
    value = $bindable(null),
    placeholder,
    hint,
    error
  }: {
    label: string;
    groups: readonly GroupSummary[];
    /** Not offered: the group itself and those under it, or those the person is already in. */
    exclude?: readonly string[];
    allowNew?: boolean;
    value?: PickedGroup | null;
    placeholder?: string;
    hint?: string;
    error?: string;
  } = $props();

  const MAX = 8;
  let query = $state('');

  type Option = { kind: 'group'; group: GroupSummary } | { kind: 'new'; name: string };

  const options = $derived.by((): Option[] => {
    const q = fold(query.trim());
    if (!q) return [];
    const words = q.split(/\s+/);
    const skip = new Set(exclude);
    const scored: { group: GroupSummary; score: number }[] = [];
    for (const group of groups) {
      if (skip.has(group.uuid)) continue;
      const name = fold(group.name);
      const all = fold([group.name, ...group.path].join(' '));
      if (!words.every((w) => all.includes(w))) continue;
      scored.push({ group, score: name.startsWith(q) ? 0 : name.includes(q) ? 1 : 2 });
    }
    scored.sort((a, b) => a.score - b.score || a.group.name.localeCompare(b.group.name, 'nb'));
    const found: Option[] = scored.slice(0, MAX).map(({ group }) => ({ kind: 'group', group }));
    const exact = scored.some(({ group }) => fold(group.name) === q);
    return allowNew && !exact ? [...found, { kind: 'new', name: query.trim() }] : found;
  });

  const keyOf = (o: Option) => (o.kind === 'group' ? o.group.uuid : '+new');
  const textOf = (o: Option) =>
    o.kind === 'group' ? o.group.name : t('groups.pick.new', { name: o.name });
  const whereOf = (g: GroupSummary) =>
    [g.path.join(' › '), typeLabel(g.type)].filter(Boolean).join(' · ');

  function pick(o: Option) {
    value = o.kind === 'group' ? { group: o.group } : { newName: o.name };
    query = '';
  }
</script>

{#if value}
  <div class="picked">
    <span class="label">{label}</span>
    <div class="chosen">
      {#if 'group' in value}
        <IconTile icon={groupIcon(value.group.type)} src={mediaUrl(value.group.logo)} size="sm" />
        <span class="text">
          <span class="name">{value.group.name}</span>
          <span class="where">{whereOf(value.group)}</span>
        </span>
      {:else}
        <IconTile icon={Plus} size="sm" />
        <span class="text">
          <span class="name">{t('groups.pick.new', { name: value.newName })}</span>
        </span>
      {/if}
      <IconButton icon={X} label={t('ui.clear')} size="sm" onclick={() => (value = null)} />
    </div>
    {#if hint}<span class="hint">{hint}</span>{/if}
  </div>
{:else}
  <Combobox
    {label}
    bind:query
    items={options}
    key={keyOf}
    text={textOf}
    onselect={pick}
    placeholder={placeholder ?? t('groups.searchGroups')}
    {hint}
    {error}
  >
    {#snippet item(o: Option)}
      {#if o.kind === 'group'}
        <IconTile icon={groupIcon(o.group.type)} src={mediaUrl(o.group.logo)} size="sm" />
        <span class="text">
          <span>{o.group.name}</span>
          <span class="where">{whereOf(o.group)}</span>
        </span>
      {:else}
        <IconTile icon={Plus} size="sm" />
        <span class="text">{textOf(o)}</span>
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

  .text {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    font-weight: 550;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .where,
  .hint {
    overflow: hidden;
    color: var(--text-3);
    font-size: var(--t-xs);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
</style>
