// Reading people. Writing goes through service.ts (the only writer of the
// contact tables, see domain/ownership.ts).
import { db } from '../../db.js';
import { getLinkedContactId } from '../../utils/tenant.js';
import type { ContactDirectory, ContextLine, DirectoryGroup, DirectoryLabel } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { visiblePosts } from '../posts/access.ts';
import { requireMember, visibleContacts, type MemberCtx } from './access.ts';
import { buildCloseness, type Context, type Edge, type Membership } from './closeness.ts';

/** The primary photo's thumbnail, as a column named avatar. */
export function avatarColumn(table = 'contacts') {
  return db.raw(
    `(SELECT cp.thumbnail_path FROM contact_photos cp
      WHERE cp.contact_id = ${table}.id AND cp.is_primary = true LIMIT 1) as avatar`
  );
}

type ContactRow = {
  id: number;
  uuid: string;
  first_name: string;
  last_name: string | null;
  nickname: string | null;
  avatar: string | null;
  birth_day: number | null;
  birth_month: number | null;
  birth_year: number | null;
  deceased_date: Date | string | null;
  is_favorite: number | boolean;
  how_we_met: string | null;
};

type GroupRow = {
  id: number;
  uuid: string;
  name: string;
  type: string;
  is_followed: number | boolean;
  logo_path: string | null;
};

/** Everything closeness.ts needs, loaded for the caller. */
async function loadCloseness(ctx: MemberCtx, contacts: readonly ContactRow[], groups: readonly GroupRow[]) {
  const [selfId, edges, memberships] = await Promise.all([
    getLinkedContactId(ctx.userId, ctx.tenantId) as Promise<number | null>,
    db('relationships')
      .join('relationship_types', 'relationships.relationship_type_id', 'relationship_types.id')
      .where('relationships.tenant_id', ctx.tenantId)
      .select(
        'relationships.contact_id as contactId',
        'relationships.related_contact_id as relatedId',
        'relationship_types.name as type',
        'relationship_types.inverse_name as inverse',
        'relationship_types.category as category'
      ) as Promise<Edge[]>,
    db('contact_companies')
      .where('tenant_id', ctx.tenantId)
      .whereNull('end_date')
      .select('contact_id as contactId', 'company_id as groupId', 'title') as Promise<Membership[]>
  ]);

  const closeness = buildCloseness({
    selfId,
    visible: new Set(contacts.map((c) => c.id)),
    edges,
    favorites: new Set(contacts.filter((c) => c.is_favorite).map((c) => c.id)),
    memberships,
    followedGroups: new Set(groups.filter((g) => g.is_followed).map((g) => g.id)),
    howWeMet: new Map(
      contacts.filter((c) => c.how_we_met?.trim()).map((c) => [c.id, c.how_we_met as string])
    )
  });
  // A row «owner» (pet → owner) makes contactId a pet: no birthday asked for, and so on.
  const pets = new Set(edges.filter((e) => e.type === 'owner').map((e) => e.contactId));
  return { selfId, closeness, memberships, pets };
}

/** Puts names on the ids in a context line. */
function describe(
  context: Context | null,
  people: ReadonlyMap<number, ContactRow>,
  groups: ReadonlyMap<number, GroupRow>
): ContextLine | null {
  if (!context) return null;
  const groupRef = (id: number | null) => {
    const g = id === null ? undefined : groups.get(id);
    return g ? { uuid: g.uuid, name: g.name } : null;
  };
  switch (context.kind) {
    case 'relation':
    case 'note':
      return context;
    case 'via': {
      const p = people.get(context.personId);
      if (!p) return null;
      return {
        kind: 'via',
        type: context.type,
        person: { uuid: p.uuid, first_name: p.first_name, last_name: p.last_name },
        group: groupRef(context.groupId)
      };
    }
    case 'group': {
      const group = groupRef(context.groupId);
      return group ? { kind: 'group', group, title: context.title } : null;
    }
  }
}

type Mentions = { last: string; mine: number; mineAt: string | null };

/**
 * Newest visible post about or tagging each person, and how many of those the caller wrote
 * (and when the newest of them was written): «@» in the composer suggests them first.
 */
async function mentionsOf(ctx: MemberCtx): Promise<Map<number, Mentions>> {
  const links = db('post_contacts')
    .select('contact_id', 'post_id')
    .unionAll((q) => {
      q.from('posts').whereNotNull('contact_id').select('contact_id', 'id as post_id');
    })
    .as('links');
  const rows: {
    contact_id: number;
    last: Date | string;
    mine: number | string;
    mine_at: Date | string | null;
  }[] = await db
    .from(links)
    .join('posts', 'posts.id', 'links.post_id')
    .modify(visiblePosts(ctx))
    .groupBy('links.contact_id')
    .select('links.contact_id')
    .max('posts.post_date as last')
    .select(
      db.raw('COUNT(DISTINCT CASE WHEN posts.created_by = ? THEN posts.id END) as mine', [ctx.userId]),
      db.raw('MAX(CASE WHEN posts.created_by = ? THEN posts.created_at END) as mine_at', [ctx.userId])
    );
  return new Map(
    rows.map((r) => [
      r.contact_id,
      { last: toIso(r.last), mine: Number(r.mine), mineAt: r.mine_at === null ? null : toIso(r.mine_at) }
    ])
  );
}

/** Others who live at one of the caller's own current addresses. */
async function livesWithMe(ctx: MemberCtx, selfId: number | null): Promise<Set<number>> {
  if (selfId === null) return new Set();
  const rows: { id: number }[] = await db('contact_addresses as mine')
    .join('contact_addresses as theirs', 'theirs.address_id', 'mine.address_id')
    .where({ 'mine.contact_id': selfId, 'mine.tenant_id': ctx.tenantId, 'theirs.tenant_id': ctx.tenantId })
    .whereNull('mine.moved_out_at')
    .whereNull('theirs.moved_out_at')
    .whereNot('theirs.contact_id', selfId)
    .distinct('theirs.contact_id as id');
  return new Set(rows.map((r) => r.id));
}

/** When each person was added, and when the caller last opened their page. */
async function addedAndViewed(ctx: MemberCtx): Promise<Map<number, { added: string | null; viewed: string | null }>> {
  const rows: { id: number; created_at: Date | string | null; viewed_at: Date | string | null }[] = await db(
    'contacts'
  )
    .leftJoin('contact_views as cv', (j) => {
      j.on('cv.contact_id', 'contacts.id').andOn('cv.user_id', db.raw('?', [ctx.userId]));
    })
    .where('contacts.tenant_id', ctx.tenantId)
    .whereNull('contacts.deleted_at')
    .select('contacts.id', 'contacts.created_at', 'cv.viewed_at');
  return new Map(
    rows.map((r) => [
      r.id,
      {
        added: r.created_at === null ? null : toIso(r.created_at),
        viewed: r.viewed_at === null ? null : toIso(r.viewed_at)
      }
    ])
  );
}

export function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

/**
 * Everyone the caller can see, the groups, and how close each person is to them.
 * The person list uses all of it; a person page picks out one person.
 */
export async function loadCircle(ctx: MemberCtx) {
  const [contacts, groups] = await Promise.all([
    db('contacts')
      .modify(visibleContacts(ctx))
      .select(
        'contacts.id',
        'contacts.uuid',
        'contacts.first_name',
        'contacts.last_name',
        'contacts.nickname',
        avatarColumn(),
        'contacts.birth_day',
        'contacts.birth_month',
        'contacts.birth_year',
        'contacts.deceased_date',
        'contacts.is_favorite',
        'contacts.how_we_met'
      )
      .orderBy(['contacts.first_name', 'contacts.last_name']) as Promise<ContactRow[]>,
    db('companies')
      .where('tenant_id', ctx.tenantId)
      .select('id', 'uuid', 'name', 'type', 'is_followed', 'logo_path') as Promise<GroupRow[]>
  ]);
  const { selfId, closeness, memberships, pets } = await loadCloseness(ctx, contacts, groups);
  const people = new Map(contacts.map((c) => [c.id, c]));
  const groupById = new Map(groups.map((g) => [g.id, g]));
  return {
    contacts,
    groups,
    selfId,
    closeness,
    memberships,
    people,
    groupById,
    pets,
    /** The context line for one person, with names on it. */
    contextOf: (id: number) => describe(closeness.context(id), people, groupById)
  };
}

/** GET /api/contacts/directory */
export async function directory(anyCtx: Ctx): Promise<ContactDirectory> {
  const ctx = requireMember(anyCtx);
  const [circle, mentions, seen] = await Promise.all([loadCircle(ctx), mentionsOf(ctx), addedAndViewed(ctx)]);
  const { contacts, groups, selfId, closeness, memberships, people, groupById } = circle;
  const home = await livesWithMe(ctx, selfId);

  // Labels on the people the caller can see.
  const labelRows = (await db('contact_labels')
    .join('labels', 'contact_labels.label_id', 'labels.id')
    .where('labels.tenant_id', ctx.tenantId)
    .whereIn(
      'contact_labels.contact_id',
      contacts.map((c) => c.id)
    )
    .select(
      'contact_labels.contact_id',
      'labels.id',
      'labels.name',
      'labels.color',
      'labels.category'
    )) as (DirectoryLabel & { contact_id: number })[];
  const labelsOf = new Map<number, number[]>();
  const labelById = new Map<number, DirectoryLabel>();
  for (const row of labelRows) {
    const mine = labelsOf.get(row.contact_id) ?? [];
    if (!mine.includes(row.id)) labelsOf.set(row.contact_id, [...mine, row.id]);
    labelById.set(row.id, { id: row.id, name: row.name, color: row.color, category: row.category });
  }

  const groupsOf = new Map<number, string[]>();
  const used = new Set<number>();
  for (const m of memberships) {
    const g = groupById.get(m.groupId);
    if (!g || !people.has(m.contactId)) continue;
    const mine = groupsOf.get(m.contactId) ?? [];
    // A person can be in the same group twice (two membership rows); list it once.
    if (!mine.includes(g.uuid)) groupsOf.set(m.contactId, [...mine, g.uuid]);
    used.add(g.id);
  }

  return {
    self_uuid: (selfId !== null && people.get(selfId)?.uuid) || null,
    people: contacts
      .filter((c) => c.id !== selfId)
      .map((c) => ({
        uuid: c.uuid,
        first_name: c.first_name,
        last_name: c.last_name,
        nickname: c.nickname,
        avatar: c.avatar,
        birth_day: c.birth_day,
        birth_month: c.birth_month,
        birth_year: c.birth_year,
        deceased_date: c.deceased_date === null ? null : toIso(c.deceased_date),
        is_favorite: Boolean(c.is_favorite),
        family: closeness.family.has(c.id),
        followed: closeness.followed.has(c.id),
        context: circle.contextOf(c.id),
        groups: groupsOf.get(c.id) ?? [],
        labels: labelsOf.get(c.id) ?? [],
        last_mentioned_at: mentions.get(c.id)?.last ?? null,
        tagged_by_me: mentions.get(c.id)?.mine ?? 0,
        tagged_by_me_at: mentions.get(c.id)?.mineAt ?? null,
        inner: home.has(c.id) || closeness.family.get(c.id) === 1,
        has_how_we_met: Boolean(c.how_we_met?.trim()),
        ...(circle.pets.has(c.id) ? { pet: true } : {}),
        added_at: seen.get(c.id)?.added ?? null,
        viewed_at: seen.get(c.id)?.viewed ?? null
      })),
    groups: groups
      .filter((g) => used.has(g.id))
      .map(
        (g): DirectoryGroup => ({
          uuid: g.uuid,
          name: g.name,
          type: g.type,
          is_followed: Boolean(g.is_followed),
          logo: g.logo_path
        })
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'nb')),
    labels: [...labelById.values()].sort((a, b) => a.name.localeCompare(b.name, 'nb'))
  };
}
