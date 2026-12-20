<!--
  Pick who: people and groups by name (built on Combobox, the standard search-dropdown), one
  or several («Ailo» and «Teo» gave it together; «Marte» and «Thomas» are one recipient).
  What is picked stands as chips inside the field, which stays open for one more. `allowNew`
  puts «Legg til «tekst»» last: a name that is nobody yet («Naboen», «Tante Berit»), kept as
  typed. Used for every recipient and giver on the gift pages, and for linking a typed giver.
  `first` is offered before the rest (the household, the occasion's list) and `names` are
  names typed before. The household, yourself included, is always there. A name is found and
  ranked as everywhere (people-search.ts): each word typed starts a name, then ties to `near`
  and to whoever is picked already (family, partner, a shared group), then how near you they are. With `multiple` off a new pick takes the old one's place. `oneLine`
  keeps the chips on one line, for a field in a row («Fra» beside «Gave» in «Fått»).
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import UserRound from '@lucide/svelte/icons/user-round';
  import Users from '@lucide/svelte/icons/users';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { familyQuery } from '#lib/api/queries/gifts.ts';
  import { graphQuery } from '#lib/api/queries/relationships.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Combobox from '#lib/ui/Combobox.svelte';
  import type { ComboChip } from '#lib/ui/combobox.ts';
  import type { Who } from './gift-plan.ts';
  import { fullName, shortName } from './people.ts';
  import { nameMatch, nameWords, nearness, tiesTo } from './people-search.ts';

  let {
    label,
    hideLabel = false,
    placeholder,
    value = $bindable([]),
    multiple = true,
    groups = true,
    allowNew = false,
    first = [],
    names = [],
    near = [],
    exclude = [],
    hint,
    error,
    oneLine = false,
    autofocus = false,
    onpick,
    onkeydown,
    input = $bindable(),
    query = $bindable('')
  }: {
    label: string;
    hideLabel?: boolean;
    placeholder?: string;
    value?: Who[];
    multiple?: boolean;
    /** Offer groups too (a giver can be «Lærerne i 3B»). */
    groups?: boolean;
    allowNew?: boolean;
    first?: readonly Who[];
    names?: readonly string[];
    /** Contact uuids the pick is about (an occasion's honorees): their ties come first. */
    near?: readonly string[];
    exclude?: readonly string[];
    hint?: string;
    error?: string;
    oneLine?: boolean;
    /** The sheet starts here (Combobox). */
    autofocus?: boolean;
    onpick?: (who: Who) => void;
    onkeydown?: (event: KeyboardEvent) => void;
    input?: HTMLInputElement;
    /** What is typed (to start with a name: «Tante Berit»). */
    query?: string;
  } = $props();

  const directory = createQuery(() => directoryQuery());
  // The household, yourself too: the directory leaves you out, but you give and get gifts,
  // and a guest may see you.
  const family = createQuery(() => familyQuery());

  /** Someone to offer: their names to match, and how near they are to you (people-search.ts). */
  type Entry = { w: Who; first: string; others: (string | null)[]; near: number };

  const everyone = $derived.by((): Entry[] => {
    const d = directory.data;
    const seen: Record<string, true> = {};
    const out: Entry[] = [];
    const push = (w: Who, first = w.name, others: (string | null)[] = [], near = 3) => {
      if (seen[w.uuid]) return;
      seen[w.uuid] = true;
      out.push({ w, first, others, near });
    };
    const byUuid = new Map((d?.people ?? []).map((p) => [p.uuid, p]));
    for (const w of first) {
      const p = byUuid.get(w.uuid);
      push(w, p?.first_name ?? w.name, p ? [p.last_name, p.nickname] : [], 0);
    }
    for (const n of names) push({ type: 'name', uuid: `n:${n}`, name: n, avatar: null }, n, [], 0);
    for (const m of family.data?.members ?? [])
      if (m.linked_contact_uuid) {
        const w: Who = {
          type: 'contact',
          uuid: m.linked_contact_uuid,
          name: fullName(m),
          avatar: m.avatar
        };
        push(w, m.first_name, [m.last_name], 1);
      }
    for (const p of d?.people ?? [])
      push(
        { type: 'contact', uuid: p.uuid, name: fullName(p), avatar: p.avatar },
        p.first_name,
        [p.last_name, p.nickname],
        nearness(p)
      );
    if (groups)
      for (const g of d?.groups ?? [])
        push({
          type: 'company',
          uuid: g.uuid,
          name: g.name,
          avatar: null,
          sub: t('gifts.planner.group')
        });
    return out;
  });

  // Whom the pick is about (the occasion's birthday child, who it is for, the givers picked
  // already): their partner, family and classmates come first («Tor Magne Blix» after
  // «Marianne Blix», before a Tor with no tie).
  const anchors = $derived([
    ...near,
    ...value.flatMap((v) => (v.type === 'contact' ? [v.uuid] : []))
  ]);
  const graph = createQuery(() => ({ ...graphQuery(), enabled: anchors.length > 0 }));
  const ties = $derived(tiesTo(anchors, graph.data, directory.data?.people ?? []));

  const options = $derived.by(() => {
    const terms = nameWords(query);
    if (!terms.length) return [];
    const skip = new Set([...exclude, ...value.map((v) => v.uuid)]);
    return everyone
      .flatMap((e, i) => {
        if (skip.has(e.w.uuid)) return [];
        const how = nameMatch(e.first, e.others, terms);
        return how === null ? [] : [{ e, i, how, tie: ties.get(e.w.uuid) ?? 2 }];
      })
      .sort((a, b) => a.how - b.how || a.tie - b.tie || a.e.near - b.e.near || a.i - b.i)
      .slice(0, 8)
      .map((o) => o.e.w);
  });

  function pick(w: Who) {
    value = multiple ? [...value, w] : [w];
    query = '';
    onpick?.(w);
  }

  function addTyped(text: string) {
    pick({ type: 'name', uuid: `n:${text}`, name: text, avatar: null });
  }

  // What is picked stands as chips in the field, which stays open for one more. A person's
  // chip is short, «Anne Lisbeth J.» (the owner's note, 13 Dec: we know who they are); the
  // list keeps the full name, to tell people apart while picking.
  const people = $derived(new Map((directory.data?.people ?? []).map((p) => [p.uuid, p])));
  const chipName = (w: Who) => {
    const p = w.type === 'contact' ? people.get(w.uuid) : undefined;
    return p ? shortName(p) : w.name;
  };
  const chips: ComboChip[] = $derived(
    value.map((w) => ({
      key: w.uuid,
      label: chipName(w),
      ...(w.type === 'contact'
        ? { avatar: { name: w.name, src: mediaUrl(w.avatar) } }
        : { icon: w.type === 'company' ? Users : UserRound })
    }))
  );
</script>

<div class="who">
  <Combobox
    {label}
    {hideLabel}
    {hint}
    {error}
    {placeholder}
    bind:query
    bind:input
    items={options}
    key={(w: Who) => w.uuid}
    text={(w: Who) => w.name}
    onselect={pick}
    onadd={allowNew ? addTyped : undefined}
    {chips}
    {oneLine}
    {autofocus}
    onremove={(key: string) => (value = value.filter((x) => x.uuid !== key))}
    {onkeydown}
  >
    {#snippet item(w: Who)}
      {#if w.type === 'contact'}
        <Avatar name={w.name} src={mediaUrl(w.avatar)} size="sm" />
      {:else}
        <span class="icon">
          {#if w.type === 'company'}<Users />{:else}<UserRound />{/if}
        </span>
      {/if}
      <span class="text">
        <span>{w.name}</span>
        {#if w.sub}<span class="sub">{w.sub}</span>{/if}
      </span>
    {/snippet}
  </Combobox>
</div>

<style>
  .who {
    display: grid;
    min-width: 0;
  }

  .icon {
    display: grid;
    place-items: center;
    width: var(--control-h-sm);
    height: var(--control-h-sm);
    border-radius: var(--radius-full);
    background: var(--surface-2);
    color: var(--text-2);
  }

  .icon :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .text {
    display: grid;
    min-width: 0;
  }

  .sub {
    color: var(--text-3);
    font-size: var(--t-xs);
  }
</style>
