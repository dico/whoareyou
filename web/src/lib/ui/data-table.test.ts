import { describe, expect, it, vi } from 'vitest';
import {
  EMPTY,
  activePicks,
  changedParts,
  filterRows,
  isPrintable,
  loadFill,
  loadWidths,
  saveFill,
  missingCount,
  moveFor,
  moveKey,
  nextSort,
  pickOptions,
  setPick,
  shownColumns,
  sortRows,
  step,
  toCsv,
  togglePick,
  type Column
} from './data-table.ts';

type Person = { name: string; phones: string[]; age: number | null; town: string };

const people: Person[] = [
  { name: 'Kari', phones: ['111'], age: 40, town: 'Trondheim' },
  { name: 'Ola', phones: [], age: null, town: 'Oslo' },
  { name: 'Åse', phones: ['222', '333'], age: 8, town: 'Trondheim' },
  { name: 'emil', phones: [], age: 12, town: '' }
];

const name: Column<Person> = { key: 'name', label: 'Navn', text: (p) => p.name, fixed: true };
const phone: Column<Person> = {
  key: 'phone',
  label: 'Telefon',
  text: (p) => p.phones.join(', '),
  values: (p) => p.phones
};
const age: Column<Person> = {
  key: 'age',
  label: 'Alder',
  text: (p) => (p.age === null ? '' : String(p.age)),
  sortValue: (p) => p.age,
  missing: false
};
const town: Column<Person> = { key: 'town', label: 'Sted', text: (p) => p.town };
const columns = [name, phone, age, town];
const names = (rows: Person[]) => rows.map((p) => p.name);

describe('header filters', () => {
  it('keeps rows with a ticked value; «(Tom)» is the rows without one', () => {
    expect(names(filterRows(people, columns, { phone: ['222'] }))).toEqual(['Åse']);
    expect(names(filterRows(people, columns, { phone: [EMPTY] }))).toEqual(['Ola', 'emil']);
    expect(names(filterRows(people, columns, { phone: [EMPTY], town: ['Oslo'] }))).toEqual(['Ola']);
    expect(filterRows(people, columns, { phone: [] })).toEqual([]);
  });

  it('lists each value once per row, counted among what the other filters let through', () => {
    const options = pickOptions(people, columns, { town: ['Trondheim'] }, 'phone', 'nb-NO');
    expect(options).toEqual([
      { value: '111', count: 1 },
      { value: '222', count: 1 },
      { value: '333', count: 1 }
    ]);
    expect(pickOptions(people, columns, {}, 'town', 'nb-NO')).toEqual([
      { value: EMPTY, count: 1 },
      { value: 'Oslo', count: 1 },
      { value: 'Trondheim', count: 2 }
    ]);
    // A ticked value no row has any more stays, so it can be unticked
    expect(pickOptions(people, columns, { town: ['Bergen'] }, 'town', 'nb-NO')).toContainEqual({
      value: 'Bergen',
      count: 0
    });
  });

  it('unticking from «all» keeps the rest; ticking all again removes the filter', () => {
    const all = ['111', '222', '333', EMPTY];
    const one = togglePick({}, 'phone', EMPTY, all);
    expect(one.phone).toEqual(['111', '222', '333']);
    expect(togglePick(one, 'phone', EMPTY, all)).toEqual({});
    expect(setPick({ phone: ['111'] }, 'phone', null)).toEqual({});
    expect(setPick({}, 'phone', [], all)).toEqual({ phone: [] });
  });

  it('ignores filters on columns that are not shown', () => {
    expect(activePicks([name, phone], { phone: ['111'], town: ['Oslo'] })).toEqual({
      phone: ['111']
    });
  });
});

describe('sorting and «mangler»', () => {
  it('sorts text the Norwegian way and numbers as numbers, with empty last both ways', () => {
    expect(names(sortRows(people, name, 'asc', 'nb-NO'))).toEqual(['emil', 'Kari', 'Ola', 'Åse']);
    expect(names(sortRows(people, age, 'asc', 'nb-NO'))).toEqual(['Åse', 'emil', 'Kari', 'Ola']);
    expect(names(sortRows(people, age, 'desc', 'nb-NO'))).toEqual(['Kari', 'emil', 'Åse', 'Ola']);
    expect(names(sortRows(people, town, 'desc', 'nb-NO'))).toEqual(['Kari', 'Åse', 'Ola', 'emil']);
  });

  it('goes ascending, descending and back to the usual order', () => {
    expect(nextSort(null, 'age')).toEqual({ key: 'age', dir: 'asc' });
    expect(nextSort({ key: 'age', dir: 'asc' }, 'age')).toEqual({ key: 'age', dir: 'desc' });
    expect(nextSort({ key: 'age', dir: 'desc' }, 'age')).toBeNull();
    expect(nextSort({ key: 'age', dir: 'desc' }, 'name')).toEqual({ key: 'name', dir: 'asc' });
  });

  it('counts the empty cells, except in columns that are worked out', () => {
    expect(missingCount(people, phone)).toBe(2);
    expect(missingCount(people, town)).toBe(1);
    expect(missingCount(people, age)).toBe(0);
  });
});

describe('columns', () => {
  it('shows fixed columns first, then the chosen ones in order', () => {
    const keys = shownColumns(columns, ['town', 'phone', 'name', 'gone']).map((c) => c.key);
    expect(keys).toEqual(['name', 'town', 'phone']);
  });

  it("moves a column a step, or to another column's place", () => {
    expect(moveKey(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moveKey(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveKey(['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'c', 'a']);
    expect(moveKey(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
  });

  it('reads saved widths and drops what is not a width', () => {
    const store = new Map<string, string>([
      ['way2-table:t', JSON.stringify({ a: 200, b: 'x', c: 3 })]
    ]);
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null });
    expect(loadWidths('t')).toEqual({ a: 200 });
    expect(loadWidths(undefined)).toEqual({});
    vi.unstubAllGlobals();
  });
});

describe('fill the width', () => {
  it('is on unless turned off for that table', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k)
    });
    expect(loadFill('t')).toBe(true);
    saveFill('t', false);
    expect(loadFill('t')).toBe(false);
    expect(loadFill('other')).toBe(true);
    saveFill('t', true);
    expect(loadFill('t')).toBe(true);
    expect(loadFill(undefined)).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe('the keyboard', () => {
  it('moves within the grid, and Tab goes on to the next row', () => {
    expect(step({ row: 0, col: 0 }, 'up', 3, 4)).toEqual({ row: 0, col: 0 });
    expect(step({ row: 1, col: 3 }, 'right', 3, 4)).toEqual({ row: 1, col: 3 });
    expect(step({ row: 1, col: 3 }, 'right', 3, 4, true)).toEqual({ row: 2, col: 0 });
    expect(step({ row: 1, col: 0 }, 'left', 3, 4, true)).toEqual({ row: 0, col: 3 });
    expect(step({ row: 2, col: 2 }, 'down', 3, 4)).toEqual({ row: 2, col: 2 });
    expect(step({ row: 2, col: 2 }, 'top', 3, 4)).toEqual({ row: 0, col: 2 });
  });

  it('knows arrows, Home and End, and which keys type', () => {
    const key = (k: string, mod = false) => ({
      key: k,
      ctrlKey: mod,
      metaKey: false,
      altKey: false
    });
    expect(moveFor(key('ArrowDown'))).toBe('down');
    expect(moveFor(key('End', true))).toBe('bottom');
    expect(moveFor(key('a'))).toBeNull();
    expect(isPrintable(key('5'))).toBe(true);
    expect(isPrintable(key('ø'))).toBe(true);
    expect(isPrintable(key('c', true))).toBe(false);
    expect(isPrintable(key('Enter'))).toBe(false);
  });

  it('saves only the parts that changed, trimmed', () => {
    const parts = [
      { key: 'a', value: '111' },
      { key: 'b', value: '' }
    ];
    expect(changedParts(parts, ['111 ', ' 222'])).toEqual({ b: '222' });
    expect(changedParts(parts, ['', ''])).toEqual({ a: '' });
  });
});

describe('CSV', () => {
  it('uses semicolons, CRLF and a byte order mark, and quotes when needed', () => {
    const csv = toCsv(
      ['Navn', 'Merknad'],
      [
        ['Kari', 'sa «hei»; gikk'],
        ['Ola', 'en "ting"']
      ]
    );
    expect(csv).toBe('﻿Navn;Merknad\r\nKari;"sa «hei»; gikk"\r\nOla;"en ""ting"""');
  });

  it('keeps text that looks like a formula as text (CSV injection), and numbers as numbers', () => {
    const cell = (value: string) => toCsv(['A'], [[value]]).split('\r\n')[1];
    expect(cell('=HYPERLINK("http://x","Klikk")')).toBe(`"'=HYPERLINK(""http://x"",""Klikk"")"`);
    expect(cell('+47 900 00 000')).toBe(`'+47 900 00 000`);
    expect(cell(`-2+3+cmd|' /C calc'!A0`)).toBe(`'-2+3+cmd|' /C calc'!A0`);
    expect(cell('@SUM(A1)')).toBe(`'@SUM(A1)`);
    expect(cell('\tTAB')).toBe(`'\tTAB`);
    expect(cell('\rCR')).toBe(`"'\rCR"`);
    expect(cell('-150')).toBe('-150');
    expect(cell('1 234,50')).toBe('1 234,50');
    expect(cell('Kari = Ola')).toBe('Kari = Ola');
  });
});
