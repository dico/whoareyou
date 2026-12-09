<!--
  A table to work in: sort by a click on a header, filter a column from a check list in its
  header (with «(Tom)» for empty cells), see «N mangler» per column, choose, order and widen
  columns, let the table fill its box (an icon button next to «Kolonner»: the widths become
  shares of the box, kept per table, on by default), download CSV and print. With «Rediger i tabellen» on, a click, Enter or F2 opens a
  cell, and typing starts on a text cell; Enter or Tab saves and moves on, Escape cancels and
  the arrow keys move. A cell that cannot be changed is grey and says why on hover.
  A work surface: the page does not scroll, the table's box does, with the header and the
  first column kept in view. On a phone each row is a card with the chosen columns.
  The logic lives in data-table.ts; the page owns the data, the columns and saving.
-->
<script lang="ts" generics="R">
  import { tick, untrack, type Snippet } from 'svelte';
  import { MediaQuery, SvelteMap } from 'svelte/reactivity';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import Columns3 from '@lucide/svelte/icons/columns-3';
  import FoldHorizontal from '@lucide/svelte/icons/fold-horizontal';
  import Download from '@lucide/svelte/icons/download';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Funnel from '@lucide/svelte/icons/funnel';
  import GripVertical from '@lucide/svelte/icons/grip-vertical';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Printer from '@lucide/svelte/icons/printer';
  import UnfoldHorizontal from '@lucide/svelte/icons/unfold-horizontal';
  import X from '@lucide/svelte/icons/x';
  import { errorText } from '#lib/domain/error-text.ts';
  import { intlLocale, t } from '#lib/i18n/i18n.svelte.ts';
  import Button from './Button.svelte';
  import Chip from './Chip.svelte';
  import IconButton from './IconButton.svelte';
  import Menu from './Menu.svelte';
  import type { MenuItem } from './menu.ts';
  import Popover from './Popover.svelte';
  import { toast } from './toast.svelte.ts';
  import {
    DEFAULT_WIDTH,
    EMPTY,
    MAX_WIDTH,
    MIN_WIDTH,
    activePicks,
    changedParts,
    clampWidth,
    filterRows,
    isPrintable,
    loadFill,
    loadWidths,
    missingCount,
    moveFor,
    moveKey,
    nextSort,
    pickOptions,
    saveFill,
    saveWidths,
    setPick,
    shownColumns,
    sortRows,
    step,
    toCsv,
    togglePick,
    valuesOf,
    type Column,
    type EditPart,
    type Move,
    type Picks,
    type Pos,
    type TableSort
  } from './data-table.ts';

  let {
    rows,
    columns,
    rowKey,
    label,
    visible = $bindable(),
    sort = $bindable(null),
    picks = $bindable({}),
    editing = $bindable(false),
    storageKey,
    csvName,
    countText,
    loading = false,
    menu = [],
    printSummary,
    onreset,
    toolbar,
    chips,
    chooser,
    cell,
    empty,
    lean = false
  }: {
    rows: readonly R[];
    /** Every column that can be shown; `visible` says which, in order (fixed ones come first). */
    columns: readonly Column<R>[];
    rowKey: (row: R) => string;
    /** The table's accessible name, and the title when printed. */
    label: string;
    visible: string[];
    sort?: TableSort;
    picks?: Picks;
    /** «Rediger i tabellen» */
    editing?: boolean;
    /** Keeps dragged column widths in this browser. */
    storageKey?: string;
    /** The CSV file's name, before the date. */
    csvName: string;
    countText?: (shown: number, total: number) => string;
    loading?: boolean;
    /** More items for the ⋯ menu. */
    menu?: MenuItem[];
    /** Under the title when printed: what the table shows. */
    printSummary?: string;
    /** «Nullstill» clears the page's own filters (its chips) too. */
    onreset?: () => void;
    /** The page's controls, at the start of the toolbar. */
    toolbar?: Snippet;
    /** The page's chips (its own filters), before the column filters. */
    chips?: Snippet;
    /** More in the column chooser, under the columns. */
    chooser?: Snippet<[{ close: () => void }]>;
    /** A cell's content; default its values, one per line. Links in it open unless editing. */
    cell?: Snippet<[R, Column<R>]>;
    /** Instead of the table when there are no rows. */
    empty?: Snippet<[{ filtered: boolean }]>;
    /**
     * One row of tools for a table in a panel: the page's controls and chips, «Kolonner», ⋯.
     * «Rediger i tabellen» (with its tips) moves into ⋯; the width toggle and tips line go.
     */
    lean?: boolean;
  } = $props();

  const phone = new MediaQuery('(width <= 767px)');
  const uid = $props.id();

  let table = $state<HTMLTableElement>();
  let editorEl = $state<HTMLDivElement>();
  let widths = $state<Record<string, number>>(untrack(() => loadWidths(storageKey)));
  /** «Fyll bredden»: the widths are shares of the box, so there is never room left over. */
  let fill = $state(untrack(() => loadFill(storageKey)));
  /** The cell with focus, by keys, so it stays put when rows are sorted or filtered. */
  let active = $state<{ row: string; col: string } | null>(null);
  let lastPos: Pos = { row: 0, col: 0 };
  let editor = $state<{
    row: string;
    col: string;
    parts: EditPart[];
    values: string[];
    error: string | null;
  } | null>(null);
  /** What was typed into cells that are being saved, shown until the new data comes. */
  const pending = new SvelteMap<string, string[]>();
  let status = $state('');
  let pickQuery = $state('');
  let dragKey = $state<string | null>(null);

  const shown = $derived(shownColumns(columns, visible));
  const livePicks = $derived(activePicks(shown, picks));
  const filtered = $derived(filterRows(rows, shown, livePicks));
  const sorted = $derived.by(() => {
    const column = sort ? shown.find((c) => c.key === sort?.key) : undefined;
    return sort && column ? sortRows(filtered, column, sort.dir, intlLocale()) : filtered;
  });
  const missing = $derived(shown.map((c) => missingCount(filtered, c)));
  const movable = $derived(shown.filter((c) => !c.fixed));
  const hidden = $derived.by(() => {
    const groups: Record<string, Column<R>[]> = {};
    for (const c of columns) {
      if (c.fixed || visible.includes(c.key)) continue;
      (groups[c.group ?? ''] ??= []).push(c);
    }
    return Object.entries(groups);
  });
  const pickChips = $derived(
    Object.entries(livePicks).flatMap(([key, ticked]) => {
      const column = shown.find((c) => c.key === key);
      return column ? [{ column, ticked }] : [];
    })
  );
  const totalWidth = $derived(shown.reduce((sum, c) => sum + widthOf(c), 0));
  const pos = $derived.by((): Pos | null => {
    if (!active) return null;
    const a = active;
    const row = sorted.findIndex((r) => rowKey(r) === a.row);
    const col = shown.findIndex((c) => c.key === a.col);
    if (col < 0 || !sorted.length) return null;
    // A row that left (a filter no longer matches it): the one now in its place.
    return { row: row < 0 ? Math.min(lastPos.row, sorted.length - 1) : row, col };
  });
  const focusRow = $derived(pos?.row ?? 0);
  const focusCol = $derived(pos?.col ?? 0);

  /** How many px of column width one px on screen stands for (1 unless filling). */
  function scale(): number {
    return fill && table && table.offsetWidth ? totalWidth / table.offsetWidth : 1;
  }

  function toggleFill() {
    fill = !fill;
    saveFill(storageKey, fill);
  }

  function widthOf(c: Column<R>): number {
    return widths[c.key] ?? c.width ?? DEFAULT_WIDTH;
  }

  const cellId = (row: R, c: Column<R>) => `${rowKey(row)}\u0001${c.key}`;
  const pickText = (value: string) => (value === EMPTY ? t('ui.table.empty') : value);

  /** Why a cell cannot be changed, or null. */
  function lockOf(row: R, c: Column<R>): string | null {
    return c.locked?.(row) ?? (c.edit ? null : t('ui.table.readOnly'));
  }

  // ── Moving around ──

  function cellAt(p: Pos): HTMLElement | null {
    return table?.querySelector<HTMLElement>(`td[data-r="${p.row}"][data-c="${p.col}"]`) ?? null;
  }

  async function go(p: Pos, focus = true) {
    const row = sorted[p.row];
    const c = shown[p.col];
    if (!row || !c) return;
    active = { row: rowKey(row), col: c.key };
    lastPos = p;
    if (!focus) return;
    await tick();
    cellAt(p)?.focus();
  }

  function posOf(target: EventTarget | null): Pos | null {
    const td = target instanceof Element ? target.closest<HTMLElement>('td[data-r]') : null;
    if (!td) return null;
    return { row: Number(td.dataset.r), col: Number(td.dataset.c) };
  }

  function ongridkey(event: KeyboardEvent) {
    if (editor) return;
    const p = posOf(event.target);
    if (!p || (event.target as Element).tagName !== 'TD') return;
    const move = moveFor(event);
    if (move) {
      event.preventDefault();
      void go(step(p, move, sorted.length, shown.length));
      return;
    }
    if (event.key === 'Enter' && !editing) {
      // The cell's link, such as the person's page
      cellAt(p)?.querySelector('a')?.click();
      return;
    }
    if (!editing) return;
    if (event.key === 'Enter' || event.key === 'F2') {
      event.preventDefault();
      openEditor(p);
    } else if (isPrintable(event) && openEditor(p, event.key)) {
      event.preventDefault();
    }
  }

  function ongridclick(event: MouseEvent) {
    const p = posOf(event.target);
    if (!p || (event.target as Element).closest('.editor')) return;
    const row = sorted[p.row];
    const c = shown[p.col];
    if (editing && row && c && lockOf(row, c) === null) {
      // A link in a cell that is being filled in should not open
      event.preventDefault();
      openEditor(p);
      return;
    }
    if (editing && row && c) status = lockOf(row, c) ?? '';
    void go(p, false);
  }

  // ── Editing ──

  /** Opens a cell's editor, with a typed first character in place of its text. */
  function openEditor(p: Pos, typed?: string): boolean {
    const row = sorted[p.row];
    const c = shown[p.col];
    if (!row || !c) return false;
    void go(p, false);
    const lock = lockOf(row, c);
    if (lock || !c.edit) {
      status = lock ?? '';
      return false;
    }
    const parts = c.edit.parts(row);
    if (!parts.length) return false;
    const values = parts.map((part) => part.value);
    if (typed !== undefined) values[0] = typed;
    editor = { row: rowKey(row), col: c.key, parts, values, error: null };
    void focusEditor(0);
    return true;
  }

  async function focusEditor(index: number) {
    await tick();
    const input = editorEl?.querySelectorAll('input')[index];
    if (!input) return;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  function cancel() {
    editor = null;
    if (pos) void go(pos);
  }

  /** Saves the open cell and moves on (Enter, Tab), or stays (a click elsewhere). */
  async function commit(move: Move | null, refocus = true) {
    const ed = editor;
    if (!ed) return;
    const row = rows.find((r) => rowKey(r) === ed.row);
    const c = columns.find((col) => col.key === ed.col);
    if (!row || !c?.edit) {
      editor = null;
      return;
    }
    for (const [i, part] of ed.parts.entries()) {
      const value = (ed.values[i] ?? '').trim();
      const problem = value && value !== part.value.trim() ? c.edit.check?.(value, part) : null;
      if (problem) {
        editor = { ...ed, error: problem };
        if (refocus) void focusEditor(i);
        else status = problem;
        return;
      }
    }
    editor = null;
    const from = pos;
    if (refocus && from) {
      void go(move ? step(from, move, sorted.length, shown.length, true) : from);
    }
    const changed = changedParts(ed.parts, ed.values);
    if (!Object.keys(changed).length) return;
    const id = cellId(row, c);
    pending.set(id, ed.values.map((v) => v.trim()).filter(Boolean));
    status = t('ui.table.saving');
    try {
      await c.edit.save(row, changed);
      status = t('ui.table.saved', { column: c.label });
    } catch (err) {
      status = '';
      toast(t('ui.failed', { reason: errorText(err) }), {
        tone: 'bad'
      });
    } finally {
      pending.delete(id);
    }
  }

  function oneditorkey(event: KeyboardEvent) {
    if (!editor) return;
    const inputs = [...(editorEl?.querySelectorAll('input') ?? [])];
    const index = inputs.indexOf(event.target as HTMLInputElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      void commit(event.shiftKey ? 'up' : 'down');
    } else if (event.key === 'Tab') {
      // Between the inputs of a cell first, then on to the next cell
      const last = event.shiftKey ? index <= 0 : index >= inputs.length - 1;
      if (!last) return;
      event.preventDefault();
      void commit(event.shiftKey ? 'left' : 'right');
    }
  }

  function oneditorleave(event: FocusEvent) {
    if (editorEl && !editorEl.contains(event.relatedTarget as Node | null)) {
      void commit(null, false);
    }
  }

  // ── Columns ──

  function startResize(event: PointerEvent, c: Column<R>) {
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget as HTMLElement;
    const start = { x: event.clientX, width: widthOf(c) };
    const ratio = scale();
    handle.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => {
      widths = { ...widths, [c.key]: clampWidth(start.width + (e.clientX - start.x) * ratio) };
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      saveWidths(storageKey, widths);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }

  function onresizekey(event: KeyboardEvent, c: Column<R>, index: number) {
    const delta = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0;
    if (event.key === 'Enter') fit(c, index);
    else if (delta) widths = { ...widths, [c.key]: clampWidth(widthOf(c) + delta * scale()) };
    else return;
    event.preventDefault();
    saveWidths(storageKey, widths);
  }

  /** Double-click on the edge: as wide as the widest content. */
  function fit(c: Column<R>, index: number) {
    const parts = table?.querySelectorAll<HTMLElement>(
      `[data-c="${index}"] .inner > *, th[data-c="${index}"] .sort`
    );
    let widest = 0;
    for (const el of parts ?? []) widest = Math.max(widest, el.scrollWidth);
    // The header also holds the filter button, and every cell has padding
    widths = { ...widths, [c.key]: clampWidth(widest + 56) };
    saveWidths(storageKey, widths);
  }

  function ondrop(event: DragEvent, target: string) {
    event.preventDefault();
    if (dragKey && dragKey !== target) visible = moveKey(visible, dragKey, target);
    dragKey = null;
  }

  function ongripkey(event: KeyboardEvent, key: string) {
    const delta = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!delta) return;
    event.preventDefault();
    visible = moveKey(visible, key, delta);
    const button = event.currentTarget as HTMLElement;
    void tick().then(() => button.focus());
  }

  // ── The ⋯ menu ──

  function downloadCsv() {
    const csv = toCsv(
      shown.map((c) => c.label),
      sorted.map((row) => shown.map((c) => c.text(row)))
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${csvName}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const menuItems: MenuItem[] = $derived([
    ...(phone.current
      ? [
          { heading: t('ui.table.sortBy') },
          ...shown.map((c) => ({
            label: c.label,
            selected: sort?.key === c.key,
            hint: sort?.key === c.key ? t(`ui.table.${sort.dir}`) : undefined,
            onselect: () => (sort = nextSort(sort, c.key))
          })),
          { separator: true as const }
        ]
      : []),
    ...(lean
      ? [
          {
            label: t('ui.table.edit'),
            hint: phone.current ? undefined : t('ui.table.tips'),
            checked: editing,
            onselect: () => (editing = !editing)
          },
          { separator: true as const }
        ]
      : []),
    { label: t('ui.table.csv'), icon: Download, onselect: downloadCsv },
    { label: t('ui.table.print'), icon: Printer, onselect: () => print() },
    ...menu
  ]);

  const anyFilter = $derived(pickChips.length > 0 || Boolean(chips && onreset));
  const count = $derived(
    countText
      ? countText(sorted.length, rows.length)
      : sorted.length === rows.length
        ? t('ui.table.rows', { count: rows.length })
        : t('ui.table.count', { shown: sorted.length, total: rows.length })
  );

  function reset() {
    picks = {};
    onreset?.();
  }
</script>

{#snippet values(row: R, c: Column<R>)}
  {@const list = valuesOf(c, row)}
  {#each list as value, i (i)}<span class="line">{value}</span>{:else}<span class="none">
      –
    </span>{/each}
{/snippet}

{#snippet pickBox(c: Column<R>, close: () => void)}
  {@const options = pickOptions(rows, shown, livePicks, c.key, intlLocale())}
  {@const all = options.map((o) => o.value)}
  {@const ticked = livePicks[c.key]}
  {@const q = pickQuery.trim().toLowerCase()}
  <div class="pick">
    {#if options.length > 8}
      <input
        class="pick-search"
        type="search"
        placeholder={t('ui.table.search')}
        aria-label={t('ui.table.search')}
        bind:value={pickQuery}
      />
    {/if}
    <label class="opt all">
      <input
        type="checkbox"
        checked={!ticked}
        onchange={() => (picks = setPick(picks, c.key, ticked ? null : [], all))}
      />
      <span>{t('ui.table.all')}</span>
    </label>
    <div class="opts">
      {#each options.filter((o) => !q || pickText(o.value)
            .toLowerCase()
            .includes(q)) as o (o.value)}
        <label class="opt">
          <input
            type="checkbox"
            checked={!ticked || ticked.includes(o.value)}
            onchange={() => (picks = togglePick(picks, c.key, o.value, all))}
          />
          <span class:muted={o.value === EMPTY}>{pickText(o.value)}</span>
          <span class="n">{o.count}</span>
        </label>
      {/each}
    </div>
    {#if ticked}
      <div class="pick-foot">
        <Button
          size="sm"
          variant="ghost"
          onclick={() => {
            picks = setPick(picks, c.key, null);
            close();
          }}
        >
          {t('ui.table.clearFilter')}
        </Button>
      </div>
    {/if}
  </div>
{/snippet}

<div class="data-table" class:editing class:lean>
  <div class="bar">
    {@render toolbar?.()}
    {#if lean}{@render chips?.()}{/if}
    <span class="spacer"></span>
    <span class="count" aria-live="polite">{count}</span>
    {#if !lean}
      <Button size="sm" icon={Pencil} pressed={editing} onclick={() => (editing = !editing)}>
        {t('ui.table.edit')}
      </Button>
    {/if}
    <Popover
      label={t('ui.table.columns')}
      align="end"
      width="20rem"
      onclose={() => (dragKey = null)}
    >
      {#snippet trigger(props)}
        <Button size="sm" icon={Columns3} {...props}>{t('ui.table.columns')}</Button>
      {/snippet}
      {#snippet children({ close }: { close: () => void })}
        <div class="chooser">
          <p class="heading">{t('ui.table.shown')}</p>
          <ul class="order">
            {#each movable as c (c.key)}
              <li
                draggable="true"
                class:dragging={dragKey === c.key}
                ondragstart={(e) => {
                  dragKey = c.key;
                  e.dataTransfer?.setData('text/plain', c.key);
                }}
                ondragover={(e) => e.preventDefault()}
                ondrop={(e) => ondrop(e, c.key)}
                ondragend={() => (dragKey = null)}
              >
                <button
                  type="button"
                  class="grip"
                  aria-label={t('ui.table.move', { column: c.label })}
                  title={t('ui.table.moveHint')}
                  onkeydown={(e) => ongripkey(e, c.key)}
                >
                  <GripVertical />
                </button>
                <span class="name">{c.label}</span>
                <button
                  type="button"
                  class="hide"
                  aria-label={t('ui.table.hide', { column: c.label })}
                  title={t('ui.table.hide', { column: c.label })}
                  onclick={() => (visible = visible.filter((k) => k !== c.key))}
                >
                  <X />
                </button>
              </li>
            {/each}
          </ul>
          {#each hidden as [group, list] (group)}
            <p class="heading">{group || t('ui.table.more')}</p>
            <ul class="add">
              {#each list as c (c.key)}
                <li>
                  <button type="button" onclick={() => (visible = [...visible, c.key])}>
                    <Plus />
                    <span>{c.label}</span>
                  </button>
                </li>
              {/each}
            </ul>
          {/each}
          {@render chooser?.({ close })}
        </div>
      {/snippet}
    </Popover>
    {#if !phone.current && !lean}
      <IconButton
        icon={fill ? UnfoldHorizontal : FoldHorizontal}
        label={fill ? t('ui.table.fillOn') : t('ui.table.fillOff')}
        variant="secondary"
        size="sm"
        aria-pressed={fill}
        onclick={toggleFill}
      />
    {/if}
    <Menu items={menuItems} label={t('ui.moreActions')}>
      {#snippet trigger(props)}
        <IconButton icon={Ellipsis} label={t('ui.moreActions')} variant="secondary" {...props} />
      {/snippet}
    </Menu>
  </div>

  {#if (chips && !lean) || pickChips.length}
    <div class="chips">
      {#if !lean}{@render chips?.()}{/if}
      {#each pickChips as { column, ticked } (column.key)}
        <Chip
          label={`${column.label}: ${
            ticked.length === 1
              ? pickText(ticked[0] ?? '')
              : t('ui.table.picked', { count: ticked.length })
          }`}
          onremove={() => (picks = setPick(picks, column.key, null))}
        />
      {/each}
      {#if anyFilter}
        <Button size="sm" variant="ghost" onclick={reset}>{t('ui.table.reset')}</Button>
      {/if}
    </div>
  {/if}

  <div class="print-head">
    <h1>{label}</h1>
    {#if printSummary}<p>{printSummary}</p>{/if}
  </div>

  <div class="scroll" style:--first-w="{shown[0] ? widthOf(shown[0]) : 0}px">
    {#if rows.length || !empty}
      <table
        bind:this={table}
        role="grid"
        aria-label={label}
        aria-rowcount={sorted.length + 1}
        aria-busy={loading}
        style:width={fill ? '100%' : `${totalWidth}px`}
        onkeydown={ongridkey}
        onclick={ongridclick}
      >
        <colgroup>
          {#each shown as c (c.key)}
            <col style:width={fill ? `${(widthOf(c) / totalWidth) * 100}%` : `${widthOf(c)}px`} />
          {/each}
        </colgroup>
        <thead>
          <tr>
            {#each shown as c, ci (c.key)}
              {@const dir = sort?.key === c.key ? sort.dir : null}
              <th
                scope="col"
                data-c={ci}
                class:numeric={c.numeric}
                aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}
              >
                <div class="head">
                  <button type="button" class="sort" onclick={() => (sort = nextSort(sort, c.key))}>
                    <span>{c.label}</span>
                    {#if dir === 'asc'}<ArrowUp />{:else if dir === 'desc'}<ArrowDown />{/if}
                  </button>
                  <Popover
                    label={t('ui.table.filter', { column: c.label })}
                    width="16rem"
                    onclose={() => (pickQuery = '')}
                  >
                    {#snippet trigger(props)}
                      <button
                        type="button"
                        class="funnel"
                        class:on={Boolean(livePicks[c.key])}
                        aria-label={t('ui.table.filter', { column: c.label })}
                        title={t('ui.table.filter', { column: c.label })}
                        {...props}
                      >
                        <Funnel />
                      </button>
                    {/snippet}
                    {#snippet children({ close }: { close: () => void })}{@render pickBox(
                        c,
                        close
                      )}{/snippet}
                  </Popover>
                </div>
                {#if missing[ci]}
                  <button
                    type="button"
                    class="missing"
                    title={t('ui.table.missingHint')}
                    onclick={() => (picks = setPick(picks, c.key, [EMPTY]))}
                  >
                    {t('ui.table.missing', { count: missing[ci] ?? 0 })}
                  </button>
                {/if}
                <!-- A focusable separator is a splitter widget (WAI-ARIA), which Svelte does not know. -->
                <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
                <div
                  class="resize"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={t('ui.table.width', { column: c.label })}
                  aria-valuenow={widthOf(c)}
                  aria-valuemin={MIN_WIDTH}
                  aria-valuemax={MAX_WIDTH}
                  tabindex="0"
                  title={t('ui.table.widthHint')}
                  onpointerdown={(e) => startResize(e, c)}
                  ondblclick={() => fit(c, ci)}
                  onkeydown={(e) => onresizekey(e, c, ci)}
                ></div>
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each sorted as row, ri (rowKey(row))}
            <tr>
              {#each shown as c, ci (c.key)}
                {@const id = cellId(row, c)}
                {@const lock = editing ? lockOf(row, c) : null}
                {@const open = editor?.row === rowKey(row) && editor.col === c.key}
                {@const saving = pending.get(id)}
                <td
                  role="gridcell"
                  data-r={ri}
                  data-c={ci}
                  data-label={c.label}
                  tabindex={ri === focusRow && ci === focusCol ? 0 : -1}
                  class:numeric={c.numeric}
                  class:locked={lock !== null}
                  class:open
                  aria-readonly={editing ? lock !== null : undefined}
                  title={lock ?? undefined}
                >
                  <div class="inner">
                    {#if saving}
                      {#each saving as value, i (i)}<span class="line saving">{value}</span>{/each}
                    {:else if cell}
                      {@render cell(row, c)}
                    {:else}
                      {@render values(row, c)}
                    {/if}
                  </div>
                  {#if open && editor}
                    <!-- The keys of the inputs inside: Enter, Tab and Escape save, move or cancel. -->
                    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
                    <div
                      class="editor"
                      bind:this={editorEl}
                      role="group"
                      aria-label={c.label}
                      onkeydown={oneditorkey}
                      onfocusout={oneditorleave}
                    >
                      {#each editor.parts as part, i (part.key)}
                        <label class="part">
                          {#if editor.parts.length > 1 || part.label}
                            <span class="part-label">{part.label ?? ''}</span>
                          {/if}
                          <input
                            bind:value={editor.values[i]}
                            placeholder={part.placeholder}
                            aria-label={part.label ? `${c.label}, ${part.label}` : c.label}
                            aria-invalid={editor.error ? true : undefined}
                            aria-describedby={editor.error ? `${uid}-error` : undefined}
                          />
                        </label>
                      {/each}
                      {#if editor.error}
                        <p class="error" id="{uid}-error">{editor.error}</p>
                      {/if}
                    </div>
                  {/if}
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    {#if !sorted.length && !loading}
      <div class="nothing">
        {#if empty}
          {@render empty({ filtered: rows.length > 0 })}
        {:else}
          <p>{t(rows.length ? 'ui.table.noMatch' : 'ui.table.none')}</p>
        {/if}
      </div>
    {/if}
  </div>

  {#if editing && !phone.current && !lean}
    <p class="tips">{t('ui.table.tips')}</p>
  {/if}
  <p class="sr-only" role="status">{status}</p>
</div>

<style>
  .data-table {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .bar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    padding: var(--s3) var(--s4);
    border-bottom: var(--hairline) solid var(--border);
    background: var(--surface);
  }

  .lean .bar {
    padding: var(--s2) var(--s3);
  }

  .spacer {
    flex: 1;
  }

  .count {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .chips {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    padding: var(--s2) var(--s4);
    border-bottom: var(--hairline) solid var(--border);
    background: var(--surface);
  }

  /* The one scrolling box: the page around it stays still */
  .scroll {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: auto;
    background: var(--bg);
    scroll-padding: 4.5rem 0 0 var(--first-w);
  }

  table {
    border-collapse: separate;
    border-spacing: 0;
    table-layout: fixed;
    background: var(--surface);
    font-size: var(--t-sm);
  }

  th,
  td {
    position: relative;
    padding: 0;
    border-right: var(--hairline) solid var(--border);
    border-bottom: var(--hairline) solid var(--border);
    background: var(--surface);
    outline: none;
    text-align: left;
    vertical-align: top;
  }

  th {
    position: sticky;
    top: 0;
    z-index: 2;
    padding: var(--s2) var(--s3) var(--s1);
    background: var(--surface-2);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-weight: 600;
  }

  th:first-child,
  td:first-child {
    position: sticky;
    left: 0;
    z-index: 1;
    border-right-color: var(--border-strong);
  }

  td:first-child {
    background: var(--surface);
  }

  th:first-child {
    z-index: 3;
  }

  .head {
    display: flex;
    align-items: center;
    gap: var(--s1);
    min-height: 22px;
  }

  .sort {
    display: inline-flex;
    flex: 1;
    align-items: center;
    gap: var(--s1);
    min-width: 0;
    color: inherit;
    font: inherit;
    text-align: left;
  }

  .sort span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sort :global(svg) {
    flex: none;
    width: 14px;
    height: 14px;
    color: var(--primary);
  }

  /* The filter button shows on hover, and always when the column is filtered */
  .funnel {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: var(--radius-sm);
    color: var(--text-3);
    opacity: 0;
  }

  .funnel:hover {
    background: var(--surface);
    color: var(--text);
  }

  .funnel:focus-visible,
  .funnel[aria-expanded='true'] {
    opacity: 1;
  }

  .funnel.on {
    background: var(--primary-subtle);
    color: var(--primary);
    opacity: 1;
  }

  th:hover .funnel {
    opacity: 1;
  }

  .funnel :global(svg) {
    width: 13px;
    height: 13px;
  }

  .missing {
    color: var(--warn);
    font-size: var(--t-2xs);
    font-weight: 550;
  }

  .missing:hover {
    text-decoration: underline;
  }

  .resize {
    position: absolute;
    top: 0;
    right: -4px;
    bottom: 0;
    z-index: 1;
    width: 8px;
    cursor: col-resize;
    touch-action: none;
  }

  .resize:hover,
  .resize:focus-visible {
    background: var(--primary-subtle);
  }

  .inner {
    display: grid;
    padding: 7px var(--s3);
    overflow: hidden;
  }

  .inner > :global(*) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .numeric {
    text-align: right;
  }

  .none {
    color: var(--text-3);
  }

  .saving {
    color: var(--text-3);
  }

  td:focus {
    box-shadow: inset 0 0 0 2px var(--primary);
  }

  tbody tr:hover td {
    background: var(--surface-hover);
  }

  .editing td.locked {
    background: var(--surface-2);
    color: var(--text-2);
    cursor: not-allowed;
  }

  .editing td:not(.locked) {
    cursor: cell;
  }

  td.open {
    z-index: 4;
  }

  .editor {
    position: absolute;
    top: -1px;
    left: -1px;
    display: grid;
    gap: var(--s1);
    min-width: calc(100% + 2px);
    padding: 3px;
    border: 2px solid var(--primary);
    border-radius: var(--radius-sm);
    background: var(--surface);
    box-shadow: var(--shadow-lg);
  }

  .part {
    display: grid;
    grid-template-columns: auto minmax(8rem, 1fr);
    align-items: center;
    gap: var(--s2);
  }

  .part:not(:has(.part-label)),
  .part:has(.part-label:empty) {
    grid-template-columns: minmax(8rem, 1fr);
  }

  .part-label {
    max-width: 9rem;
    overflow: hidden;
    color: var(--text-2);
    font-size: var(--t-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .part input {
    width: 100%;
    padding: 3px 6px;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    outline: none;
  }

  .part + .part input {
    border-top: var(--hairline) solid var(--border);
  }

  .error {
    padding: 2px 6px;
    color: var(--bad);
    font-size: var(--t-xs);
  }

  .nothing {
    display: grid;
    place-items: center;
    padding: var(--s10) var(--s4);
    color: var(--text-2);
  }

  .tips {
    flex-shrink: 0;
    padding: var(--s2) var(--s4);
    border-top: var(--hairline) solid var(--border);
    background: var(--surface);
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  .print-head {
    display: none;
  }

  /* The column filter */
  .pick {
    display: grid;
    gap: var(--s1);
  }

  .pick-search {
    width: 100%;
    margin-bottom: var(--s1);
    padding: 5px var(--s2);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    font: inherit;
  }

  .opts {
    display: grid;
    max-height: 16rem;
    overflow: auto;
  }

  .opt {
    display: flex;
    align-items: center;
    gap: var(--s2);
    padding: 4px var(--s1);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }

  .opt:hover {
    background: var(--surface-2);
  }

  .opt span:first-of-type {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .opt input[type='checkbox'] {
    accent-color: var(--primary);
  }

  .opt.all {
    border-bottom: var(--hairline) solid var(--border);
    border-radius: 0;
  }

  .muted {
    color: var(--text-2);
    font-style: italic;
  }

  .n {
    color: var(--text-3);
    font-size: var(--t-xs);
    font-variant-numeric: tabular-nums;
  }

  .pick-foot {
    display: flex;
    justify-content: flex-end;
    padding-top: var(--s1);
    border-top: var(--hairline) solid var(--border);
  }

  /* The column chooser */
  .heading {
    margin: var(--s2) 0 var(--s1);
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
  }

  .heading:first-child {
    margin-top: 0;
  }

  .order,
  .add {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .order li {
    display: flex;
    align-items: center;
    gap: var(--s1);
    padding: 2px 0;
    border-radius: var(--radius-sm);
  }

  .order li.dragging {
    opacity: 0.5;
  }

  .order .name {
    flex: 1;
  }

  .grip,
  .hide {
    display: inline-grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: var(--radius-sm);
    color: var(--text-3);
  }

  .grip {
    cursor: grab;
  }

  .grip:hover,
  .hide:hover {
    background: var(--surface-2);
    color: var(--text);
  }

  .grip :global(svg),
  .hide :global(svg),
  .add :global(svg) {
    width: 14px;
    height: 14px;
  }

  .add button {
    display: flex;
    align-items: center;
    gap: var(--s2);
    width: 100%;
    padding: 5px var(--s1);
    border-radius: var(--radius-sm);
    color: var(--text);
    text-align: left;
  }

  .add button:hover {
    background: var(--surface-2);
  }

  .add :global(svg) {
    color: var(--text-3);
  }

  /* A phone: one card per row, the first column as its title */
  @media (width <= 767px) {
    .scroll {
      padding: var(--s3);
    }

    table,
    tbody,
    tr {
      display: block;
      width: auto !important;
    }

    table {
      background: none;
    }

    colgroup,
    thead {
      display: none;
    }

    tr {
      margin-bottom: var(--s3);
      padding: var(--s2) 0;
      border: var(--hairline) solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
    }

    td {
      position: relative;
      display: grid;
      grid-template-columns: 7.5rem minmax(0, 1fr);
      border: 0;
      background: none;
    }

    td::before {
      padding: 7px 0 7px var(--s3);
      color: var(--text-2);
      font-size: var(--t-xs);
      content: attr(data-label);
    }

    td:first-child {
      position: relative;
      grid-template-columns: minmax(0, 1fr);
      font-size: var(--t-md);
      font-weight: 600;
    }

    td:first-child::before {
      display: none;
    }

    tbody tr:hover td {
      background: none;
    }

    .inner > :global(*) {
      white-space: normal;
    }
  }

  @media print {
    .bar,
    .chips,
    .tips,
    .resize,
    .funnel,
    .missing {
      display: none;
    }

    .print-head {
      display: block;
      margin-bottom: var(--s3);
    }

    .print-head h1 {
      font-size: var(--t-xl);
    }

    .print-head p {
      color: var(--text-2);
      font-size: var(--t-sm);
    }

    .data-table,
    .scroll {
      display: block;
      overflow: visible;
      background: none;
    }

    table {
      width: 100% !important;
      table-layout: auto;
    }

    th,
    td:first-child,
    th:first-child {
      position: static;
    }

    .inner > :global(*) {
      white-space: normal;
    }
  }
</style>
