// Reading groups for v2: the list (with who of yours is in each) and a group's page
// (members, children with their parents, and the rest). Writing goes through
// service.ts, the only writer of the group tables (domain/ownership.ts).
import { db } from '../../db.js';
import type {
  GroupDate,
  GroupDirectory,
  GroupMemberHistory,
  GroupMembership,
  GroupPage,
  GroupPerson,
  MemberSpan
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { ancestorIds, ancestorPath, buildGroupTree, descendantIds } from '../../utils/group-tree.js';
import { requireMember, type MemberCtx } from '../contacts/access.ts';
import { loadCircle, toIso } from '../contacts/queries.ts';
import { groupPostCount } from '../posts/queries.ts';
import { PARENT_TYPES, groupFamilies, type ParentEdge } from './families.ts';
import { findGroup } from './service.ts';

type CompanyRow = {
  id: number;
  uuid: string;
  name: string;
  type: string;
  description: string | null;
  logo_path: string | null;
  parent_id: number | null;
  is_followed: number | boolean;
  latitude: string | number | null;
  longitude: string | number | null;
};

type Tree = { byId: Map<number, CompanyRow>; childrenOf: Map<number, number[]> };

function treeOf(rows: readonly CompanyRow[]): Tree {
  return buildGroupTree(rows) as Tree;
}

const below = (tree: Tree, id: number) => descendantIds(tree, id) as number[];
const above = (tree: Tree, id: number) => ancestorPath(tree, id) as { uuid: string; name: string }[];

const coordinate = (v: string | number | null) => (v === null || v === '' ? null : Number(v));

function loadCompanies(ctx: MemberCtx) {
  return db('companies')
    .where('tenant_id', ctx.tenantId)
    .select(
      'id',
      'uuid',
      'name',
      'type',
      'description',
      'logo_path',
      'parent_id',
      'is_followed',
      'latitude',
      'longitude'
    )
    .orderBy('name') as Promise<CompanyRow[]>;
}

/** GET /api/companies/directory */
export async function groupDirectory(anyCtx: Ctx): Promise<GroupDirectory> {
  const ctx = requireMember(anyCtx);
  const [circle, companies] = await Promise.all([loadCircle(ctx), loadCompanies(ctx)]);
  const tree = treeOf(companies);

  const membersOf = new Map<number, Set<number>>();
  for (const m of circle.memberships) {
    if (!circle.people.has(m.contactId)) continue;
    const set = membersOf.get(m.groupId) ?? new Set();
    set.add(m.contactId);
    membersOf.set(m.groupId, set);
  }

  return {
    groups: companies
      .map((g) => {
        const members = new Set<number>();
        for (const id of below(tree, g.id)) for (const c of membersOf.get(id) ?? []) members.add(c);
        const yours = [...members]
          .filter((id) => circle.closeness.family.has(id))
          .sort((a, b) => (circle.closeness.family.get(a) ?? 0) - (circle.closeness.family.get(b) ?? 0));
        const parent = g.parent_id === null ? undefined : tree.byId.get(g.parent_id);
        return {
          uuid: g.uuid,
          name: g.name,
          type: g.type,
          description: g.description,
          logo: g.logo_path,
          parent: parent ? { uuid: parent.uuid, name: parent.name } : null,
          path: above(tree, g.id).map((a) => a.name),
          member_count: members.size,
          subgroup_count: (tree.childrenOf.get(g.id) ?? []).length,
          is_followed: Boolean(g.is_followed),
          yours: yours.flatMap((id) => {
            const p = circle.people.get(id);
            return p
              ? [{ uuid: p.uuid, first_name: p.first_name, last_name: p.last_name, is_self: id === circle.selfId }]
              : [];
          }),
          latitude: coordinate(g.latitude),
          longitude: coordinate(g.longitude)
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'nb'))
  };
}

type LinkRow = {
  link_id: number;
  contact_id: number;
  company_id: number;
  title: string | null;
  start_date: Date | string | null;
};

/** Who is a parent of whom, among the people in `visible`. */
async function parentEdges(ctx: MemberCtx, visible: ReadonlySet<number>): Promise<ParentEdge[]> {
  const rows = (await db('relationships')
    .join('relationship_types', 'relationships.relationship_type_id', 'relationship_types.id')
    .where('relationships.tenant_id', ctx.tenantId)
    .where((w) =>
      w.whereIn('relationship_types.name', PARENT_TYPES).orWhereIn('relationship_types.inverse_name', PARENT_TYPES)
    )
    .select(
      'relationships.contact_id as a',
      'relationships.related_contact_id as b',
      'relationship_types.name as type'
    )) as { a: number; b: number; type: string }[];
  const edges: ParentEdge[] = [];
  for (const r of rows) {
    if (!visible.has(r.a) || !visible.has(r.b)) continue;
    // (a, b, type): b is a's type. A parent type makes b the parent; otherwise the
    // inverse is the parent type, and a is b's parent.
    edges.push(PARENT_TYPES.includes(r.type) ? { childId: r.a, parentId: r.b } : { childId: r.b, parentId: r.a });
  }
  return edges;
}

function ageOf(birthYear: number | null, month: number | null, day: number | null, now = new Date()): number | null {
  if (!birthYear) return null;
  const birthdayPassed =
    month === null || now.getMonth() + 1 > month || (now.getMonth() + 1 === month && now.getDate() >= (day ?? 1));
  return now.getFullYear() - birthYear - (birthdayPassed ? 0 : 1);
}

type DateRow = Omit<GroupDate, 'group'> & { company_id: number; group_uuid: string; group_name: string };

/**
 * The group's own dates («Juleavslutning») and those of the groups above it («Juleavslutning
 * · Haukås skole»), by day and time. A subgroup's dates are on its own page only.
 */
async function loadDates(ctx: MemberCtx, tree: Tree, groupId: number): Promise<GroupDate[]> {
  const rows = (await db('group_dates')
    .join('companies', 'group_dates.company_id', 'companies.id')
    .where('group_dates.tenant_id', ctx.tenantId)
    .whereIn('group_dates.company_id', [groupId, ...(ancestorIds(tree, groupId) as number[])])
    .select(
      'group_dates.id',
      'group_dates.title',
      db.raw("DATE_FORMAT(group_dates.`date`, '%Y-%m-%d') as `date`"),
      db.raw("TIME_FORMAT(group_dates.`time`, '%H:%i') as `time`"),
      'group_dates.note',
      'group_dates.company_id',
      'companies.uuid as group_uuid',
      'companies.name as group_name'
    )
    .orderBy([
      { column: 'group_dates.date' },
      { column: 'group_dates.time' },
      { column: 'group_dates.id' }
    ])) as DateRow[];
  return rows.map(({ company_id, group_uuid, group_name, ...date }) => ({
    ...date,
    group: company_id === groupId ? null : { uuid: group_uuid, name: group_name }
  }));
}

/** GET /api/companies/:uuid/page */
export async function groupPage(anyCtx: Ctx, uuid: string): Promise<GroupPage> {
  const ctx = requireMember(anyCtx);
  const group = await findGroup(ctx, uuid);
  const [circle, companies] = await Promise.all([loadCircle(ctx), loadCompanies(ctx)]);
  const tree = treeOf(companies);
  const dates = await loadDates(ctx, tree, group.id);
  const subtree = below(tree, group.id);

  const links = (await db('contact_companies')
    .whereIn('company_id', subtree)
    .where('tenant_id', ctx.tenantId)
    .select(
      'id as link_id',
      'contact_id',
      'company_id',
      'title',
      'start_date',
      db.raw('end_date IS NOT NULL as ended')
    )
    .orderBy('id')) as (LinkRow & { ended: number })[];

  // One membership per person: the one in this group before one in a subgroup.
  const membership = new Map<number, LinkRow>();
  const former = new Set<number>();
  for (const link of links) {
    if (!circle.people.has(link.contact_id)) continue;
    if (link.ended) {
      former.add(link.contact_id);
      continue;
    }
    const known = membership.get(link.contact_id);
    if (!known || (known.company_id !== group.id && link.company_id === group.id)) {
      membership.set(link.contact_id, link);
    }
  }
  for (const id of membership.keys()) former.delete(id);

  const visible = new Set(circle.people.keys());
  const members = circle.contacts.filter((c) => membership.has(c.id));
  const postCount = await groupPostCount(ctx, subtree);
  const result = groupFamilies({
    type: group.type,
    show: group.show_families == null ? null : Boolean(group.show_families),
    members: members.map((c) => ({
      id: c.id,
      title: membership.get(c.id)?.title ?? null,
      age: ageOf(c.birth_year, c.birth_month, c.birth_day)
    })),
    parents: await parentEdges(ctx, visible)
  });

  const shown = new Set(members.map((c) => c.id));
  for (const f of result?.families ?? []) for (const p of f.parents) shown.add(p);
  // Sensitive people are only seen in sensitive mode, so only then is there anyone to mark
  const sensitive = new Set<number>(
    ctx.showSensitive && shown.size
      ? ((await db('contacts')
          .whereIn('id', [...shown])
          .where({ tenant_id: ctx.tenantId, is_sensitive: true })
          .pluck('id')) as number[])
      : []
  );

  const uuidOf = (id: number) => circle.people.get(id)?.uuid ?? '';
  const byName = (a: number, b: number) =>
    (circle.people.get(a)?.first_name ?? '').localeCompare(circle.people.get(b)?.first_name ?? '', 'nb');
  const membershipOf = (id: number): GroupMembership | null => {
    const link = membership.get(id);
    if (!link) return null;
    const where = link.company_id === group.id ? null : tree.byId.get(link.company_id);
    return {
      link_id: link.link_id,
      title: link.title,
      start_date: link.start_date === null ? null : toIso(link.start_date),
      group: where ? { uuid: where.uuid, name: where.name } : null
    };
  };

  const people: GroupPerson[] = circle.contacts
    .filter((c) => shown.has(c.id))
    .map((c) => ({
      uuid: c.uuid,
      first_name: c.first_name,
      last_name: c.last_name,
      avatar: c.avatar,
      birth_day: c.birth_day,
      birth_month: c.birth_month,
      birth_year: c.birth_year,
      deceased: Boolean(c.deceased_date),
      family: circle.closeness.family.has(c.id) && c.id !== circle.selfId,
      is_self: c.id === circle.selfId,
      sensitive: sensitive.has(c.id),
      member: membershipOf(c.id)
    }));

  const memberCount = (id: number) => {
    const ids = new Set(below(tree, id));
    const set = new Set<number>();
    for (const [contactId, link] of membership) if (ids.has(link.company_id)) set.add(contactId);
    return set.size;
  };

  return {
    group: {
      uuid: group.uuid,
      name: group.name,
      type: group.type,
      description: group.description,
      notes: group.notes,
      logo: group.logo_path,
      is_followed: Boolean(group.is_followed),
      show_families: result !== null,
      path: above(tree, group.id),
      children: (tree.childrenOf.get(group.id) ?? [])
        .map((id) => tree.byId.get(id))
        .filter((g): g is CompanyRow => Boolean(g))
        .sort((a, b) => a.name.localeCompare(b.name, 'nb'))
        .map((g) => ({
          uuid: g.uuid,
          name: g.name,
          type: g.type,
          logo: g.logo_path,
          member_count: memberCount(g.id)
        })),
      address: group.address,
      latitude: coordinate(group.latitude),
      longitude: coordinate(group.longitude),
      website: group.website,
      phone: group.phone,
      email: group.email,
      org_number: group.org_number,
      industry: group.industry
    },
    people,
    families: result
      ? result.families.map((f) => ({
          child: uuidOf(f.child),
          parents: [...f.parents].sort(byName).map(uuidOf)
        }))
      : null,
    others: result ? result.others.map(uuidOf) : [],
    former_count: former.size,
    post_count: postCount,
    dates
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A DATE as YYYY-MM-DD: the driver reads it as local midnight. */
function ymd(value: Date | string | null): string | null {
  if (value === null) return null;
  if (value instanceof Date) return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  return value.slice(0, 10);
}

/** GET /api/companies/:uuid/member-history */
export async function groupMemberHistory(anyCtx: Ctx, uuid: string): Promise<GroupMemberHistory> {
  const ctx = requireMember(anyCtx);
  const group = await findGroup(ctx, uuid);
  const [circle, companies] = await Promise.all([loadCircle(ctx), loadCompanies(ctx)]);
  const links = (await db('contact_companies')
    .whereIn('company_id', below(treeOf(companies), group.id))
    .where('tenant_id', ctx.tenantId)
    .orderBy('id')
    .select('contact_id', 'start_date', 'end_date')) as {
    contact_id: number;
    start_date: Date | string | null;
    end_date: Date | string | null;
  }[];
  const spans = new Map<number, MemberSpan[]>();
  for (const l of links) {
    if (!circle.people.has(l.contact_id)) continue;
    spans.set(l.contact_id, [...(spans.get(l.contact_id) ?? []), { start: ymd(l.start_date), end: ymd(l.end_date) }]);
  }
  const sensitive = new Set<number>(
    ctx.showSensitive && spans.size
      ? ((await db('contacts')
          .whereIn('id', [...spans.keys()])
          .where({ tenant_id: ctx.tenantId, is_sensitive: true })
          .pluck('id')) as number[])
      : []
  );
  return {
    members: circle.contacts
      .filter((c) => spans.has(c.id))
      .map((c) => ({
        uuid: c.uuid,
        first_name: c.first_name,
        last_name: c.last_name,
        avatar: c.avatar,
        birth_day: c.birth_day,
        birth_month: c.birth_month,
        birth_year: c.birth_year,
        deceased_date: ymd(c.deceased_date),
        is_self: c.id === circle.selfId,
        sensitive: sensitive.has(c.id),
        spans: spans.get(c.id) ?? []
      }))
  };
}
