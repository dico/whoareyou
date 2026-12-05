<!--
  The family card on a person page: the closest (partner, parents, children, siblings) as
  faces with what they are, the rest counted by kind («Besteforeldre: Aud, Leif og Tor»), so
  a big family stays short. Design: _design/a-oversikt/02-person.html "Familie".
-->
<script lang="ts">
  import type { ProfileRelation } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { hasMessage, t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import AvatarStack from '#lib/ui/AvatarStack.svelte';
  import { formatList } from '#lib/ui/format.ts';
  import List from '#lib/ui/List.svelte';
  import Row from '#lib/ui/Row.svelte';
  import { fullName, relationLabel } from './people.ts';

  let {
    relations,
    hrefFor
  }: {
    /** Family relationships, `type` being what each person is to the one on the page. */
    relations: readonly ProfileRelation[];
    hrefFor: (uuid: string) => string;
  } = $props();

  /** Shown one by one; every other kind is a counted group. */
  const CLOSEST = [
    'spouse',
    'partner',
    'cohabitant',
    'boyfriend_girlfriend',
    'parent',
    'stepparent',
    'child',
    'stepchild',
    'sibling'
  ];

  const closest = $derived(
    relations
      .filter((r) => CLOSEST.includes(r.type))
      .sort((a, b) => CLOSEST.indexOf(a.type) - CLOSEST.indexOf(b.type))
  );

  const groups = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local, rebuilt with the $derived
    const byType = new Map<string, ProfileRelation[]>();
    for (const r of relations) {
      if (CLOSEST.includes(r.type)) continue;
      byType.set(r.type, [...(byType.get(r.type) ?? []), r]);
    }
    return [...byType.entries()].map(([type, list]) => ({ type, list }));
  });

  function plural(type: string): string {
    const key = `people.profile.plural.${type}`;
    return hasMessage(key) ? t(key) : relationLabel(type);
  }

  function sub(r: ProfileRelation): string {
    return r.person.deceased ? `${relationLabel(r.type)} · †` : relationLabel(r.type);
  }
</script>

<List label={t('people.profile.family')}>
  {#each closest as r (r.relationship_id)}
    <Row title={fullName(r.person)} sub={sub(r)} href={hrefFor(r.person.uuid)} compact>
      {#snippet start()}
        <Avatar name={fullName(r.person)} src={mediaUrl(r.person.avatar)} size="sm" />
      {/snippet}
    </Row>
  {/each}
  {#each groups as group (group.type)}
    <Row
      title={plural(group.type)}
      sub={formatList(group.list.map((r) => r.person.first_name))}
      href={group.list.length === 1 ? hrefFor(group.list[0].person.uuid) : undefined}
      compact
    >
      {#snippet start()}
        <AvatarStack
          people={group.list.map((r) => ({
            name: fullName(r.person),
            src: mediaUrl(r.person.avatar)
          }))}
          max={3}
          size="xs"
        />
      {/snippet}
      {#snippet end()}<span class="n">{group.list.length}</span>{/snippet}
    </Row>
  {/each}
</List>

<style>
  .n {
    color: var(--text-3);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }
</style>
