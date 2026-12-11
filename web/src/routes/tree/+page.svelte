<!--
  The family tree as a work surface (draft _design/a-oversikt/05-slektstre.html): a person in
  the middle, the views Familie, Aner and Etterkommere, how many generations, a
  filter, find, «Rediger» (placeholders and + handles), zoom, and a panel for the selected
  person with their relationships, quick «Legg til» and what is missing. Right-click or long
  press on someone for the same actions; a dashed placeholder adds a missing parent.
  Who is shown and where comes from lib/domain/tree.ts; TreeCanvas and TreeNode draw it.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import Cake from '@lucide/svelte/icons/cake';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Crosshair from '@lucide/svelte/icons/crosshair';
  import Hand from '@lucide/svelte/icons/hand';
  import Heart from '@lucide/svelte/icons/heart';
  import Minus from '@lucide/svelte/icons/minus';
  import MousePointerClick from '@lucide/svelte/icons/mouse-pointer-click';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Scan from '@lucide/svelte/icons/scan';
  import Search from '@lucide/svelte/icons/search';
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
  import Unlink from '@lucide/svelte/icons/unlink';
  import User from '@lucide/svelte/icons/user';
  import Users from '@lucide/svelte/icons/users';
  import type { GraphPerson, GraphRelationship } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { profileQuery } from '#lib/api/queries/contacts.ts';
  import {
    graphQuery,
    relationshipTypesQuery,
    removeRelation
  } from '#lib/api/queries/relationships.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import PersonPicker from '#lib/domain/PersonPicker.svelte';
  import PersonSheet from '#lib/domain/PersonSheet.svelte';
  import { categoryLabel, fullName, relationLabel, type Picked } from '#lib/domain/people.ts';
  import { allowed, deniedText } from '#lib/domain/permissions.ts';
  import RelationSheet from '#lib/domain/RelationSheet.svelte';
  import {
    choiceKey,
    choiceLabel,
    choiceOf,
    type EditRelation,
    type QuickKind
  } from '#lib/domain/relations.ts';
  import {
    MAX_GENERATIONS,
    MIN_GENERATIONS,
    NODE_H,
    NODE_W,
    NO_FILTER,
    TREE_VIEWS,
    familyLinks,
    filterCount,
    filterGraph,
    indexGraph,
    kinWord,
    layoutTree,
    lineageLinks,
    parentCount,
    partnersOf,
    relationshipsOf,
    treeParams,
    type TreeFilter,
    type TreeNode as Node,
    type TreeView
  } from '#lib/domain/tree.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import Popover from '#lib/ui/Popover.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import { pageMeta } from '#lib/ui/page-meta.svelte.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import SidePanel from '#lib/ui/SidePanel.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import TreeCanvas from '#lib/ui/TreeCanvas.svelte';
  import TreeNode from '#lib/ui/TreeNode.svelte';

  const graph = createQuery(() => graphQuery());
  const types = createQuery(() => relationshipTypesQuery());
  const me = createQuery(() => meQuery());
  /** Why a relationship cannot be changed: someone else added it, or no «Endre personer». */
  const notYours = () =>
    allowed(me.data?.permissions, 'contacts.edit') ? t('people.relation.notYours') : deniedText();
  const remove = createMutation(() => removeRelation);

  // A work surface: no page margins, and the title in the phone's top bar.
  $effect(() => {
    pageMeta.bleed = true;
    pageMeta.title = t('tree.title');
    return () => {
      pageMeta.bleed = false;
      pageMeta.title = null;
    };
  });

  // Who is in the middle, the view and how far up and down live in the URL
  // (?person=&view=&up=&down=).
  const params = $derived(treeParams(page.url.searchParams));
  const view = $derived(params.view);
  // 0 up or down only in Familie (the middle on top or at the bottom); the other views need 1.
  const up = $derived(view === 'family' ? params.up : Math.max(1, params.up));
  const down = $derived(view === 'family' ? params.down : Math.max(1, params.down));
  const data = $derived(graph.data);
  const self = $derived(data?.self_uuid ?? null);
  const center = $derived(page.url.searchParams.get('person') ?? self);
  const typeList = $derived(types.data?.types ?? []);

  let filter = $state<TreeFilter>(NO_FILTER);
  let editing = $state(true);

  const index = $derived(data ? indexGraph(data) : null);
  const centerPerson = $derived(center ? index?.people.get(center) : undefined);
  const layout = $derived(
    data && center
      ? layoutTree(
          filterGraph(data, filter, center),
          center,
          view,
          { up, down },
          {
            placeholders: editing
          }
        )
      : null
  );

  type Change = { person?: string; view?: TreeView; up?: number; down?: number };
  function hrefWith(change: Change): string {
    // A one-off copy to build a link from, not state.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const next = new URLSearchParams(page.url.search);
    if (change.person) next.set('person', change.person);
    if (change.view) next.set('view', change.view);
    // Both, so the one not changed keeps what it was (and not the default).
    if (change.up !== undefined || change.down !== undefined) {
      next.delete('gen');
      next.set('up', String(change.up ?? up));
      next.set('down', String(change.down ?? down));
    }
    return `${resolve('/tree')}?${next}`;
  }
  // How far the tree goes. − and + on the toolbar move what the view shows (up in Aner, down
  // in Etterkommere, both in Familie and Nettverk); the box between them sets each on its own.
  type Which = { up: boolean; down: boolean };
  const moves: Which = $derived({ up: view !== 'descendants', down: view !== 'ancestors' });
  const clampReach = (n: number) =>
    Math.min(MAX_GENERATIONS, Math.max(view === 'family' ? 0 : MIN_GENERATIONS, n));
  const stepped = (by: number, which: Which) => ({
    up: which.up ? clampReach(up + by) : up,
    down: which.down ? clampReach(down + by) : down
  });
  // A step that changes something, and leaves at least one generation besides the middle.
  const canStep = (by: number, which: Which) => {
    const next = stepped(by, which);
    return (next.up !== up || next.down !== down) && next.up + next.down > 0;
  };
  function stepReach(by: number, which: Which) {
    if (canStep(by, which)) void go(stepped(by, which));
  }
  const reachRows = $derived.by(() => {
    const upRow = {
      key: 'up',
      label: t('tree.reachUp'),
      hint: t('tree.reachUpHint'),
      value: up,
      which: { up: true, down: false },
      fewer: t('tree.fewerUp'),
      more: t('tree.moreUp')
    };
    const downRow = {
      key: 'down',
      label: t('tree.reachDown'),
      hint: t(view === 'family' ? 'tree.reachDownHint' : 'tree.reachDownLine'),
      value: down,
      which: { up: false, down: true },
      fewer: t('tree.fewerDown'),
      more: t('tree.moreDown')
    };
    if (view === 'ancestors') return [upRow];
    if (view === 'descendants') return [downRow];
    if (view === 'network')
      return [
        {
          key: 'out',
          label: t('tree.reachOut'),
          hint: t('tree.reachOutHint'),
          value: Math.max(up, down),
          which: { up: true, down: true },
          fewer: t('tree.fewerOut'),
          more: t('tree.moreOut')
        }
      ];
    return [upRow, downRow];
  });

  function go(change: Change) {
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- hrefWith resolves the path
    return goto(hrefWith(change), { replace: !change.person, reset: false });
  }

  // Selection: the person in the middle until someone else is picked. The panel can be closed.
  let picked = $state<string | null>(null);
  let panelOpen = $state(true);
  let panelExpanded = $state(false);
  $effect(() => {
    void center;
    picked = null;
  });
  const selected = $derived(picked && index?.people.has(picked) ? picked : center);
  const selectedPerson = $derived(selected ? index?.people.get(selected) : undefined);
  const selectedNode = $derived(layout?.nodes.find((n) => n.key === selected));
  const selectedProfile = createQuery(() => ({
    ...profileQuery(selected ?? ''),
    enabled: Boolean(selected)
  }));

  function select(uuid: string) {
    picked = uuid;
    panelOpen = true;
  }

  // The person pointed at (or else the selected one) has their lines to parents and
  // children drawn out, and the selected person's line to the middle is in the primary colour.
  let hovered = $state<string | null>(null);
  const links = $derived.by(() => {
    if (!layout || !selected || !center) return [];
    const own = hovered ?? selected;
    return [
      ...layout.links,
      ...familyLinks(layout, own),
      ...lineageLinks(layout, selected, center)
    ];
  });

  // What someone is to the person in the middle, in a word, and with a name: «Forelder»,
  // «Forelder til Jonas», «Partner til Per».
  const firstName = (uuid: string) => index?.people.get(uuid)?.first_name ?? '';
  function kinText(n: Node, withName = false): string {
    const kin = n.kin;
    if (!kin || !center) return '';
    const of = (relation: string, uuid: string) =>
      uuid === center && !withName
        ? relation
        : t('tree.kin.relatedTo', { relation, name: firstName(uuid) });
    if (kin.kind === 'partner') {
      return kin.of === center && !withName
        ? relationLabel(kin.type)
        : t('tree.kin.partnerOf', { name: firstName(kin.of) });
    }
    if (kin.kind === 'related') {
      return of(choiceLabel({ type: kin.type, inverse: kin.inverse }, typeList), kin.of);
    }
    const word = kinWord(kin);
    if (!word || word.key === 'self' || word.key === 'partnerOf' || word.key === 'relatedTo') {
      return '';
    }
    return of(word.key === 'type' ? relationLabel(word.type) : t(`tree.kin.${word.key}`), center);
  }

  /** «† 2004», «42 år», or just «42» after a word, so «Besteforelder · 77» fits a card. */
  function lifeText(p: GraphPerson, short: boolean): string {
    if (p.deceased) return p.death_year ? t('tree.died', { year: p.death_year }) : '†';
    if (!p.birth_year) return '';
    const age = new Date().getFullYear() - p.birth_year;
    return short ? String(age) : t('tree.age', { age });
  }

  /** The line under a name: short on a card, with names in the panel. */
  function subOf(n: Node, inPanel = false): string {
    if (!n.person) return '';
    const kin = kinText(n, inPanel);
    return [kin, lifeText(n.person, Boolean(kin) && !inPanel)].filter(Boolean).join(' · ');
  }

  // Sheets and menus.
  let canvas = $state<{ zoomBy(f: number): void; fit(): void; focus(key: string): void }>();
  let zoom = $state(1);
  let centerOpen = $state(false);
  let centerPick = $state<Picked | null>(null);
  let findOpen = $state(false);
  let findPick = $state<Picked | null>(null);
  let relationOpen = $state(false);
  let relation = $state<{
    person: GraphPerson;
    kind?: QuickKind;
    edit?: EditRelation;
    other?: GraphPerson;
  } | null>(null);
  let personOpen = $state(false);
  let wantEdit = $state(false);
  let menuAt = $state<{ x: number; y: number } | null>(null);
  let menuKey = $state<string | null>(null);
  let addAt = $state<{ x: number; y: number } | null>(null);

  $effect(() => {
    if (!centerPick || !('person' in centerPick)) return;
    const uuid = centerPick.person.uuid;
    centerPick = null;
    centerOpen = false;
    void go({ person: uuid });
  });

  $effect(() => {
    if (!findPick || !('person' in findPick)) return;
    const uuid = findPick.person.uuid;
    findPick = null;
    findOpen = false;
    select(uuid);
    canvas?.focus(uuid);
  });

  // «Rediger» waits for the person's details, so the sheet never opens empty.
  $effect(() => {
    if (wantEdit && selectedProfile.data?.person.uuid === selected) {
      wantEdit = false;
      personOpen = true;
    }
  });

  function addFor(uuid: string, kind: QuickKind) {
    const person = index?.people.get(uuid);
    if (!person) return;
    relation = { person, kind };
    relationOpen = true;
  }

  function editRelation(from: string, edit: EditRelation) {
    const person = index?.people.get(from);
    if (!person) return;
    relation = { person, edit, other: index?.people.get(edit.a === from ? edit.b : edit.a) };
    relationOpen = true;
  }

  function editPerson(uuid: string) {
    select(uuid);
    wantEdit = true;
  }

  const recenter = (uuid: string) => void go({ person: uuid });

  // Phone: «Legg til» in the panel opens the four quick choices.
  const openAdd = (event: MouseEvent) => (addAt = { x: event.clientX, y: event.clientY });

  async function unlink(r: GraphRelationship) {
    const ok = await confirmDialog({
      title: t('people.relation.removeConfirm', { a: firstName(r.a), b: firstName(r.b) }),
      text: t('people.relation.removeText'),
      confirmLabel: t('people.relation.remove'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { id: r.id },
      { onSuccess: () => toast(t('people.relation.removed'), { tone: 'ok' }) }
    );
  }

  /** The stored relationship between two people, if they are linked directly. */
  const between = (x: string, y: string) =>
    data?.relationships.find((r) => (r.a === x && r.b === y) || (r.a === y && r.b === x));

  const quick = (uuid: string): MenuItem[] => [
    { label: t('tree.quick.parent'), icon: ArrowUp, onselect: () => addFor(uuid, 'parent') },
    { label: t('tree.quick.partner'), icon: Heart, onselect: () => addFor(uuid, 'partner') },
    { label: t('tree.quick.child'), icon: ArrowDown, onselect: () => addFor(uuid, 'child') },
    { label: t('tree.quick.sibling'), icon: Users, onselect: () => addFor(uuid, 'sibling') }
  ];

  const menuPerson = $derived(menuKey ? index?.people.get(menuKey) : undefined);
  const menuItems: MenuItem[] = $derived.by(() => {
    const p = menuPerson;
    if (!p || !center) return [];
    const toCenter = p.uuid === center ? undefined : between(p.uuid, center);
    return [
      { heading: fullName(p) },
      {
        label: t('tree.open'),
        icon: User,
        href: resolve('/contacts/[uuid=uuid]', { uuid: p.uuid })
      },
      ...(p.uuid === center
        ? []
        : [
            {
              label: t('tree.centerOn', { name: p.first_name }),
              icon: Crosshair,
              onselect: () => recenter(p.uuid)
            }
          ]),
      { separator: true },
      { heading: t('tree.add') },
      ...quick(p.uuid),
      { separator: true },
      { label: t('tree.editPerson'), icon: Pencil, onselect: () => editPerson(p.uuid) },
      // With «Bare egne», only relationships the user added can be changed or removed.
      ...(toCenter
        ? allowed(me.data?.permissions, 'contacts.edit', toCenter.mine)
          ? [
              {
                label: t('tree.changeRelation'),
                icon: Pencil,
                onselect: () => editRelation(p.uuid, toCenter)
              },
              {
                label: t('tree.removeRelation'),
                icon: Unlink,
                danger: true,
                onselect: () => void unlink(toCenter)
              }
            ]
          : [
              {
                label: t('tree.changeRelation'),
                icon: Pencil,
                disabled: true,
                hint: notYours()
              },
              {
                label: t('tree.removeRelation'),
                icon: Unlink,
                disabled: true,
                hint: notYours()
              }
            ]
        : [])
    ];
  });

  function onmenu(key: string, at: { x: number; y: number }) {
    if (key.startsWith('missing:')) return;
    select(key);
    menuKey = key;
    menuAt = at;
  }

  // Filter: the dead, and kinds of relationship.
  const categories = $derived([...new Set(typeList.map((ty) => ty.category))]);
  const filterItems: MenuItem[] = $derived([
    {
      label: t('tree.filterDeceased'),
      checked: filter.deceased,
      onselect: () => (filter = { ...filter, deceased: !filter.deceased })
    },
    // Kinds of relationship only mattered in Nettverk, which is out for now (tree.ts).
    ...(view === 'network'
      ? [{ separator: true as const }, { heading: t('tree.filterKinds') }]
      : []),
    ...(view === 'network' ? categories : []).map((c) => {
      const hidden = filter.hiddenCategories.includes(c);
      return {
        label: categoryLabel(c),
        checked: !hidden,
        onselect: () =>
          (filter = {
            ...filter,
            hiddenCategories: hidden
              ? filter.hiddenCategories.filter((h) => h !== c)
              : [...filter.hiddenCategories, c]
          })
      };
    })
  ]);

  // The selected person's relationships, grouped: «Barn: Jonas, Ingrid».
  type Group = { label: string; items: { r: GraphRelationship; other: GraphPerson }[] };
  const relationGroups = $derived.by(() => {
    if (!data || !selected) return [];
    const groups: Record<string, Group> = {};
    for (const r of relationshipsOf(data, selected)) {
      const other = index?.people.get(r.a === selected ? r.b : r.a);
      if (!other) continue;
      const choice = choiceOf(r, selected, typeList);
      const key = choiceKey(choice);
      const group = (groups[key] ??= { label: choiceLabel(choice, typeList), items: [] });
      group.items.push({ r, other });
    }
    return Object.entries(groups).map(([key, g]) => ({
      ...g,
      key,
      label: key === 'parent' && g.items.length > 1 ? t('tree.parents') : g.label
    }));
  });

  const knownParents = $derived(selected && index ? parentCount(index, selected) : 0);
  const profilePerson = $derived(
    selectedProfile.data?.person.uuid === selected ? selectedProfile.data.person : undefined
  );
  const onlyCenter = $derived(layout?.nodes.filter((n) => n.person).length === 1);
  const panelShown = $derived(Boolean(selectedPerson) && panelOpen);

  const hints = $derived([
    { icon: MousePointerClick, text: t('tree.hintMenu') },
    { icon: Hand, text: t('tree.hintDrag') },
    { icon: Search, text: t('tree.hintZoom') }
  ]);
</script>

{#snippet treeNode(n: Node)}
  {#if n.person}
    <TreeNode
      name={fullName(n.person)}
      sub={subOf(n)}
      src={mediaUrl(n.person.avatar)}
      flag={n.key === self ? t('tree.you') : n.key === center ? t('tree.centerFlag') : undefined}
      center={n.key === center}
      selected={n.key === selected && panelShown}
      dead={n.person.deceased}
      onclick={() => select(n.key)}
      ondblclick={() => recenter(n.key)}
      onhover={(on) => {
        if (on) hovered = n.key;
        else if (hovered === n.key) hovered = null;
      }}
      above={editing
        ? { label: t('people.relation.parent'), onclick: () => addFor(n.key, 'parent') }
        : undefined}
      below={editing
        ? { label: t('people.relation.child'), onclick: () => addFor(n.key, 'child') }
        : undefined}
    />
  {:else if n.missingParentsOf}
    {@const child = n.missingParentsOf}
    <TreeNode
      ghost
      name={index && parentCount(index, child.uuid) === 0
        ? t('tree.parentsOf', { name: child.first_name })
        : t('tree.addParent', { name: child.first_name })}
      onclick={() => addFor(child.uuid, 'parent')}
    />
  {/if}
{/snippet}

{#snippet emptyNotice()}
  <b class="notice-title">{t('tree.empty')}</b>
  {t('tree.emptyText', { name: centerPerson?.first_name ?? '' })}
{/snippet}

<div class="tree-page">
  <div class="tb">
    <button
      type="button"
      class="tb-person"
      title={t('tree.changeCenter')}
      onclick={() => (centerOpen = true)}
    >
      {#if centerPerson}
        <Avatar name={fullName(centerPerson)} src={mediaUrl(centerPerson.avatar)} size="sm" />
        {fullName(centerPerson)}
      {:else}
        {t('tree.center')}
      {/if}
      <ChevronDown />
    </button>
    <Segmented
      label={t('tree.view')}
      size="sm"
      value={view}
      options={TREE_VIEWS.map((v) => ({
        value: v,
        label: t(`tree.views.${v}`),
        href: hrefWith({ view: v })
      }))}
    />
    <div
      class="stepper"
      title={t(`tree.reachTitle.${view}`, { up, down, count: Math.max(up, down) })}
    >
      <IconButton
        icon={Minus}
        size="sm"
        label={t('tree.fewer')}
        disabled={!canStep(-1, moves)}
        onclick={() => stepReach(-1, moves)}
      />
      <!-- «2 opp og ned», «3 opp · 1 ned»: «2 generasjoner» read as two rows in all, and up
           and down can differ (11 Dec 2026). The box sets each on its own. -->
      <Popover label={t('tree.reachLabel')} align="start" width="18rem">
        {#snippet trigger(props)}
          <button type="button" class="reach" {...props}>
            {#if view === 'family' && up !== down}
              <b>{up}</b>
              {t('tree.reach.up')} · <b>{down}</b>
              {t('tree.reach.down')}
            {:else}
              <b>
                {view === 'ancestors' ? up : view === 'descendants' ? down : Math.max(up, down)}
              </b>
              {t(`tree.reach.${view}`)}
            {/if}
          </button>
        {/snippet}
        <div class="reach-rows">
          {#each reachRows as row (row.key)}
            <div class="reach-row">
              <b class="reach-label">{row.label}</b>
              <IconButton
                icon={Minus}
                size="sm"
                label={row.fewer}
                disabled={!canStep(-1, row.which)}
                onclick={() => stepReach(-1, row.which)}
              />
              <b class="reach-n">{row.value}</b>
              <IconButton
                icon={Plus}
                size="sm"
                label={row.more}
                disabled={!canStep(1, row.which)}
                onclick={() => stepReach(1, row.which)}
              />
              <small class="reach-hint">{row.hint}</small>
            </div>
          {/each}
        </div>
      </Popover>
      <IconButton
        icon={Plus}
        size="sm"
        label={t('tree.more')}
        disabled={!canStep(1, moves)}
        onclick={() => stepReach(1, moves)}
      />
    </div>
    <Menu label={t('tree.filter')} items={filterItems} align="start">
      {#snippet trigger(props)}
        <Button size="sm" icon={SlidersHorizontal} badge={filterCount(filter)} {...props}>
          {t('tree.filter')}
        </Button>
      {/snippet}
    </Menu>
    <span class="spacer desk"></span>
    <span class="desk">
      <IconButton icon={Search} label={t('tree.find')} onclick={() => (findOpen = true)} />
    </span>
    <span class="desk">
      <Button
        size="sm"
        icon={Pencil}
        pressed={editing}
        title={t('tree.editHint')}
        onclick={() => (editing = !editing)}
      >
        {t('tree.edit')}
      </Button>
    </span>
    <div class="stepper desk">
      <IconButton
        icon={Minus}
        size="sm"
        label={t('ui.zoomOut')}
        onclick={() => canvas?.zoomBy(1 / 1.15)}
      />
      <span>{Math.round(zoom * 100)} %</span>
      <IconButton
        icon={Plus}
        size="sm"
        label={t('ui.zoomIn')}
        onclick={() => canvas?.zoomBy(1.15)}
      />
    </div>
    <span class="desk">
      <IconButton icon={Scan} label={t('ui.fit')} onclick={() => canvas?.fit()} />
    </span>
  </div>

  <div class="tree-body" class:with-panel={panelShown}>
    {#if layout && layout.nodes.length && center}
      <TreeCanvas
        bind:this={canvas}
        bind:zoom
        items={layout.nodes}
        {links}
        width={layout.width}
        height={layout.height}
        nodeWidth={NODE_W}
        nodeHeight={NODE_H}
        label={t('tree.title')}
        resetKey="{center}|{view}|{up}|{down}"
        focusKey={center}
        accentKey={center}
        {hints}
        node={treeNode}
        {onmenu}
        notice={onlyCenter && centerPerson ? emptyNotice : undefined}
      />
    {:else if graph.isPending}
      <div class="canvas-state" aria-busy="true"><Skeleton lines={3} width="40%" /></div>
    {:else if graph.isError}
      <div class="canvas-state">
        <EmptyState title={errorText(graph.error)}>
          {#snippet action()}
            <Button onclick={() => graph.refetch()}>{t('ui.retry')}</Button>
          {/snippet}
        </EmptyState>
      </div>
    {:else}
      <div class="canvas-state">
        <EmptyState icon={Users} title={center ? t('tree.notFound') : t('tree.pickCenter')}>
          {#snippet action()}
            <Button icon={Crosshair} onclick={() => (centerOpen = true)}>
              {t('tree.changeCenter')}
            </Button>
          {/snippet}
        </EmptyState>
      </div>
    {/if}

    {#if panelShown && selectedPerson}
      {@const p = selectedPerson}
      <SidePanel
        label={t('tree.selected')}
        bind:expanded={panelExpanded}
        resize={{ storageKey: 'tree-panel', initial: 340, min: 280, max: 560 }}
        hideKey="tree"
        onclose={() => (panelOpen = false)}
      >
        {#snippet head()}
          <div class="insp-head">
            <Avatar name={fullName(p)} src={mediaUrl(p.avatar)} size="lg" />
            <div>
              <h2>{fullName(p)}</h2>
              {#if selectedNode}<p class="muted">{subOf(selectedNode, true)}</p>{/if}
            </div>
          </div>
        {/snippet}
        {#snippet actions()}
          <div class="acts">
            <Button size="sm" icon={User} href={resolve('/contacts/[uuid=uuid]', { uuid: p.uuid })}>
              {t('tree.profile')}
            </Button>
            <Button
              size="sm"
              icon={Crosshair}
              disabled={p.uuid === center}
              onclick={() => recenter(p.uuid)}
            >
              {t('tree.centerShort')}
            </Button>
            <span class="phone-only">
              <Button size="sm" variant="primary" icon={Plus} onclick={openAdd}>
                {t('tree.add')}
              </Button>
            </span>
            <IconButton
              icon={Pencil}
              variant="secondary"
              size="sm"
              label={t('tree.editPerson')}
              onclick={() => editPerson(p.uuid)}
            />
          </div>
        {/snippet}

        {#if relationGroups.length}
          <section>
            <h3 class="insp-label">{t('tree.relations')}</h3>
            <div class="rels">
              {#each relationGroups as group (group.key)}
                <div class="rel">
                  <span class="k">{group.label}</span>
                  <span class="v">
                    {#each group.items as item (item.r.id)}
                      <Chip
                        label={item.other.first_name}
                        avatar={{ name: fullName(item.other), src: mediaUrl(item.other.avatar) }}
                        onclick={() => editRelation(p.uuid, item.r)}
                      />
                    {/each}
                  </span>
                </div>
              {/each}
            </div>
          </section>
        {/if}

        <section>
          <h3 class="insp-label">{t('tree.add')}</h3>
          <div class="add4">
            <button type="button" onclick={() => addFor(p.uuid, 'parent')}>
              <ArrowUp />{t('tree.quick.parent')}
            </button>
            <button type="button" onclick={() => addFor(p.uuid, 'partner')}>
              <Heart />{t('tree.quick.partner')}
            </button>
            <button type="button" onclick={() => addFor(p.uuid, 'child')}>
              <ArrowDown />{t('tree.quick.child')}
            </button>
            <button type="button" onclick={() => addFor(p.uuid, 'sibling')}>
              <Users />{t('tree.quick.sibling')}
            </button>
          </div>
        </section>

        {#if knownParents < 2 || (profilePerson && !profilePerson.birth_month)}
          <section>
            <h3 class="insp-label">{t('tree.missing')}</h3>
            {#if knownParents < 2}
              <div class="miss">
                <Users />
                <div class="grow">
                  {t('tree.missingParents')}
                  <span>{t('tree.missingParentsText', { count: knownParents })}</span>
                </div>
                <Button size="sm" onclick={() => addFor(p.uuid, 'parent')}>{t('tree.add')}</Button>
              </div>
            {/if}
            {#if profilePerson && !profilePerson.birth_month}
              <div class="miss">
                <Cake />
                <div class="grow">
                  {t('tree.missingBirthday')}
                  <span>
                    {profilePerson.birth_year
                      ? t('tree.missingBirthdayYear', { year: profilePerson.birth_year })
                      : t('tree.missingBirthdayText')}
                  </span>
                </div>
                <Button size="sm" onclick={() => editPerson(p.uuid)}>{t('tree.add')}</Button>
              </div>
            {/if}
          </section>
        {/if}
      </SidePanel>
    {/if}
  </div>
</div>

<Menu
  label={menuPerson ? fullName(menuPerson) : t('tree.title')}
  items={menuItems}
  bind:at={menuAt}
/>
{#if selectedPerson}
  <Menu label={t('tree.add')} items={quick(selectedPerson.uuid)} bind:at={addAt} />
{/if}

<Sheet bind:open={centerOpen} title={t('tree.changeCenter')}>
  {#if data}
    <PersonPicker
      label={t('tree.center')}
      people={data.people}
      allowNew={false}
      bind:value={centerPick}
    />
  {/if}
</Sheet>

<Sheet bind:open={findOpen} title={t('tree.find')}>
  {#if layout}
    <PersonPicker
      label={t('tree.findPick')}
      people={layout.nodes.flatMap((n) => (n.person ? [n.person] : []))}
      allowNew={false}
      bind:value={findPick}
    />
  {/if}
</Sheet>

{#if relation && data && index}
  {@const from = relation.person.uuid}
  <RelationSheet
    bind:open={relationOpen}
    person={relation.person}
    kind={relation.kind}
    relation={relation.edit}
    other={relation.other}
    people={data.people}
    partners={partnersOf(index, from)}
    exclude={relationshipsOf(data, from).map((r) => (r.a === from ? r.b : r.a))}
    onsaved={select}
  />
{/if}

{#if profilePerson}
  <PersonSheet bind:open={personOpen} person={profilePerson} />
{/if}

<style>
  .tree-page {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  /* Toolbar */
  .tb {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--s2);
    padding: var(--s3) var(--s4);
    border-bottom: var(--hairline) solid var(--border);
    background: var(--surface);
  }

  .spacer {
    flex: 1;
  }

  .tb-person {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--s2);
    min-height: var(--control-h-sm);
    padding: var(--s1) var(--s3) var(--s1) var(--s1);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-full);
    font-size: var(--t-sm);
    font-weight: 600;
    white-space: nowrap;
  }

  .tb-person :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
  }

  .stepper {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text-2);
    font-size: var(--t-sm);
    white-space: nowrap;
  }

  .reach {
    padding: var(--s1);
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .reach:hover {
    background: var(--surface-2);
  }

  .stepper b,
  .reach-n {
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }

  /* In the box: the toolbar's nowrap would push the hint under the − and + */
  .reach-rows {
    display: grid;
    gap: var(--s3);
    white-space: normal;
  }

  .reach-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 1.5em auto;
    column-gap: var(--s1);
    align-items: center;
  }

  .reach-hint {
    grid-column: 1 / -1;
    color: var(--text-2);
    font-size: var(--t-xs);
  }

  .reach-n {
    text-align: center;
  }

  /* Canvas and panel */
  .tree-body {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr);
    min-height: 0;
  }

  .tree-body.with-panel {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .canvas-state {
    display: grid;
    place-items: center;
    padding: var(--s8);
  }

  .notice-title {
    display: block;
    color: var(--text);
  }

  .insp-head {
    display: flex;
    align-items: center;
    gap: var(--s3);
  }

  .insp-head > div {
    min-width: 0;
  }

  .insp-head h2 {
    font-size: var(--t-lg);
    font-weight: 650;
  }

  .muted {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .insp-label {
    margin-bottom: var(--s2);
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  /* Relationships: the words in one column as wide as the longest («Nevø/Niese»), the people
     beside them; stacked when the panel is narrow, and on a phone. */
  .rels {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    column-gap: var(--s3);
  }

  .rel {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: center;
    padding: var(--s1) 0;
  }

  .rel + .rel {
    border-top: var(--hairline) solid var(--border);
  }

  .rel .k {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .rel .v {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1);
  }

  .add4 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--s2);
  }

  .add4 button {
    display: flex;
    align-items: center;
    gap: var(--s2);
    padding: var(--s2) var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .add4 button:hover {
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .add4 :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--primary);
  }

  .miss {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s1) 0;
    font-size: var(--t-sm);
  }

  .miss + .miss {
    border-top: var(--hairline) solid var(--border);
  }

  .miss > :global(svg) {
    flex: none;
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--warn);
  }

  .grow {
    flex: 1;
    min-width: 0;
  }

  .grow span {
    display: block;
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  .acts {
    display: flex;
    gap: var(--s2);
  }

  .acts :global(.btn) {
    flex: 1;
    min-width: 0;
  }

  .phone-only {
    display: none;
  }

  @container panel (width < 18rem) {
    .rel {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: var(--s1);
    }
  }

  /* Phone: the canvas fills the screen, the toolbar scrolls, the panel peeks from below */
  @media (width <= 767px) {
    .tb {
      overflow-x: auto;
      padding: var(--s2) var(--s4);
      background: var(--bg);
      scrollbar-width: none;
    }

    .desk {
      display: none;
    }

    .phone-only {
      display: contents;
    }

    .rel {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: var(--s1);
    }

    .tree-body,
    .tree-body.with-panel {
      position: relative;
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
