// Relationships that do not add up (Innstillinger → Opprydding → Relasjoner), by v1's checks:
// someone related to themselves, the same pair and type twice, birth years that do not fit
// (a parent younger than the child), and rows the rest of the family says are the wrong way
// round (utils/relationship-direction.js). Only relationships between people the caller may
// see. They are fixed with the relationship service: turned around or deleted.
import { db } from '../../db.js';
import type { ConsistencyIssue, IssuePerson } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { findReversedRelationships } from '../../utils/relationship-direction.js';
import { requireMember, visibleContacts } from '../contacts/access.ts';

type Row = {
  rel_id: number;
  c1_id: number;
  c1_uuid: string;
  c1_first: string;
  c1_last: string | null;
  c1_birth: number | null;
  c1_avatar: string | null;
  c2_id: number;
  c2_uuid: string;
  c2_first: string;
  c2_last: string | null;
  c2_birth: number | null;
  c2_avatar: string | null;
  type: string;
};

type Reversed = Map<
  number,
  { reason: 'birth_year' | 'generation' | 'pet'; severity: 'high' | 'medium' | 'low'; evidence?: number[] }
>;

const SEVERITY = { high: 0, medium: 1, low: 2 } as const;

/** The issues in a set of rows: «c2 is c1's type» as stored. */
export function issuesIn(rows: readonly Row[]): ConsistencyIssue[] {
  const issues: ConsistencyIssue[] = [];
  const person = (r: Row, n: 1 | 2): IssuePerson =>
    n === 1
      ? { uuid: r.c1_uuid, first_name: r.c1_first, last_name: r.c1_last, avatar: r.c1_avatar ?? null, birth_year: r.c1_birth }
      : { uuid: r.c2_uuid, first_name: r.c2_first, last_name: r.c2_last, avatar: r.c2_avatar ?? null, birth_year: r.c2_birth };
  const add = (r: Row, type: ConsistencyIssue['type'], severity: ConsistencyIssue['severity'], message: string) =>
    issues.push({ type, severity, rel_id: r.rel_id, contact1: person(r, 1), contact2: person(r, 2), rel_type: r.type, message });

  const seen = new Set<string>();
  for (const r of rows) {
    if (r.c1_id === r.c2_id) {
      add(r, 'self', 'high', 'Person is related to themselves');
      continue;
    }
    const key = `${Math.min(r.c1_id, r.c2_id)}-${Math.max(r.c1_id, r.c2_id)}-${r.type}`;
    if (seen.has(key)) add(r, 'duplicate', 'medium', 'Duplicate relationship');
    seen.add(key);

    if (r.c1_birth && r.c2_birth) {
      const gap = r.c1_birth - r.c2_birth; // > 0: c2 is older
      if (r.type === 'parent' && gap < 0) {
        add(r, 'age', 'high', `Parent ${r.c2_first} (${r.c2_birth}) is younger than child ${r.c1_first} (${r.c1_birth})`);
      }
      if (r.type === 'parent' && gap >= 0 && gap < 12) {
        add(r, 'age', 'medium', `Parent only ${gap} years older than child`);
      }
      if (r.type === 'grandparent' && gap < 0) {
        add(r, 'age', 'high', `Grandparent (${r.c2_birth}) is younger than grandchild (${r.c1_birth})`);
      }
      if (r.type === 'spouse' && Math.abs(gap) > 40) {
        add(r, 'age', 'low', `Spouse age gap: ${Math.abs(gap)} years`);
      }
    }
  }

  // Rows that only fit the family (or the birth years) the other way round, with the rows
  // that say so
  const reversed = findReversedRelationships(rows) as Reversed;
  const byRel = new Map(issues.map((i) => [i.rel_id, i]));
  const rowById = new Map(rows.map((r) => [r.rel_id, r]));
  const evidenceOf = (ids: number[] | undefined) =>
    ids
      ?.map((id) => rowById.get(id))
      .filter((r): r is Row => !!r)
      .map((r) => ({ rel_id: r.rel_id, contact1: person(r, 1), contact2: person(r, 2), rel_type: r.type }));
  for (const r of rows) {
    const hit = reversed.get(r.rel_id);
    if (!hit) continue;
    const evidence = evidenceOf(hit.evidence);
    const existing = byRel.get(r.rel_id);
    if (existing) {
      existing.suggest_swap = true;
      existing.reason = existing.reason ?? hit.reason;
      if (evidence && !existing.evidence) existing.evidence = evidence;
      continue;
    }
    issues.push({
      type: 'direction',
      severity: hit.severity,
      rel_id: r.rel_id,
      reason: hit.reason,
      suggest_swap: true,
      contact1: person(r, 1),
      contact2: person(r, 2),
      rel_type: r.type,
      message: `${r.c2_first} is stored as ${r.type} of ${r.c1_first}; the family suggests the reverse`,
      ...(evidence ? { evidence } : {})
    });
  }
  return issues.sort((a, b) => SEVERITY[a.severity] - SEVERITY[b.severity]);
}

const avatar = (alias: string) =>
  db.raw(
    `(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = ${alias}.id AND cp.is_primary = true LIMIT 1) as ${alias}_avatar`
  );

/** GET /api/relationships/consistency: the most serious first. */
export async function consistencyIssues(anyCtx: Ctx): Promise<{ issues: ConsistencyIssue[] }> {
  const ctx = requireMember(anyCtx);
  const rows = (await db('relationships')
    .join('relationship_types', 'relationships.relationship_type_id', 'relationship_types.id')
    .join('contacts as c1', 'relationships.contact_id', 'c1.id')
    .join('contacts as c2', 'relationships.related_contact_id', 'c2.id')
    .where('relationships.tenant_id', ctx.tenantId)
    .modify(visibleContacts(ctx, 'c1'))
    .modify(visibleContacts(ctx, 'c2'))
    .select(
      'relationships.id as rel_id',
      'c1.id as c1_id',
      'c1.uuid as c1_uuid',
      'c1.first_name as c1_first',
      'c1.last_name as c1_last',
      'c1.birth_year as c1_birth',
      'c2.id as c2_id',
      'c2.uuid as c2_uuid',
      'c2.first_name as c2_first',
      'c2.last_name as c2_last',
      'c2.birth_year as c2_birth',
      'relationship_types.name as type',
      avatar('c1'),
      avatar('c2')
    )
    .orderBy('relationships.id')) as Row[];
  return { issues: issuesIn(rows) };
}
