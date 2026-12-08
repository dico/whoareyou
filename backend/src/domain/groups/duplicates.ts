// Groups that exist twice (Innstillinger → Opprydding → Like grupper): two groups in the
// household with the same name, case and spaces aside, often from an import. Each pair is
// shown with what is in it, so the right one can stay when they are merged (merge.ts). A pair
// marked «not the same group» is left out until it is brought back, as for people
// (domain/contacts/duplicates.ts). The routes are for clean-up ('cleanup', as merging people).
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type {
  CleanupDone,
  DismissedGroupDuplicates,
  DuplicateGroup,
  GroupDuplicateDismissal,
  GroupDuplicates
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { ancestorPath, buildGroupTree } from '../../utils/group-tree.js';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember, type MemberCtx } from '../contacts/access.ts';
import { toIso } from '../contacts/queries.ts';
import { groupPostCount } from '../posts/queries.ts';

type Row = {
  id: number;
  uuid: string;
  name: string;
  type: string;
  logo_path: string | null;
  description: string | null;
  parent_id: number | null;
  created_at: Date | string | null;
};

/** The name as it is compared: «Prosessplattform  Workshop » is «prosessplattform workshop». */
export function sameName(name: string): string {
  return name.normalize('NFC').toLocaleLowerCase('nb').replace(/\s+/g, ' ').trim();
}

const pairKey = (a: number, b: number) => `${Math.min(a, b)}-${Math.max(a, b)}`;

async function requireCleanup(anyCtx: Ctx): Promise<MemberCtx> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  return ctx;
}

/** How many of each per group: current and former members, dates. */
async function countBy(table: string, ids: readonly number[], where?: (q: Knex.QueryBuilder) => void) {
  const q = db(table).whereIn(`${table}.company_id`, ids).groupBy(`${table}.company_id`);
  where?.(q);
  const rows = (await q.select(`${table}.company_id as id`).count('* as n')) as { id: number; n: number | string }[];
  return new Map(rows.map((r) => [r.id, Number(r.n)]));
}

/** GET /api/companies/tools/duplicates */
export async function findGroupDuplicates(anyCtx: Ctx): Promise<GroupDuplicates> {
  const ctx = await requireCleanup(anyCtx);
  const groups = (await db('companies')
    .where({ tenant_id: ctx.tenantId })
    .select('id', 'uuid', 'name', 'type', 'logo_path', 'description', 'parent_id', 'created_at')
    .orderBy('id')) as Row[];

  const byName = new Map<string, Row[]>();
  for (const g of groups) {
    const key = sameName(g.name);
    if (!key) continue;
    byName.set(key, [...(byName.get(key) ?? []), g]);
  }
  const dismissed = (await db('dismissed_group_duplicates')
    .where({ tenant_id: ctx.tenantId })
    .select('company1_id', 'company2_id')) as { company1_id: number; company2_id: number }[];
  const notSame = new Set(dismissed.map((d) => pairKey(d.company1_id, d.company2_id)));

  const pairs: [Row, Row][] = [];
  for (const same of byName.values()) {
    for (let i = 0; i < same.length; i++) {
      for (let j = i + 1; j < same.length; j++) {
        const a = same[i]!;
        const b = same[j]!;
        if (!notSame.has(pairKey(a.id, b.id))) pairs.push([a, b]);
      }
    }
  }
  if (!pairs.length) return { duplicates: [] };

  const ids = [...new Set(pairs.flat().map((g) => g.id))];
  const living = (q: Knex.QueryBuilder) =>
    q.join('contacts', 'contact_companies.contact_id', 'contacts.id').whereNull('contacts.deleted_at');
  const [current, former, dates] = await Promise.all([
    countBy('contact_companies', ids, (q) => living(q).whereNull('contact_companies.end_date')),
    countBy('contact_companies', ids, (q) => living(q).whereNotNull('contact_companies.end_date')),
    countBy('group_dates', ids)
  ]);
  const posts = new Map<number, number>();
  for (const id of ids) posts.set(id, await groupPostCount(ctx, [id]));
  const tree = buildGroupTree(groups);
  const subgroups = new Map<number, number>();
  for (const g of groups) if (g.parent_id !== null) subgroups.set(g.parent_id, (subgroups.get(g.parent_id) ?? 0) + 1);

  const summary = (g: Row): DuplicateGroup => ({
    uuid: g.uuid,
    name: g.name,
    type: g.type,
    logo: g.logo_path,
    description: g.description,
    path: (ancestorPath(tree, g.id) as { name: string }[]).map((p) => p.name),
    member_count: current.get(g.id) ?? 0,
    former_count: former.get(g.id) ?? 0,
    subgroup_count: subgroups.get(g.id) ?? 0,
    post_count: posts.get(g.id) ?? 0,
    date_count: dates.get(g.id) ?? 0,
    created_at: g.created_at === null ? null : toIso(g.created_at)
  });
  return {
    duplicates: pairs
      .sort(([a], [b]) => a.name.localeCompare(b.name, 'nb'))
      .map(([a, b]) => ({ group1: summary(a), group2: summary(b) }))
  };
}

/** Both groups of the household; otherwise 404. */
async function pairOf(ctx: MemberCtx, input: GroupDuplicateDismissal) {
  const rows = (await db('companies')
    .where({ tenant_id: ctx.tenantId })
    .whereIn('uuid', [input.group1_uuid, input.group2_uuid])
    .select('id', 'uuid')) as { id: number; uuid: string }[];
  const a = rows.find((r) => r.uuid === input.group1_uuid);
  const b = rows.find((r) => r.uuid === input.group2_uuid);
  if (!a || !b || a.id === b.id) throw new NotFoundError('Company not found');
  return { tenant_id: ctx.tenantId, company1_id: Math.min(a.id, b.id), company2_id: Math.max(a.id, b.id) };
}

/** POST /api/companies/tools/dismiss-duplicate: «not the same group». */
export async function dismissGroupDuplicate(anyCtx: Ctx, input: GroupDuplicateDismissal): Promise<CleanupDone> {
  const ctx = await requireCleanup(anyCtx);
  const where = await pairOf(ctx, input);
  await withTx(ctx, async (tx, emit) => {
    if (!(await tx('dismissed_group_duplicates').where(where).first('id'))) {
      await tx('dismissed_group_duplicates').insert({ ...where, dismissed_by: ctx.userId });
    }
    emit('cleanup.dismissed', { kind: 'group' });
  });
  return { success: true };
}

/** POST /api/companies/tools/restore-duplicate: back in the list. */
export async function restoreGroupDuplicate(anyCtx: Ctx, input: GroupDuplicateDismissal): Promise<CleanupDone> {
  const ctx = await requireCleanup(anyCtx);
  const where = await pairOf(ctx, input);
  await withTx(ctx, async (tx, emit) => {
    await tx('dismissed_group_duplicates').where(where).del();
    emit('cleanup.dismissed', { kind: 'group' });
  });
  return { success: true };
}

/** GET /api/companies/tools/dismissed-duplicates */
export async function dismissedGroupDuplicates(anyCtx: Ctx): Promise<DismissedGroupDuplicates> {
  const ctx = await requireCleanup(anyCtx);
  const rows = (await db('dismissed_group_duplicates as d')
    .join('companies as g1', 'd.company1_id', 'g1.id')
    .join('companies as g2', 'd.company2_id', 'g2.id')
    .where('d.tenant_id', ctx.tenantId)
    .select(
      'g1.uuid as uuid1',
      'g1.name as name1',
      'g1.logo_path as logo1',
      'g2.uuid as uuid2',
      'g2.name as name2',
      'g2.logo_path as logo2',
      'd.created_at'
    )
    .orderBy([
      { column: 'd.created_at', order: 'desc' },
      { column: 'd.id', order: 'desc' }
    ])) as {
    uuid1: string;
    name1: string;
    logo1: string | null;
    uuid2: string;
    name2: string;
    logo2: string | null;
    created_at: Date | string;
  }[];
  return {
    dismissed: rows.map((r) => ({
      group1: { uuid: r.uuid1, name: r.name1, logo: r.logo1 },
      group2: { uuid: r.uuid2, name: r.name2, logo: r.logo2 },
      created_at: toIso(r.created_at)
    }))
  };
}
