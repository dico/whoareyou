// Kontaktoversikt (/contacts/overview): who is in the table and which columns, read from and
// written to the URL (?v=<json>, the same links as v1's page), the table's columns over the
// report's rows, birthdays typed into a cell, and saving a cell through the same mutations as
// the person sheet (savePerson, saveField, removeField). The page passes those in as `Savers`.
import type {
  ContactFieldType,
  ContactPatch,
  ContactReportQuery,
  ReportColumnInput,
  ReportFieldValue,
  ReportFilterInput,
  ReportRow
} from '#contracts';
import { hasMessage, t } from '#lib/i18n/i18n.svelte.ts';
import type { Column, EditPart, Picks, TableSort } from '#lib/ui/data-table.ts';
import { ageOn, formatLongDate, monthNames } from '#lib/ui/format.ts';
import { ShownError } from './error-text.ts';
import { v2Href } from './nav.ts';
import { fullName, relationLabel } from './people.ts';

// ── Filters ──

export type Mode = 'not' | 'missing' | undefined;

/** Who is in the table. All must hold. Mirrors the report contract, with a group's name kept for its chip. */
export type OverviewFilter =
  | { type: 'name' | 'last_name' | 'city'; value: string }
  | { type: 'group'; uuid: string; name?: string; subgroups: boolean; mode?: Mode }
  | { type: 'label'; id: number; mode?: Mode }
  | { type: 'birth_year'; from?: number; to?: number }
  | { type: 'birth_month'; value: number }
  | { type: 'favorite' | 'deceased'; mode?: Mode }
  | { type: 'relation'; role: string; mode?: Mode }
  | { type: 'field'; field: string; mode?: Mode };

export type FilterType = OverviewFilter['type'];

/** The kinds of filter the sheet offers (the name is the search box). */
export const FILTER_CHOICES = [
  'group',
  'label',
  'relation',
  'field',
  'birth_year',
  'birth_month',
  'city',
  'last_name',
  'favorite'
] as const satisfies readonly FilterType[];

/** «Has / lacks» checks that are not contact field types. */
export const BUILTIN_FIELDS = ['birthday', 'birth_year', 'address', 'photo', 'group', 'label'];

const text = (v: unknown) =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
function int(v: unknown): number | undefined {
  if (v === '' || v === null || v === undefined) return undefined;
  const n = Number(v);
  return Number.isInteger(n) ? n : undefined;
}
const modeOf = (v: unknown): Mode => (v === 'not' || v === 'missing' ? v : undefined);

/** A filter from a link (v1 sent numbers as text and '' for no mode), or null when it says nothing. */
export function filterFrom(raw: unknown): OverviewFilter | null {
  if (!raw || typeof raw !== 'object') return null;
  const f = raw as Record<string, unknown>;
  const mode = modeOf(f.mode);
  switch (f.type) {
    case 'name':
    case 'last_name':
    case 'city': {
      const value = text(f.value);
      return value ? { type: f.type, value } : null;
    }
    case 'group': {
      const uuid = text(f.uuid);
      const name = text(f.name);
      return uuid
        ? { type: 'group', uuid, ...(name && { name }), subgroups: f.subgroups !== false, mode }
        : null;
    }
    case 'label': {
      const id = int(f.id);
      return id ? { type: 'label', id, mode } : null;
    }
    case 'birth_year': {
      const from = int(f.from);
      const to = int(f.to);
      return from || to ? { type: 'birth_year', from, to } : null;
    }
    case 'birth_month': {
      const value = int(f.value);
      return value && value >= 1 && value <= 12 ? { type: 'birth_month', value } : null;
    }
    case 'favorite':
    case 'deceased':
      return { type: f.type, mode };
    case 'relation': {
      const role = text(f.role);
      return role ? { type: 'relation', role, mode } : null;
    }
    case 'field': {
      const field = text(f.field);
      return field ? { type: 'field', field, mode } : null;
    }
    default:
      return null;
  }
}

/** What the report gets: the group's name is only for the chip. */
export function reportFilter(f: OverviewFilter): ReportFilterInput {
  if (f.type !== 'group') return f;
  const rest = { ...f };
  delete rest.name;
  return rest;
}

// ── Columns ──

/** A person's own columns, in the order the chooser lists them. */
export const PERSON_KEYS = ['birthday', 'age', 'last_name', 'address', 'groups', 'labels'] as const;
type PersonKey = (typeof PERSON_KEYS)[number];

/** Shown when the link does not say and nothing is remembered (v1's default, with age). */
export const DEFAULT_KEYS = ['birthday', 'age', 'field:phone', 'field:email'];

export type ParsedKey =
  | { kind: 'name' }
  | { kind: PersonKey }
  | { kind: 'field'; field: string }
  | { kind: 'relation'; role: string; field: string | null };

const isPersonKey = (key: string): key is PersonKey =>
  (PERSON_KEYS as readonly string[]).includes(key);

/**
 * Column keys: 'birthday' …, 'field:phone', 'rel:parent' (who they are) and 'rel:parent|phone'
 * (their phone numbers). They name the table's columns, its saved widths and its filters.
 */
export function parseKey(key: string): ParsedKey | null {
  if (key === 'name') return { kind: 'name' };
  if (isPersonKey(key)) return { kind: key };
  if (key.startsWith('field:') && key.length > 6) return { kind: 'field', field: key.slice(6) };
  if (key.startsWith('rel:') && key.length > 4) {
    const [role = '', field] = key.slice(4).split('|');
    return role ? { kind: 'relation', role, field: field || null } : null;
  }
  return null;
}

export const fieldKey = (field: string) => `field:${field}`;
export const relationKey = (role: string, field: string | null) =>
  field ? `rel:${role}|${field}` : `rel:${role}`;

/** Column keys from a link's `columns` (v1's: a relation lists several fields), or null. */
export function keysFrom(columns: unknown): string[] | null {
  if (!Array.isArray(columns)) return null;
  const keys = columns.flatMap((raw): string[] => {
    if (!raw || typeof raw !== 'object') return [];
    const c = raw as Record<string, unknown>;
    const type = text(c.type);
    if (isPersonKey(type)) return [type];
    if (type === 'field') return text(c.field) ? [fieldKey(text(c.field))] : [];
    if (type !== 'relation' || !text(c.role)) return [];
    const fields = Array.isArray(c.fields) ? c.fields.map(text).filter(Boolean) : [];
    return fields.length
      ? fields.map((f) => relationKey(text(c.role), f))
      : [relationKey(text(c.role), null)];
  });
  return [...new Set(keys)];
}

/** The keys as a link's `columns`, one per column so the order is kept. */
export function columnsOf(keys: readonly string[]): Record<string, unknown>[] {
  return keys.flatMap((key): Record<string, unknown>[] => {
    const p = parseKey(key);
    if (!p || p.kind === 'name') return [];
    if (p.kind === 'field') return [{ type: 'field', field: p.field }];
    if (p.kind === 'relation') {
      return [{ type: 'relation', role: p.role, fields: p.field ? [p.field] : [] }];
    }
    return [{ type: p.kind }];
  });
}

/**
 * What to ask the report for. Name, birthday and age come with every row. The columns are in
 * a fixed order, so moving a column does not load the table again.
 */
export function reportQuery(
  filters: readonly OverviewFilter[],
  keys: readonly string[]
): ContactReportQuery {
  const columns: ReportColumnInput[] = [];
  const seen = new Set<string>();
  for (const key of [...keys].sort()) {
    const p = parseKey(key);
    let column: ReportColumnInput | null = null;
    if (p?.kind === 'address' || p?.kind === 'groups' || p?.kind === 'labels') {
      column = { type: p.kind };
    } else if (p?.kind === 'field') column = { type: 'field', field: p.field };
    else if (p?.kind === 'relation') {
      column = { type: 'relation', role: p.role, fields: p.field ? [p.field] : [] };
    }
    const id = JSON.stringify(column);
    if (column && !seen.has(id)) {
      seen.add(id);
      columns.push(column);
    }
  }
  return { filters: filters.map(reportFilter), columns };
}

// ── The view in the URL ──

export type OverviewView = {
  filters: OverviewFilter[];
  /** null: the link does not say, so the columns remembered in this browser are used. */
  keys: string[] | null;
  sort: TableSort;
  picks: Picks;
  /** v1's contact list sent a label by name (?label=Klasse 9A); the page looks it up. */
  labelName: string | null;
};

/** v1's sort choices as a column's sort. */
const V1_SORTS: Record<string, TableSort> = {
  first: null,
  last: { key: 'last_name', dir: 'asc' },
  birthday: { key: 'birthday', dir: 'asc' },
  age: { key: 'age', dir: 'desc' }
};

function sortFrom(v: unknown): TableSort {
  if (typeof v === 'string') return V1_SORTS[v] ?? null;
  if (!v || typeof v !== 'object') return null;
  const { key, dir } = v as Record<string, unknown>;
  return typeof key === 'string' && (dir === 'asc' || dir === 'desc') ? { key, dir } : null;
}

function picksFrom(v: unknown): Picks {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(
    Object.entries(v).flatMap(([key, list]) =>
      Array.isArray(list) ? [[key, list.filter((x): x is string => typeof x === 'string')]] : []
    )
  );
}

/**
 * The view from the URL: ?v=<json> as v1 wrote it ({"filters":[…],"columns":[…],"sort":"first"}),
 * or the plain params v1's contact list sent (?company=&company_name=&label=&birth_year=&search=
 * &favorite=1).
 */
export function viewFrom(params: Pick<URLSearchParams, 'get' | 'has'>): OverviewView {
  const v = params.get('v');
  if (v !== null) {
    try {
      const parsed: unknown = JSON.parse(v);
      const o = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
      const filters = Array.isArray(o.filters) ? o.filters.map(filterFrom) : [];
      return {
        filters: filters.filter((f): f is OverviewFilter => f !== null),
        keys: keysFrom(o.columns),
        sort: sortFrom(o.sort),
        picks: picksFrom(o.picks),
        labelName: null
      };
    } catch {
      // A broken link shows everyone
    }
  }
  const filters: OverviewFilter[] = [];
  const group = params.get('group') ?? params.get('company');
  if (group) {
    const name = params.get('group_name') ?? params.get('company_name');
    filters.push({ type: 'group', uuid: group, ...(name && { name }), subgroups: true });
  }
  const label = params.get('label')?.trim() ?? '';
  const labelId = /^\d+$/.test(label) ? Number(label) : 0;
  if (labelId) filters.push({ type: 'label', id: labelId });
  const year = int(params.get('birth_year'));
  if (year) filters.push({ type: 'birth_year', from: year, to: year });
  const search = params.get('search')?.trim();
  if (search) filters.push({ type: 'name', value: search });
  if (params.get('favorite') === '1') filters.push({ type: 'favorite' });
  return {
    filters,
    keys: null,
    sort: null,
    picks: {},
    labelName: label && !labelId ? label : null
  };
}

/** The view as ?v=<json>; v1's page could read it too (filters, columns, sort). */
export function searchOf(view: {
  filters: readonly OverviewFilter[];
  keys: readonly string[];
  sort: TableSort;
  picks: Picks;
}): string {
  const v1Sort = Object.entries(V1_SORTS).find(
    ([, s]) => s?.key === view.sort?.key && s?.dir === view.sort?.dir
  )?.[0];
  const v: Record<string, unknown> = {
    filters: view.filters,
    columns: columnsOf(view.keys),
    sort: v1Sort ?? view.sort ?? 'first'
  };
  if (Object.keys(view.picks).length) v.picks = view.picks;
  return `?v=${encodeURIComponent(JSON.stringify(v))}`;
}

/** A link to the table with these filters, and the columns this browser remembers. */
export function overviewHref(filters: readonly OverviewFilter[]): string {
  return v2Href(`/contacts/overview?v=${encodeURIComponent(JSON.stringify({ filters }))}`);
}

/** A sort on a column that is not shown (v1's «Alder»): the column is added at the end. */
export function withSortKey(keys: readonly string[], sort: TableSort): string[] {
  if (!sort || sort.key === 'name' || keys.includes(sort.key) || !parseKey(sort.key)) {
    return [...keys];
  }
  return [...keys, sort.key];
}

const STORAGE_KEY = 'way2-overview:columns';

/** The columns last shown in this browser, or the default. */
export function rememberedKeys(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (Array.isArray(saved)) {
      const keys = saved.filter((k): k is string => typeof k === 'string' && parseKey(k) !== null);
      if (keys.length) return keys;
    }
  } catch {
    // Nothing saved, or something broken: the default
  }
  return [...DEFAULT_KEYS];
}

export function rememberKeys(keys: readonly string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Private mode: the link still has them
  }
}

// ── Words ──

/** Telefon, E-post … (custom types as they are named). */
export function fieldLabel(name: string): string {
  const key = `fieldTypes.${name}`;
  if (hasMessage(key)) return t(key);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** A «has / lacks» check: Fødselsdato, Profilbilde … or a field type. */
export function checkLabel(field: string): string {
  const key = `overview.builtin.${field}`;
  return BUILTIN_FIELDS.includes(field) && hasMessage(key) ? t(key) : fieldLabel(field);
}

export function monthName(month: number): string {
  return monthNames()[month - 1] ?? String(month);
}

/** A filter in words, for its chip and the printed summary: «Mangler telefon». */
export function filterText(
  f: OverviewFilter,
  names: { label: (id: number) => string | undefined; group: (uuid: string) => string | undefined }
): string {
  switch (f.type) {
    case 'name':
      return t('people.table.filter.nameIs', { value: f.value });
    case 'last_name':
      return t('people.table.filter.lastNameIs', { value: f.value });
    case 'city':
      return t('people.table.filter.cityIs', { value: f.value });
    case 'group': {
      const name = names.group(f.uuid) ?? f.name ?? '…';
      return t(
        f.mode === 'not' ? 'people.table.filter.notInGroup' : 'people.table.filter.inGroup',
        {
          name
        }
      );
    }
    case 'label': {
      const name = names.label(f.id) ?? '…';
      return t(f.mode === 'not' ? 'people.table.filter.noLabel' : 'people.table.filter.label', {
        name
      });
    }
    case 'birth_year':
      if (f.from && f.to) {
        return f.from === f.to
          ? t('people.table.filter.bornIn', { year: f.from })
          : t('people.table.filter.bornBetween', { from: f.from, to: f.to });
      }
      return f.from
        ? t('people.table.filter.bornFrom', { year: f.from })
        : t('people.table.filter.bornTo', { year: f.to ?? '' });
    case 'birth_month':
      return t('people.table.filter.birthMonth', { month: monthName(f.value) });
    case 'favorite':
      return t(
        f.mode === 'not' ? 'people.table.filter.notFollowed' : 'people.table.filter.followed'
      );
    case 'deceased':
      return t(f.mode === 'not' ? 'people.table.filter.alive' : 'people.table.filter.deceased');
    case 'relation': {
      const role = relationLabel(f.role).toLowerCase();
      return t(f.mode === 'missing' ? 'people.table.filter.lacks' : 'people.table.filter.has', {
        what: role
      });
    }
    case 'field': {
      const what = checkLabel(f.field).toLowerCase();
      return t(f.mode === 'missing' ? 'people.table.filter.lacks' : 'people.table.filter.has', {
        what
      });
    }
  }
}

// ── Birthdays ──

export type Birthday = { day: number | null; month: number | null; year: number | null };

const daysIn = (month: number, year: number | null) => new Date(year ?? 2000, month, 0).getDate();

/** As a birthday cell is typed: 17.05.2012, 17.05 or 2012. */
export function birthdayInput(p: Birthday): string {
  const two = (n: number) => String(n).padStart(2, '0');
  if (p.day && p.month) return `${two(p.day)}.${two(p.month)}${p.year ? `.${p.year}` : ''}`;
  return p.year ? String(p.year) : '';
}

/**
 * Reads a typed birthday: 17.05.2012, 17/5, 17.5., 2012-05-17, «17. mai 2012», «17 mai» or a
 * year alone. '' clears it. null: not a date.
 */
export function parseBirthday(input: string, now: Date = new Date()): Birthday | null {
  const s = input.trim().toLowerCase();
  if (!s) return { day: null, month: null, year: null };
  const maxYear = now.getFullYear();
  const valid = (day: number, month: number, year: number | null): Birthday | null => {
    if (year !== null && (year < 1000 || year > maxYear)) return null;
    if (month < 1 || month > 12 || day < 1 || day > daysIn(month, year)) return null;
    return { day, month, year };
  };
  let m = /^(\d{4})$/.exec(s);
  if (m) {
    const year = Number(m[1]);
    return year >= 1000 && year <= maxYear ? { day: null, month: null, year } : null;
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return valid(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}))?\.?$/.exec(s);
  if (m) return valid(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : null);
  m = /^(\d{1,2})\.?\s*(\p{L}{3,})\.?(?:\s+(\d{4}))?$/u.exec(s);
  if (m) {
    const word = m[2] ?? '';
    const month = monthNames().findIndex((name) => name.toLowerCase().startsWith(word)) + 1;
    return month ? valid(Number(m[1]), month, m[3] ? Number(m[3]) : null) : null;
  }
  return null;
}

/** «17. mai 2012», «17. mai» or «2012». */
export function birthdayText(p: Birthday): string {
  if (p.day && p.month) {
    return formatLongDate(new Date(p.year ?? 2000, p.month - 1, p.day), p.year !== null);
  }
  return p.year ? String(p.year) : '';
}

/** Age today, or null without a year or after death. */
export function ageOf(row: ReportRow, now: Date = new Date()): number | null {
  if (!row.birth_year || row.deceased_date) return null;
  return ageOn(row.birth_year, row.birth_month, row.birth_day, now);
}

const birthdayOf = (row: ReportRow): Birthday => ({
  day: row.birth_day,
  month: row.birth_month,
  year: row.birth_year
});

// ── The table's columns ──

/** The person sheet's own saves, so permissions and realtime work as there. */
export type Savers = {
  person: (uuid: string, values: ContactPatch) => Promise<unknown>;
  /** A new value (fieldId undefined) or a changed one. */
  field: (
    uuid: string,
    fieldId: number | undefined,
    values: { field_type_id?: number; value: string }
  ) => Promise<unknown>;
  removeField: (uuid: string, fieldId: number) => Promise<unknown>;
};

type Owner = { uuid: string; label?: string; values: readonly ReportFieldValue[] };

/** One input per value, or an empty one to add the first; keyed «person|field id». */
function valueParts(owners: readonly Owner[]): EditPart[] {
  return owners.flatMap((o): EditPart[] =>
    o.values.length
      ? o.values.map((v) => ({
          key: `${o.uuid}|${v.id}`,
          label: o.label ?? v.label ?? undefined,
          value: v.value
        }))
      : [{ key: `${o.uuid}|new`, label: o.label, value: '' }]
  );
}

/** Saves changed values: a new one is added, an emptied one removed, the rest changed. */
async function saveValues(savers: Savers, typeId: number, changed: Record<string, string>) {
  for (const [key, value] of Object.entries(changed)) {
    const [uuid = '', id = ''] = key.split('|');
    if (id === 'new') {
      if (value) await savers.field(uuid, undefined, { field_type_id: typeId, value });
    } else if (!value) {
      await savers.removeField(uuid, Number(id));
    } else {
      await savers.field(uuid, Number(id), { value });
    }
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function checkValue(field: string, value: string): string | null {
  return field === 'email' && !EMAIL.test(value) ? t('people.table.badEmail') : null;
}

const flat = (values: readonly ReportFieldValue[] | undefined) =>
  (values ?? []).map((v) => (v.label ? `${v.value} (${v.label})` : v.value)).join(', ');

const fieldWidth = (field: string) => (field === 'email' ? 220 : field === 'phone' ? 150 : 180);

export type ColumnContext = {
  fieldTypes: readonly ContactFieldType[];
  savers: Savers;
  now?: Date;
  /**
   * Whether the user may change a person (the role's contacts.edit; `mine`: they added the
   * person). A cell they may not change is locked with «Du har ikke tilgang». Left out: yes.
   */
  mayEdit?: (mine: boolean) => boolean;
};

/**
 * Every column the table can show: name, the person's own, each field type, and the relation
 * columns among `keys` (more are added from the chooser).
 */
export function overviewColumns(keys: readonly string[], ctx: ColumnContext): Column<ReportRow>[] {
  const { savers } = ctx;
  const now = ctx.now ?? new Date();
  const mayEdit = ctx.mayEdit ?? (() => true);
  const denied = (mine: boolean) => (mayEdit(mine) ? null : t('permissions.denied'));
  const typeOf = new Map(ctx.fieldTypes.map((ft) => [ft.name, ft]));
  const person = t('people.table.groups.person');

  const columns: Column<ReportRow>[] = [
    {
      key: 'name',
      label: t('people.table.name'),
      fixed: true,
      width: 220,
      missing: false,
      text: (r) => (r.deceased_date ? `${fullName(r)} †` : fullName(r)),
      sortValue: (r) => `${r.first_name} ${r.last_name ?? ''}`,
      locked: () => t('people.table.locked.name')
    },
    {
      key: 'birthday',
      label: t('overview.columns.birthday'),
      group: person,
      width: 150,
      text: (r) => birthdayText(birthdayOf(r)),
      // Calendar order, as v1's «Bursdag»
      sortValue: (r) => (r.birth_month && r.birth_day ? r.birth_month * 100 + r.birth_day : null),
      locked: (r) => denied(r.mine),
      edit: {
        parts: (r) => [
          {
            key: 'birthday',
            value: birthdayInput(birthdayOf(r)),
            placeholder: t('people.table.birthdayPlaceholder')
          }
        ],
        check: (value) => (parseBirthday(value, now) ? null : t('people.table.badBirthday')),
        save: async (r, changed) => {
          const b = parseBirthday(changed.birthday ?? '', now);
          if (!b) throw new ShownError(t('people.table.badBirthday'));
          await savers.person(r.uuid, {
            birth_day: b.day,
            birth_month: b.month,
            birth_year: b.year
          });
        }
      }
    },
    {
      key: 'age',
      label: t('people.table.age'),
      group: person,
      width: 80,
      numeric: true,
      missing: false,
      text: (r) => String(ageOf(r, now) ?? ''),
      // Youngest first; by the whole date, so a birthday later this year comes first
      sortValue: (r) =>
        r.birth_year && !r.deceased_date
          ? -(r.birth_year * 10_000 + (r.birth_month ?? 0) * 100 + (r.birth_day ?? 0))
          : null,
      locked: () => t('people.table.locked.age')
    },
    {
      key: 'last_name',
      label: t('people.edit.lastName'),
      group: person,
      width: 150,
      text: (r) => r.last_name ?? '',
      locked: (r) => denied(r.mine),
      edit: {
        parts: (r) => [{ key: 'last_name', value: r.last_name ?? '' }],
        save: async (r, changed) => {
          await savers.person(r.uuid, { last_name: changed.last_name || null });
        }
      }
    },
    {
      key: 'address',
      label: t('overview.columns.address'),
      group: person,
      width: 240,
      text: (r) =>
        r.address
          ? [r.address.street, [r.address.postal_code, r.address.city].filter(Boolean).join(' ')]
              .filter(Boolean)
              .join(', ')
          : '',
      locked: () => t('people.table.locked.address')
    },
    {
      key: 'groups',
      label: t('overview.columns.groups'),
      group: person,
      width: 200,
      text: (r) => (r.groups ?? []).map((g) => g.name).join(', '),
      values: (r) => (r.groups ?? []).map((g) => g.name),
      locked: () => t('people.table.locked.groups')
    },
    {
      key: 'labels',
      label: t('people.table.labels'),
      group: person,
      width: 180,
      text: (r) => (r.labels ?? []).map((l) => l.name).join(', '),
      values: (r) => (r.labels ?? []).map((l) => l.name),
      locked: () => t('people.table.locked.labels')
    }
  ];

  // Each field type, and any a link asks for that is not (or no longer) one
  const fieldNames = [
    ...new Set([
      ...ctx.fieldTypes.map((ft) => ft.name),
      ...keys.flatMap((k) => {
        const p = parseKey(k);
        return p?.kind === 'field' ? [p.field] : [];
      })
    ])
  ];
  for (const field of fieldNames) {
    const type = typeOf.get(field);
    columns.push({
      key: fieldKey(field),
      label: fieldLabel(field),
      group: t('people.table.groups.contact'),
      width: fieldWidth(field),
      text: (r) => flat(r.fields[field]),
      values: (r) => (r.fields[field] ?? []).map((v) => v.value),
      ...(type
        ? {
            locked: (r: ReportRow) => denied(r.mine),
            edit: {
              parts: (r) => valueParts([{ uuid: r.uuid, values: r.fields[field] ?? [] }]),
              check: (value) => checkValue(field, value),
              save: (_r, changed) => saveValues(savers, type.id, changed)
            }
          }
        : { locked: () => t('people.table.locked.unknownField') })
    });
  }

  // Relation columns: who they are, or one of their fields
  for (const key of keys) {
    const p = parseKey(key);
    if (p?.kind !== 'relation') continue;
    const { role, field } = p;
    const related = (r: ReportRow) => r.relations?.[role] ?? [];
    // Only the related people the user may change get a part to fill in
    const editable = (r: ReportRow) => related(r).filter((o) => mayEdit(o.mine));
    const roleText = relationLabel(role);
    const base = {
      key,
      group: t('people.table.groups.related'),
      label: field ? `${roleText} · ${fieldLabel(field).toLowerCase()}` : roleText
    };
    if (!field) {
      columns.push({
        ...base,
        width: 200,
        text: (r) => related(r).map(fullName).join(', '),
        values: (r) => related(r).map(fullName),
        locked: () => t('people.table.locked.relation')
      });
      continue;
    }
    const type = typeOf.get(field);
    columns.push({
      ...base,
      width: 240,
      text: (r) =>
        related(r)
          .map((o) => `${fullName(o)}: ${flat(o.fields[field]) || '–'}`)
          .join(' | '),
      values: (r) => related(r).flatMap((o) => (o.fields[field] ?? []).map((v) => v.value)),
      locked: (r) =>
        !type
          ? t('people.table.locked.unknownField')
          : related(r).length
            ? editable(r).length
              ? null
              : t('permissions.denied')
            : t('people.table.locked.noRelated', { role: roleText.toLowerCase() }),
      ...(type && {
        edit: {
          parts: (r: ReportRow) =>
            valueParts(
              editable(r).map((o) => ({
                uuid: o.uuid,
                label: o.first_name,
                values: o.fields[field] ?? []
              }))
            ),
          check: (value: string) => checkValue(field, value),
          save: (_r: ReportRow, changed: Record<string, string>) =>
            saveValues(savers, type.id, changed)
        }
      })
    });
  }
  return columns;
}

/** Relation roles to choose from: each type's name and inverse, by their label. */
export function roleChoices(types: readonly { name: string; inverse_name: string }[]): string[] {
  const roles = [...new Set(types.flatMap((ty) => [ty.name, ty.inverse_name]).filter(Boolean))];
  return roles.sort((a, b) => relationLabel(a).localeCompare(relationLabel(b)));
}

/** v1's quick choices of columns. */
export const PRESETS = {
  parents: ['rel:parent|phone', 'rel:parent|email'],
  contactInfo: ['field:phone', 'field:email', 'address'],
  birthdays: ['birthday', 'age']
} as const;
