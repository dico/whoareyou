import { describe, expect, it } from 'vitest';
import type { ContactFieldType, ReportRow } from '#contracts';
import {
  ageOf,
  birthdayInput,
  birthdayText,
  filterFrom,
  filterText,
  keysFrom,
  overviewColumns,
  parseBirthday,
  parseKey,
  reportQuery,
  searchOf,
  viewFrom,
  withSortKey,
  type Savers
} from './overview.ts';

const NOW = new Date(2026, 11, 8);
const params = (search: string) => new URLSearchParams(search);

describe('the view in the URL', () => {
  it('reads v1 links as they were written', () => {
    const v = JSON.stringify({
      filters: [{ type: 'label', id: 19 }],
      columns: [
        { type: 'birthday' },
        { type: 'field', field: 'phone' },
        { type: 'field', field: 'email' }
      ],
      sort: 'first'
    });
    const view = viewFrom(params(`v=${encodeURIComponent(v)}`));
    expect(view.filters).toEqual([{ type: 'label', id: 19, mode: undefined }]);
    expect(view.keys).toEqual(['birthday', 'field:phone', 'field:email']);
    expect(view.sort).toBeNull();
  });

  it('takes v1 values as they came from inputs, and drops what says nothing', () => {
    const v = JSON.stringify({
      filters: [
        { type: 'group', uuid: 'g1', name: '9A', subgroups: true },
        { type: 'group', uuid: '', name: '' },
        { type: 'label', id: '7', mode: 'not' },
        { type: 'birth_year', from: '2010', to: '' },
        { type: 'field', field: 'phone', mode: 'missing' },
        { type: 'relation', role: 'parent', mode: '' },
        { type: 'nonsense' }
      ],
      columns: [{ type: 'relation', role: 'parent', fields: ['phone', 'email'] }],
      sort: 'age'
    });
    const view = viewFrom(params(`v=${encodeURIComponent(v)}`));
    expect(view.filters).toEqual([
      { type: 'group', uuid: 'g1', name: '9A', subgroups: true, mode: undefined },
      { type: 'label', id: 7, mode: 'not' },
      { type: 'birth_year', from: 2010, to: undefined },
      { type: 'field', field: 'phone', mode: 'missing' },
      { type: 'relation', role: 'parent', mode: undefined }
    ]);
    expect(view.keys).toEqual(['rel:parent|phone', 'rel:parent|email']);
    // v1's «Alder (eldst først)»: the age column, descending, added when it is not shown
    expect(view.sort).toEqual({ key: 'age', dir: 'desc' });
    expect(withSortKey(view.keys ?? [], view.sort)).toEqual([
      'rel:parent|phone',
      'rel:parent|email',
      'age'
    ]);
  });

  it('reads the plain params from v1 contact list', () => {
    const view = viewFrom(
      params('company=g1&company_name=9A&label=Foreldre&birth_year=2012&search=Kari&favorite=1')
    );
    expect(view.filters).toEqual([
      { type: 'group', uuid: 'g1', name: '9A', subgroups: true },
      { type: 'birth_year', from: 2012, to: 2012 },
      { type: 'name', value: 'Kari' },
      { type: 'favorite' }
    ]);
    expect(view.labelName).toBe('Foreldre');
    expect(view.keys).toBeNull();
  });

  it('shows everyone for a broken link', () => {
    expect(viewFrom(params('v=%7Bnot json')).filters).toEqual([]);
  });

  it('writes what it reads', () => {
    const view = {
      filters: [filterFrom({ type: 'group', uuid: 'g1', name: '9A' })!],
      keys: ['field:phone', 'rel:parent|phone', 'age'],
      sort: { key: 'field:phone', dir: 'desc' as const },
      picks: { 'field:phone': ['\u0000'] }
    };
    const back = viewFrom(params(searchOf(view).slice(1)));
    expect(back.filters).toEqual(view.filters);
    expect(back.keys).toEqual(view.keys);
    expect(back.sort).toEqual(view.sort);
    expect(back.picks).toEqual(view.picks);
    // v1's sorts are written as v1 wrote them
    const v1 = searchOf({ ...view, sort: { key: 'last_name', dir: 'asc' } });
    expect((JSON.parse(decodeURIComponent(v1.slice(3))) as { sort: unknown }).sort).toBe('last');
  });
});

describe('columns and the report', () => {
  it('parses column keys', () => {
    expect(parseKey('field:phone')).toEqual({ kind: 'field', field: 'phone' });
    expect(parseKey('rel:parent')).toEqual({ kind: 'relation', role: 'parent', field: null });
    expect(parseKey('rel:parent|email')).toEqual({
      kind: 'relation',
      role: 'parent',
      field: 'email'
    });
    expect(parseKey('what')).toBeNull();
    expect(keysFrom('x')).toBeNull();
  });

  it('asks only for what the columns need, in an order that does not follow the columns', () => {
    const a = reportQuery(
      [{ type: 'group', uuid: 'g1', name: '9A', subgroups: true }],
      ['birthday', 'age', 'field:phone', 'rel:parent|phone', 'rel:parent|email', 'groups']
    );
    expect(a.filters).toEqual([{ type: 'group', uuid: 'g1', subgroups: true }]);
    expect(a.columns).toHaveLength(4);
    const b = reportQuery(a.filters as never, [
      'groups',
      'rel:parent|email',
      'field:phone',
      'rel:parent|phone'
    ]);
    expect(b.columns).toEqual(a.columns);
  });
});

describe('birthdays', () => {
  it('reads what people type', () => {
    expect(parseBirthday('17.05.2012', NOW)).toEqual({ day: 17, month: 5, year: 2012 });
    expect(parseBirthday('17/5', NOW)).toEqual({ day: 17, month: 5, year: null });
    expect(parseBirthday('17.5.', NOW)).toEqual({ day: 17, month: 5, year: null });
    expect(parseBirthday('2012-05-17', NOW)).toEqual({ day: 17, month: 5, year: 2012 });
    expect(parseBirthday('17. mai 2012', NOW)).toEqual({ day: 17, month: 5, year: 2012 });
    expect(parseBirthday('3 des', NOW)).toEqual({ day: 3, month: 12, year: null });
    expect(parseBirthday('2012', NOW)).toEqual({ day: null, month: null, year: 2012 });
    expect(parseBirthday('', NOW)).toEqual({ day: null, month: null, year: null });
  });

  it('says no to what is not a date', () => {
    for (const bad of ['31.02.2012', '29.02.2011', '2030', '1.13', 'snart', '17. mau']) {
      expect(parseBirthday(bad, NOW), bad).toBeNull();
    }
    expect(parseBirthday('29.02', NOW)).toEqual({ day: 29, month: 2, year: null });
  });

  it('shows and fills in a birthday', () => {
    expect(birthdayInput({ day: 7, month: 5, year: 2012 })).toBe('07.05.2012');
    expect(birthdayInput({ day: null, month: null, year: 2012 })).toBe('2012');
    expect(birthdayText({ day: 17, month: 5, year: null })).toBe('17. mai');
    expect(birthdayText({ day: 17, month: 5, year: 2012 })).toBe('17. mai 2012');
  });
});

describe('cells', () => {
  const types: ContactFieldType[] = [
    { id: 1, name: 'phone', icon: null, protocol: 'tel:', is_system: true },
    { id: 2, name: 'email', icon: null, protocol: 'mailto:', is_system: true }
  ];
  const row: ReportRow = {
    uuid: 'ella',
    first_name: 'Ella',
    last_name: 'Nordby',
    nickname: null,
    birth_day: 17,
    birth_month: 5,
    birth_year: 2012,
    deceased_date: null,
    is_favorite: false,
    avatar: null,
    fields: { phone: [{ id: 11, value: '911 11 111', label: null, protocol: 'tel:' }] },
    mine: false,
    relations: {
      parent: [
        {
          uuid: 'kari',
          first_name: 'Kari',
          last_name: 'Nordby',
          deceased: false,
          fields: {},
          mine: true
        },
        {
          uuid: 'per',
          first_name: 'Per',
          last_name: 'Nordby',
          deceased: false,
          fields: { phone: [{ id: 21, value: '922 22 222', label: null, protocol: 'tel:' }] },
          mine: false
        }
      ]
    }
  };

  function recorder() {
    const calls: unknown[][] = [];
    const record =
      (name: string) =>
      (...args: unknown[]) => {
        calls.push([name, ...args]);
        return Promise.resolve();
      };
    const savers: Savers = {
      person: record('person'),
      field: record('field'),
      removeField: record('remove')
    };

    return { calls, savers };
  }

  it('saves a birthday on the person, and age is worked out', async () => {
    const { calls, savers } = recorder();
    const columns = overviewColumns([], { fieldTypes: types, savers, now: NOW });
    const birthday = columns.find((c) => c.key === 'birthday')!;
    expect(birthday.text(row)).toBe('17. mai 2012');
    expect(birthday.edit?.check?.('31.02', { key: 'birthday', value: '' })).toBeTruthy();
    await birthday.edit?.save(row, { birthday: '3.12' });
    expect(calls).toEqual([
      ['person', 'ella', { birth_day: 3, birth_month: 12, birth_year: null }]
    ]);
    expect(ageOf(row, NOW)).toBe(14);
    expect(columns.find((c) => c.key === 'age')?.locked?.(row)).toBeTruthy();
  });

  it('changes, adds and removes field values', async () => {
    const { calls, savers } = recorder();
    const phone = overviewColumns([], { fieldTypes: types, savers }).find(
      (c) => c.key === 'field:phone'
    )!;
    expect(phone.edit?.parts(row)).toEqual([
      { key: 'ella|11', label: undefined, value: '911 11 111' }
    ]);
    await phone.edit?.save(row, { 'ella|11': '911 00 000' });
    await phone.edit?.save(row, { 'ella|11': '' });
    const email = overviewColumns([], { fieldTypes: types, savers }).find(
      (c) => c.key === 'field:email'
    )!;
    expect(email.edit?.parts(row)).toEqual([{ key: 'ella|new', label: undefined, value: '' }]);
    expect(email.edit?.check?.('kari', { key: 'ella|new', value: '' })).toBeTruthy();
    await email.edit?.save(row, { 'ella|new': 'ella@example.com' });
    expect(calls).toEqual([
      ['field', 'ella', 11, { value: '911 00 000' }],
      ['remove', 'ella', 11],
      ['field', 'ella', undefined, { field_type_id: 2, value: 'ella@example.com' }]
    ]);
  });

  it("fills in a parent's number on the parent", async () => {
    const { calls, savers } = recorder();
    const columns = overviewColumns(['rel:parent|phone', 'rel:sibling|phone'], {
      fieldTypes: types,
      savers
    });
    const parents = columns.find((c) => c.key === 'rel:parent|phone')!;
    expect(parents.values?.(row)).toEqual(['922 22 222']);
    expect(parents.edit?.parts(row)).toEqual([
      { key: 'kari|new', label: 'Kari', value: '' },
      { key: 'per|21', label: 'Per', value: '922 22 222' }
    ]);
    await parents.edit?.save(row, { 'kari|new': '933 33 333' });
    expect(calls).toEqual([
      ['field', 'kari', undefined, { field_type_id: 1, value: '933 33 333' }]
    ]);
    // Without siblings there is no one to give a number to
    expect(columns.find((c) => c.key === 'rel:sibling|phone')?.locked?.(row)).toBe(
      'Ingen søsken registrert'
    );
  });

  it('locks the cells of people the user may not change, with the reason', () => {
    const { savers } = recorder();
    // «Egne»: only people they added (row.mine)
    const columns = overviewColumns(['rel:parent|phone'], {
      fieldTypes: types,
      savers,
      mayEdit: (mine) => mine
    });
    for (const key of ['birthday', 'last_name', 'field:phone']) {
      expect(columns.find((c) => c.key === key)?.locked?.(row)).toBe('Du har ikke tilgang');
    }
    // Only Kari is theirs, so only Kari's number can be filled in
    const parents = columns.find((c) => c.key === 'rel:parent|phone')!;
    expect(parents.locked?.(row)).toBeNull();
    expect(parents.edit?.parts(row)).toEqual([{ key: 'kari|new', label: 'Kari', value: '' }]);
    const nobody = overviewColumns(['rel:parent|phone'], {
      fieldTypes: types,
      savers,
      mayEdit: () => false
    });
    expect(nobody.find((c) => c.key === 'rel:parent|phone')?.locked?.(row)).toBe(
      'Du har ikke tilgang'
    );
  });

  it('describes filters in words', () => {
    const names = { label: () => 'Foreldre', group: () => undefined };
    expect(filterText({ type: 'field', field: 'phone', mode: 'missing' }, names)).toBe(
      'Mangler telefon'
    );
    expect(filterText({ type: 'group', uuid: 'g', name: '9A', subgroups: true }, names)).toBe(
      'I 9A'
    );
    expect(filterText({ type: 'birth_year', from: 2010, to: 2012 }, names)).toBe('Født 2010–2012');
    expect(filterText({ type: 'label', id: 1, mode: 'not' }, names)).toBe(
      'Uten merkelapp: Foreldre'
    );
  });
});
