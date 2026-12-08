<!--
  The family card on a person page: the closest (partner, parents, children, siblings) as
  faces with what they are, the rest counted by kind («Besteforeldre: Aud, Leif og Tor»), so
  a big family stays short. Design: _design/a-oversikt/02-person.html "Familie".
-->
<script lang="ts">
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import { SvelteSet } from 'svelte/reactivity';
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

  // Which groups are unfolded (by type).
  const open = new SvelteSet<string>();
  function toggle(type: string) {
    if (!open.delete(type)) open.add(type);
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
    {#snippet faces()}
      <AvatarStack
        people={group.list.map((r) => ({
          name: fullName(r.person),
          src: mediaUrl(r.person.avatar)
        }))}
        max={3}
        size="xs"
      />
    {/snippet}
    {#if group.list.length === 1}
      <Row
        title={plural(group.type)}
        sub={formatList(group.list.map((r) => r.person.first_name))}
        href={hrefFor(group.list[0].person.uuid)}
        compact
      >
        {#snippet start()}{@render faces()}{/snippet}
        {#snippet end()}<span class="n">1</span>{/snippet}
      </Row>
    {:else}
      <li class="group">
        <button
          type="button"
          class="head"
          aria-expanded={open.has(group.type)}
          onclick={() => toggle(group.type)}
        >
          <span class="start">{@render faces()}</span>
          <span class="main">
            <span class="title">{plural(group.type)}</span>
            <span class="sub">{formatList(group.list.map((r) => r.person.first_name))}</span>
          </span>
          <span class="n">{group.list.length}</span>
          <ChevronDown class="chev" size={16} aria-hidden="true" />
        </button>
        {#if open.has(group.type)}
          <ul class="members">
            {#each group.list as r (r.relationship_id)}
              <li>
                <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by the caller -->
                <a href={hrefFor(r.person.uuid)}>
                  <Avatar name={fullName(r.person)} src={mediaUrl(r.person.avatar)} size="xs" />
                  <span class="name">{fullName(r.person)}</span>
                  <span class="rel">{sub(r)}</span>
                </a>
              </li>
            {/each}
          </ul>
        {/if}
      </li>
    {/if}
  {/each}
</List>

<style>
  .head {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: var(--tap);
    padding: var(--s2) var(--card-pad);
    text-align: left;
    transition: background var(--fast);
  }

  .head:hover {
    background: var(--surface-hover);
  }

  .start {
    display: flex;
    flex-shrink: 0;
  }

  .main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .title {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub {
    overflow: hidden;
    color: var(--text-2);
    font-size: var(--t-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .head :global(.chev) {
    flex-shrink: 0;
    color: var(--text-3);
    transition: transform var(--fast);
  }

  .head[aria-expanded='true'] :global(.chev) {
    transform: rotate(180deg);
  }

  .members {
    margin: 0;
    padding: 0 0 var(--s2);
    list-style: none;
  }

  .members a {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s1) var(--card-pad) var(--s1) calc(var(--card-pad) + var(--s6));
  }

  .members a:hover {
    background: var(--surface-hover);
  }

  .name {
    font-size: var(--t-sm);
  }

  .rel {
    margin-left: auto;
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  .n {
    color: var(--text-3);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }
</style>
