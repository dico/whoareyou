// The data table's logic without the DOM (DataTable.svelte): columns, sorting, the filters in
// the column headers with «(Tom)», «N mangler», moving around the grid and CSV.
// In a .ts module so pages see the types and the rules are unit tested (data-table.test.ts).

/** The «(Tom)» choice in a header filter: rows without a value in that column. */
export const EMPTY = '\u0000';

export type SortDir = 'asc' | 'desc';
export type TableSort = { key: string; dir: SortDir } | null;
/** The header filters: for each column key, the values that are ticked. */
export type Picks = Record<string, string[]>;

/** One input in a cell's editor. A cell can have several: two parents' phone numbers. */
export type EditPart = {
  /** Unique within the cell; the save gets the changed parts by key. */
  key: string;
  /** Before the input when the cell has more than one part (whose number, which number). */
  label?: string;
  value: string;
  placeholder?: string;
};

export type CellEdit<R> = {
  parts: (row: R) => EditPart[];
  /** Saves the parts that changed, by key, the text trimmed. Throws when it fails. */
  save: (row: R, changed: Record<string, string>) => Promise<void>;
  /** What is wrong with a value, or null when it can be saved. */
  check?: (value: string, part: EditPart) => string | null;
};

export type Column<R> = {
  key: string;
  label: string;
  /** The heading it is listed under in the column chooser. */
  group?: string;
  /** The cell as text: for CSV, sorting and searching. */
  text: (row: R) => string;
  /**
   * What the header filter lists and «mangler» counts: one entry per value for a list
   * (each phone number, each group), none when the cell is empty. Default: the text.
   */
  values?: (row: R) => string[];
  /** Sorts by this instead of the text. Empty (null or '') always goes last. */
  sortValue?: (row: R) => string | number | null;
  /** Can be changed in the table. */
  edit?: CellEdit<R>;
  /** Why this row's cell cannot be changed, or null when it can (or the column has no edit). */
  locked?: (row: R) => string | null;
  /** Width in px until someone drags it. */
  width?: number;
  /** First, always shown, and kept in view when the table scrolls sideways. */
  fixed?: boolean;
  /** Numbers: right-aligned. */
  numeric?: boolean;
  /** Counted in «N mangler». Default yes; off for what is worked out, such as age. */
  missing?: boolean;
};

export const DEFAULT_WIDTH = 180;
export const MIN_WIDTH = 56;
export const MAX_WIDTH = 720;

export function valuesOf<R>(column: Column<R>, row: R): string[] {
  if (column.values) return column.values(row);
  const text = column.text(row);
  return text.trim() ? [text] : [];
}

/** Whether a row passes the header filters, leaving out one column's (for its own list). */
export function passes<R>(
  row: R,
  columns: readonly Column<R>[],
  picks: Picks,
  except?: string
): boolean {
  for (const column of columns) {
    const ticked = picks[column.key];
    if (!ticked || column.key === except) continue;
    const values = valuesOf(column, row);
    const hit = values.length ? values.some((v) => ticked.includes(v)) : ticked.includes(EMPTY);
    if (!hit) return false;
  }
  return true;
}

export function filterRows<R>(
  rows: readonly R[],
  columns: readonly Column<R>[],
  picks: Picks
): R[] {
  return rows.filter((row) => passes(row, columns, picks));
}

/** Header filters that belong to a shown column; the rest are kept but do nothing. */
export function activePicks<R>(columns: readonly Column<R>[], picks: Picks): Picks {
  const keys = new Set(columns.map((c) => c.key));
  return Object.fromEntries(Object.entries(picks).filter(([key]) => keys.has(key)));
}

export type PickOption = { value: string; count: number };

/**
 * The choices in a column's filter: each value and how many rows have it, counted among
 * the rows the other filters let through. «(Tom)» first, then by name.
 */
export function pickOptions<R>(
  rows: readonly R[],
  columns: readonly Column<R>[],
  picks: Picks,
  key: string,
  locale: string
): PickOption[] {
  const column = columns.find((c) => c.key === key);
  if (!column) return [];
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!passes(row, columns, picks, key)) continue;
    const values = valuesOf(column, row);
    for (const value of values.length ? new Set(values) : [EMPTY]) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  // Ticked values stay in the list even when no row has them any more, so they can be unticked.
  for (const value of picks[key] ?? []) if (!counts.has(value)) counts.set(value, 0);
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) =>
      a.value === EMPTY ? -1 : b.value === EMPTY ? 1 : collator.compare(a.value, b.value)
    );
}

/**
 * Ticks or unticks one value. No filter means all are ticked; ticking the last one that was
 * missing removes the filter again.
 */
export function togglePick(
  picks: Picks,
  key: string,
  value: string,
  all: readonly string[]
): Picks {
  const ticked = new Set(picks[key] ?? all);
  if (ticked.has(value)) ticked.delete(value);
  else ticked.add(value);
  return setPick(picks, key, [...ticked], all);
}

/** Sets a column's ticked values; all of them is the same as no filter. */
export function setPick(
  picks: Picks,
  key: string,
  ticked: readonly string[] | null,
  all: readonly string[] = []
): Picks {
  const next = { ...picks };
  if (ticked === null || (all.length > 0 && all.every((v) => ticked.includes(v)))) {
    delete next[key];
  } else {
    next[key] = [...ticked];
  }
  return next;
}

const isEmpty = (v: string | number | null) => v === null || v === '';

/** Rows in order of one column; empty last both ways, and ties keep their order. */
export function sortRows<R>(
  rows: readonly R[],
  column: Column<R> | undefined,
  dir: SortDir,
  locale: string
): R[] {
  if (!column) return [...rows];
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const key = column.sortValue ?? ((row: R) => column.text(row).trim() || null);
  const sign = dir === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, value: key(row) }))
    .sort((a, b) => {
      if (isEmpty(a.value) || isEmpty(b.value)) {
        return isEmpty(a.value) === isEmpty(b.value)
          ? a.index - b.index
          : isEmpty(a.value)
            ? 1
            : -1;
      }
      const diff =
        typeof a.value === 'number' && typeof b.value === 'number'
          ? a.value - b.value
          : collator.compare(String(a.value), String(b.value));
      return diff * sign || a.index - b.index;
    })
    .map((x) => x.row);
}

/** A click on a column header: ascending, then descending, then back to the usual order. */
export function nextSort(sort: TableSort, key: string): TableSort {
  if (sort?.key !== key) return { key, dir: 'asc' };
  return sort.dir === 'asc' ? { key, dir: 'desc' } : null;
}

/** How many of the rows have nothing in the column (the «who am I missing?» answer). */
export function missingCount<R>(rows: readonly R[], column: Column<R>): number {
  if (column.missing === false) return 0;
  return rows.filter((row) => valuesOf(column, row).length === 0).length;
}

/** The shown columns: fixed ones first, then the rest in the order of `visible`. */
export function shownColumns<R>(columns: readonly Column<R>[], visible: readonly string[]) {
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const fixed = columns.filter((c) => c.fixed);
  const rest = visible.flatMap((key) => {
    const column = byKey.get(key);
    return column && !column.fixed ? [column] : [];
  });
  return [...fixed, ...rest];
}

/** Moves a key one step (or to another key's place) in an ordered list. */
export function moveKey(list: readonly string[], key: string, to: number | string): string[] {
  const from = list.indexOf(key);
  if (from < 0) return [...list];
  const target = typeof to === 'string' ? list.indexOf(to) : from + to;
  if (target < 0 || target >= list.length || target === from) return [...list];
  const next = list.filter((k) => k !== key);
  next.splice(target, 0, key);
  return next;
}

export type Pos = { row: number; col: number };
export type Move = 'up' | 'down' | 'left' | 'right' | 'home' | 'end' | 'top' | 'bottom';

/** Moves within rows × cols. Right from the last column goes on to the next row (Tab). */
export function step(pos: Pos, move: Move, rows: number, cols: number, wrap = false): Pos {
  const clamp = (n: number, max: number) => Math.max(0, Math.min(max - 1, n));
  switch (move) {
    case 'up':
      return { row: clamp(pos.row - 1, rows), col: pos.col };
    case 'down':
      return { row: clamp(pos.row + 1, rows), col: pos.col };
    case 'left':
      if (wrap && pos.col === 0 && pos.row > 0) return { row: pos.row - 1, col: cols - 1 };
      return { row: pos.row, col: clamp(pos.col - 1, cols) };
    case 'right':
      if (wrap && pos.col === cols - 1 && pos.row < rows - 1) return { row: pos.row + 1, col: 0 };
      return { row: pos.row, col: clamp(pos.col + 1, cols) };
    case 'home':
      return { row: pos.row, col: 0 };
    case 'end':
      return { row: pos.row, col: cols - 1 };
    case 'top':
      return { row: 0, col: pos.col };
    case 'bottom':
      return { row: rows - 1, col: pos.col };
  }
}

/** The move for a key in the grid (not while editing), or null. */
export function moveFor(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'>): Move | null {
  const mod = event.ctrlKey || event.metaKey;
  switch (event.key) {
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    case 'Home':
      return mod ? 'top' : 'home';
    case 'End':
      return mod ? 'bottom' : 'end';
    default:
      return null;
  }
}

/** A key that types a character (starts editing a cell with it). */
export function isPrintable(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>
): boolean {
  return event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
}

/** The parts whose text changed, trimmed, by key. */
export function changedParts(parts: readonly EditPart[], values: readonly string[]) {
  const changed: Record<string, string> = {};
  parts.forEach((part, i) => {
    const value = (values[i] ?? '').trim();
    if (value !== part.value.trim()) changed[part.key] = value;
  });
  return changed;
}

/**
 * A cell as CSV. Text that a spreadsheet would read as a formula (= + - @, or a tab or line
 * break first) gets ' in front, so a name like «=HYPERLINK(…)» stays text (CSV injection).
 * A plain number, negative ones too, is left as it is.
 */
export function csvCell(value: string): string {
  const formula = /^[=+\-@\t\r\n]/.test(value) && !/^-?\d[\d\s.,]*$/.test(value);
  const safe = formula ? `'${value}` : value;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV that Excel opens right in Norwegian: semicolons, CRLF and a byte order mark. */
export function toCsv(header: readonly string[], lines: readonly (readonly string[])[]): string {
  return '﻿' + [header, ...lines].map((row) => row.map(csvCell).join(';')).join('\r\n');
}

/** Saves the CSV as «<fileName>.csv» (characters a file name can't hold become -). */
export function downloadCsv(fileName: string, csv: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = `${fileName.replace(/[\\/:*?"<>|]+/g, '-')}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** The widths someone dragged, kept per table in localStorage. */
export function loadWidths(storageKey: string | undefined): Record<string, number> {
  if (!storageKey) return {};
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(`way2-table:${storageKey}`) ?? '{}');
    if (!saved || typeof saved !== 'object') return {};
    return Object.fromEntries(
      Object.entries(saved).filter(
        (e): e is [string, number] => typeof e[1] === 'number' && e[1] >= MIN_WIDTH
      )
    );
  } catch {
    return {};
  }
}

export function saveWidths(storageKey: string | undefined, widths: Record<string, number>) {
  if (!storageKey) return;
  const key = `way2-table:${storageKey}`;
  if (Object.keys(widths).length) localStorage.setItem(key, JSON.stringify(widths));
  else localStorage.removeItem(key);
}

/** «Fyll bredden»: whether the table fills its box, kept per table; on unless turned off. */
export function loadFill(storageKey: string | undefined): boolean {
  if (!storageKey) return true;
  try {
    return localStorage.getItem(`way2-table-fill:${storageKey}`) !== '0';
  } catch {
    return true;
  }
}

export function saveFill(storageKey: string | undefined, fill: boolean) {
  if (!storageKey) return;
  const key = `way2-table-fill:${storageKey}`;
  if (fill) localStorage.removeItem(key);
  else localStorage.setItem(key, '0');
}

export const clampWidth = (w: number) => Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w)));
