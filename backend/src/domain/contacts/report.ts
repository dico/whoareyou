// The contact overview («Kontaktoversikt»): a filtered set of people plus the columns asked
// for, for v2's table and v1's /contacts/overview (POST /api/reports/contacts).
//
// Each filter and column type is one small, named query piece; the contract in
// shared/contracts/src/reports.ts lists them, and anything else is a 400. Everyone in the
// answer, also those pulled in through a relation column (a student's parents), passes
// visibleContacts, so nobody you cannot see is shown, not even as someone's parent.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import {
  REPORT_MAX_ROWS,
  type ContactReport,
  type ContactReportRequest,
  type ReportColumn,
  type ReportFields,
  type ReportFilter,
  type ReportRelated,
  type ReportRow
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { ValidationError } from '../../platform/errors.ts';
import { descendantIds, loadGroupTree } from '../../utils/group-tree.js';
import { requireMember, visibleContacts, type MemberCtx } from './access.ts';
import { avatarColumn, toIso } from './queries.ts';

type Query = Knex.QueryBuilder;

/**
 * Ids of people with a current relationship where the other, visible person is `role`
 * to them: role 'parent' means «has a parent». Forward rows read the type's name and
 * inverse rows its inverse_name (docs/relationships.md).
 */
function withRole(ctx: MemberCtx, role: string) {
  return function (this: Query) {
    this.select('r.contact_id as id')
      .from('relationships as r')
      .join('relationship_types as rt', 'r.relationship_type_id', 'rt.id')
      .join('contacts as o', 'r.related_contact_id', 'o.id')
      .where('r.tenant_id', ctx.tenantId)
      .whereNull('r.end_date')
      .where('rt.name', role)
      .modify(visibleContacts(ctx, 'o'))
      .union(function (this: Query) {
        this.select('r2.related_contact_id as id')
          .from('relationships as r2')
          .join('relationship_types as rt2', 'r2.relationship_type_id', 'rt2.id')
          .join('contacts as o2', 'r2.contact_id', 'o2.id')
          .where('r2.tenant_id', ctx.tenantId)
          .whereNull('r2.end_date')
          .where('rt2.inverse_name', role)
          .modify(visibleContacts(ctx, 'o2'));
      });
  };
}

/** Ids of people with a value in `field`: a built-in one or a contact field type's name. */
function withField(ctx: MemberCtx, field: string): Query {
  switch (field) {
    case 'birthday':
      return db('contacts')
        .where('tenant_id', ctx.tenantId)
        .whereNotNull('birth_day')
        .whereNotNull('birth_month')
        .select('id');
    case 'birth_year':
      return db('contacts').where('tenant_id', ctx.tenantId).whereNotNull('birth_year').select('id');
    case 'address':
      return db('contact_addresses')
        .where('tenant_id', ctx.tenantId)
        .whereNull('moved_out_at')
        .select('contact_id');
    case 'photo':
      return db('contact_photos').where('tenant_id', ctx.tenantId).select('contact_id');
    case 'group':
      return db('contact_companies')
        .where('tenant_id', ctx.tenantId)
        .whereNull('end_date')
        .select('contact_id');
    case 'label':
      return db('contact_labels')
        .join('labels', 'contact_labels.label_id', 'labels.id')
        .where('labels.tenant_id', ctx.tenantId)
        .select('contact_labels.contact_id');
    default:
      return db('contact_fields')
        .join('contact_field_types', 'contact_fields.field_type_id', 'contact_field_types.id')
        .where('contact_fields.tenant_id', ctx.tenantId)
        .where('contact_field_types.name', field)
        .whereRaw("TRIM(contact_fields.value) <> ''")
        .select('contact_fields.contact_id');
  }
}

/** Narrows `query` by one filter. A group or label that is not the tenant's is a 400. */
async function applyFilter(ctx: MemberCtx, query: Query, f: ReportFilter) {
  const negate = 'mode' in f && f.mode !== undefined;
  const inOrNot = negate ? 'whereNotIn' : 'whereIn';
  switch (f.type) {
    case 'name':
      for (const term of f.value.split(/\s+/).filter(Boolean)) {
        const like = `%${term}%`;
        query.where((w) => {
          w.where('contacts.first_name', 'like', like)
            .orWhere('contacts.last_name', 'like', like)
            .orWhere('contacts.nickname', 'like', like);
        });
      }
      return;
    case 'last_name':
      if (!f.value) return;
      if (f.match === 'exact') query.where('contacts.last_name', f.value);
      else query.where('contacts.last_name', 'like', `%${f.value}%`);
      return;
    case 'favorite':
      query.where('contacts.is_favorite', !negate);
      return;
    case 'group': {
      const group = f.uuid
        ? await db('companies').where({ uuid: f.uuid, tenant_id: ctx.tenantId }).first('id')
        : undefined;
      if (!group) throw new ValidationError('Group not found', { uuid: 'Group not found' });
      const ids: number[] =
        f.subgroups === false
          ? [group.id]
          : descendantIds(await loadGroupTree(ctx.tenantId), group.id);
      const members = db('contact_companies')
        .where('tenant_id', ctx.tenantId)
        .whereIn('company_id', ids);
      if (f.former !== true) members.whereNull('end_date');
      query[inOrNot]('contacts.id', members.select('contact_id'));
      return;
    }
    case 'label': {
      const label = f.id
        ? await db('labels').where({ id: f.id, tenant_id: ctx.tenantId }).first('id')
        : undefined;
      if (!label) throw new ValidationError('Label not found', { id: 'Label not found' });
      query[inOrNot]('contacts.id', db('contact_labels').where('label_id', label.id).select('contact_id'));
      return;
    }
    case 'birth_year':
      if (f.from) query.where('contacts.birth_year', '>=', f.from);
      if (f.to) query.where('contacts.birth_year', '<=', f.to);
      return;
    case 'birth_month':
      if (f.value !== undefined && f.value >= 1 && f.value <= 12) {
        query.where('contacts.birth_month', f.value);
      }
      return;
    case 'relation':
      query[inOrNot]('contacts.id', withRole(ctx, f.role));
      return;
    case 'field':
      query[inOrNot]('contacts.id', withField(ctx, f.field));
      return;
    case 'city':
      if (!f.value) return;
      query.whereIn(
        'contacts.id',
        db('contact_addresses')
          .join('addresses', 'contact_addresses.address_id', 'addresses.id')
          .where('contact_addresses.tenant_id', ctx.tenantId)
          .whereNull('contact_addresses.moved_out_at')
          .where((w) => {
            w.where('addresses.city', 'like', `%${f.value}%`).orWhere('addresses.postal_code', f.value);
          })
          .select('contact_addresses.contact_id')
      );
      return;
    case 'deceased':
      if (negate) query.whereNull('contacts.deceased_date');
      else query.whereNotNull('contacts.deceased_date');
      return;
  }
}

// ── Columns: each loader answers by contact id ──

type FieldRow = {
  contact_id: number;
  id: number;
  value: string;
  label: string | null;
  type: string;
  protocol: string | null;
};

async function loadFields(ctx: MemberCtx, ids: readonly number[], names: readonly string[]) {
  const out = new Map<number, ReportFields>();
  if (!ids.length || !names.length) return out;
  const rows: FieldRow[] = await db('contact_fields')
    .join('contact_field_types', 'contact_fields.field_type_id', 'contact_field_types.id')
    .where('contact_fields.tenant_id', ctx.tenantId)
    .whereIn('contact_fields.contact_id', ids)
    .whereIn('contact_field_types.name', names)
    .whereRaw("TRIM(contact_fields.value) <> ''")
    .orderBy(['contact_fields.sort_order', 'contact_fields.id'])
    .select(
      'contact_fields.contact_id',
      'contact_fields.id',
      'contact_fields.value',
      'contact_fields.label',
      'contact_field_types.name as type',
      'contact_field_types.protocol'
    );
  for (const r of rows) {
    const byType = out.get(r.contact_id) ?? {};
    out.set(r.contact_id, byType);
    (byType[r.type] ??= []).push({
      id: r.id,
      value: r.value,
      label: r.label || null,
      protocol: r.protocol || null
    });
  }
  return out;
}

type Address = NonNullable<ReportRow['address']>;

async function loadAddresses(ctx: MemberCtx, ids: readonly number[]) {
  const out = new Map<number, Address>();
  if (!ids.length) return out;
  const rows: ({ contact_id: number } & { [K in keyof Address]: string | null })[] = await db(
    'contact_addresses'
  )
    .join('addresses', 'contact_addresses.address_id', 'addresses.id')
    .where('contact_addresses.tenant_id', ctx.tenantId)
    .whereIn('contact_addresses.contact_id', ids)
    .whereNull('contact_addresses.moved_out_at')
    .orderBy('contact_addresses.is_primary', 'desc')
    .select(
      'contact_addresses.contact_id',
      'addresses.street',
      'addresses.postal_code',
      'addresses.city'
    );
  for (const r of rows) {
    if (out.has(r.contact_id)) continue; // the primary, or else the first, current address
    out.set(r.contact_id, {
      street: r.street || '',
      postal_code: r.postal_code || '',
      city: r.city || ''
    });
  }
  return out;
}

async function loadGroups(ctx: MemberCtx, ids: readonly number[]) {
  const out = new Map<number, NonNullable<ReportRow['groups']>>();
  if (!ids.length) return out;
  const rows: { contact_id: number; uuid: string; name: string }[] = await db('contact_companies')
    .join('companies', 'contact_companies.company_id', 'companies.id')
    .where('companies.tenant_id', ctx.tenantId)
    .whereIn('contact_companies.contact_id', ids)
    .whereNull('contact_companies.end_date')
    .orderBy('companies.name')
    .select('contact_companies.contact_id', 'companies.uuid', 'companies.name');
  for (const r of rows) {
    const list = out.get(r.contact_id) ?? [];
    out.set(r.contact_id, list);
    if (!list.some((g) => g.uuid === r.uuid)) list.push({ uuid: r.uuid, name: r.name });
  }
  return out;
}

async function loadLabels(ctx: MemberCtx, ids: readonly number[]) {
  const out = new Map<number, NonNullable<ReportRow['labels']>>();
  if (!ids.length) return out;
  const rows: { contact_id: number; name: string; color: string | null }[] = await db(
    'contact_labels'
  )
    .join('labels', 'contact_labels.label_id', 'labels.id')
    .where('labels.tenant_id', ctx.tenantId)
    .whereIn('contact_labels.contact_id', ids)
    .orderBy('labels.name')
    .select('contact_labels.contact_id', 'labels.name', 'labels.color');
  for (const r of rows) {
    out.set(r.contact_id, [...(out.get(r.contact_id) ?? []), { name: r.name, color: r.color }]);
  }
  return out;
}

type RelationColumn = Extract<ReportColumn, { type: 'relation' }>;

/** The visible people who are each role to each person (current relationships), with their fields. */
async function loadRelations(
  ctx: MemberCtx,
  ids: readonly number[],
  columns: readonly RelationColumn[]
) {
  const out = new Map<number, Map<string, ReportRelated[]>>();
  const roles = [...new Set(columns.map((c) => c.role))];
  if (!ids.length || !roles.length) return out;

  const current = (q: Query) => q.where('r.tenant_id', ctx.tenantId).whereNull('r.end_date');
  type Link = { owner: number; other: number; role: string };
  const [forward, inverse]: Link[][] = await Promise.all([
    db('relationships as r')
      .join('relationship_types as rt', 'r.relationship_type_id', 'rt.id')
      .modify(current)
      .whereIn('r.contact_id', ids)
      .whereIn('rt.name', roles)
      .select('r.contact_id as owner', 'r.related_contact_id as other', 'rt.name as role'),
    db('relationships as r')
      .join('relationship_types as rt', 'r.relationship_type_id', 'rt.id')
      .modify(current)
      .whereIn('r.related_contact_id', ids)
      .whereIn('rt.inverse_name', roles)
      .select('r.related_contact_id as owner', 'r.contact_id as other', 'rt.inverse_name as role')
  ]);
  const links = [...forward, ...inverse];
  const otherIds = [...new Set(links.map((l) => l.other))];
  if (!otherIds.length) return out;

  const people: {
    id: number;
    uuid: string;
    first_name: string;
    last_name: string | null;
    deceased_date: Date | string | null;
    created_by: number | null;
  }[] = await db('contacts')
    .modify(visibleContacts(ctx))
    .whereIn('contacts.id', otherIds)
    .select(
      'contacts.id',
      'contacts.uuid',
      'contacts.first_name',
      'contacts.last_name',
      'contacts.deceased_date',
      'contacts.created_by'
    );
  const personById = new Map(people.map((p) => [p.id, p]));
  const fieldNames = [...new Set(columns.flatMap((c) => c.fields))];
  const fieldsById = await loadFields(
    ctx,
    people.map((p) => p.id),
    fieldNames
  );

  for (const l of links) {
    const p = personById.get(l.other);
    if (!p || l.other === l.owner) continue;
    const byRole = out.get(l.owner) ?? new Map<string, ReportRelated[]>();
    out.set(l.owner, byRole);
    const list = byRole.get(l.role) ?? [];
    byRole.set(l.role, list);
    if (list.some((x) => x.uuid === p.uuid)) continue;
    list.push({
      uuid: p.uuid,
      first_name: p.first_name,
      last_name: p.last_name,
      deceased: Boolean(p.deceased_date),
      fields: fieldsById.get(p.id) ?? {},
      mine: p.created_by === ctx.userId
    });
  }
  return out;
}

type PersonRow = {
  id: number;
  uuid: string;
  first_name: string;
  last_name: string | null;
  nickname: string | null;
  birth_day: number | null;
  birth_month: number | null;
  birth_year: number | null;
  deceased_date: Date | string | null;
  is_favorite: number | boolean;
  avatar: string | null;
  created_by: number | null;
};

/** POST /api/reports/contacts */
export async function contactReport(
  anyCtx: Ctx,
  request: ContactReportRequest
): Promise<ContactReport> {
  const ctx = requireMember(anyCtx);
  // A field column without a field, or a relation column without a role, asks for nothing.
  const columns = request.columns.filter(
    (c) => !(c.type === 'field' && !c.field) && !(c.type === 'relation' && !c.role)
  );

  const query = db('contacts').modify(visibleContacts(ctx));
  for (const f of request.filters) await applyFilter(ctx, query, f);

  const [counted] = (await query.clone().count('contacts.id as count')) as { count: number }[];
  const total = Number(counted?.count ?? 0);
  const contacts: PersonRow[] = await query
    .select(
      'contacts.id',
      'contacts.uuid',
      'contacts.first_name',
      'contacts.last_name',
      'contacts.nickname',
      'contacts.birth_day',
      'contacts.birth_month',
      'contacts.birth_year',
      'contacts.deceased_date',
      'contacts.is_favorite',
      'contacts.created_by',
      avatarColumn()
    )
    .orderBy(['contacts.first_name', 'contacts.last_name'])
    .limit(REPORT_MAX_ROWS);

  const ids = contacts.map((c) => c.id);
  const has = (type: ReportColumn['type']) => columns.some((c) => c.type === type);
  const fieldNames = columns.flatMap((c) => (c.type === 'field' ? [c.field] : []));
  const relationColumns = columns.filter((c): c is RelationColumn => c.type === 'relation');

  const [fields, addresses, groups, labels, relations] = await Promise.all([
    loadFields(ctx, ids, fieldNames),
    has('address') ? loadAddresses(ctx, ids) : new Map<number, Address>(),
    has('groups') ? loadGroups(ctx, ids) : undefined,
    has('labels') ? loadLabels(ctx, ids) : undefined,
    loadRelations(ctx, ids, relationColumns)
  ]);

  const rows = contacts.map((c): ReportRow => {
    const row: ReportRow = {
      uuid: c.uuid,
      first_name: c.first_name,
      last_name: c.last_name,
      nickname: c.nickname,
      birth_day: c.birth_day,
      birth_month: c.birth_month,
      birth_year: c.birth_year,
      deceased_date: c.deceased_date === null ? null : toIso(c.deceased_date),
      is_favorite: Boolean(c.is_favorite),
      avatar: c.avatar,
      fields: fields.get(c.id) ?? {},
      mine: c.created_by === ctx.userId
    };
    if (has('address')) row.address = addresses.get(c.id) ?? null;
    if (groups) row.groups = groups.get(c.id) ?? [];
    if (labels) row.labels = labels.get(c.id) ?? [];
    if (relationColumns.length) {
      const byRole = relations.get(c.id);
      row.relations = Object.fromEntries(
        relationColumns.map((rc) => [rc.role, byRole?.get(rc.role) ?? []])
      );
    }
    return row;
  });

  return { total, truncated: total > rows.length, rows };
}
