// The same moment stored more than once. The MomentGarden import wrote one post per child
// (and now and then two for the same child): the same text at the same second, each with
// its own copy of the photo. The rule: same household, same post_date to the second, same
// trimmed text, and the text is not empty. And the same audience: the same visibility and
// circle, and for private posts the same writer, so neither showing them as one card nor
// merging them lets anyone see what they could not before.
//
// Reading (queries.ts) shows each group as one card: the oldest post, with everyone the
// copies are about and the photos that are not copies. Opprydding («Like innlegg») merges
// them for real: the oldest stays and gets the others' people, comments, reactions and the
// files that are not copies; the others go to the bin, as a deleted post does. Before that,
// one group can be seen in full, the copies side by side, with what the merge will do
// (planMerge, which the merge itself follows).
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type {
  CleanupPerson,
  PostDuplicateDetail,
  PostDuplicateGroup,
  PostDuplicates,
  PostsMerged,
  PostVisibility
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { ConflictError, NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember, type MemberCtx } from '../contacts/access.ts';
import { loadCircle, toIso } from '../contacts/queries.ts';
import { findVisiblePost, visiblePosts } from './access.ts';

type Tx = Knex.Transaction;

/** The text as the rule compares it: trimmed, byte for byte (the column ignores case and accents). */
const text = (table: string) => `CAST(TRIM(${table}.body) AS BINARY)`;

/**
 * SQL: `other` is a twin of `table`: another post with the same household, second, text and
 * audience (visibility, circle, and the writer when private).
 */
export function twinOf(other: string, table: string) {
  return (q: Knex.QueryBuilder) => {
    q.whereRaw(`${other}.tenant_id = ${table}.tenant_id`)
      .whereRaw(`${other}.post_date = ${table}.post_date`)
      .whereRaw(`${other}.id <> ${table}.id`)
      .whereRaw(`TRIM(${table}.body) <> ''`)
      .whereRaw(`${text(other)} = ${text(table)}`)
      .whereRaw(`${other}.visibility = ${table}.visibility`)
      .whereRaw(`(${table}.visibility <> 'circle' OR ${other}.circle_id <=> ${table}.circle_id)`)
      .whereRaw(`(${table}.visibility <> 'private' OR ${other}.created_by <=> ${table}.created_by)`);
  };
}

/** The audience a post has, as twinOf compares it: posts with different ones are never one. */
const audienceKey = (p: Pick<GroupRow, 'visibility' | 'circle_id' | 'created_by'>) =>
  [
    p.visibility,
    p.visibility === 'circle' ? p.circle_id : '',
    p.visibility === 'private' ? p.created_by : ''
  ].join(':');

/**
 * Leaves out the hidden copies: posts with an older twin the caller also sees. The oldest
 * of a group is the one shown, so lists page by whole moments.
 */
export function notHiddenTwin(ctx: MemberCtx, table = 'posts') {
  return (q: Knex.QueryBuilder) => {
    q.whereNotExists(
      db('posts as twin')
        .modify(visiblePosts(ctx, 'twin'))
        .modify(twinOf('twin', table))
        .whereRaw(`twin.id < ${table}.id`)
        .select(db.raw('1'))
    );
  };
}

export type Twin = { of: number; id: number; uuid: string; contact_id: number | null };

/** The twins the caller sees of each post: post id → its twins, oldest first. */
export async function twinsOf(ctx: MemberCtx, postIds: readonly number[]): Promise<Map<number, Twin[]>> {
  const map = new Map<number, Twin[]>();
  if (!postIds.length) return map;
  const rows = (await db('posts as twin')
    .join('posts', (j) => {
      j.on('posts.tenant_id', '=', 'twin.tenant_id').andOn('posts.post_date', '=', 'twin.post_date');
    })
    .whereIn('posts.id', [...new Set(postIds)])
    .modify(visiblePosts(ctx, 'twin'))
    .modify(twinOf('twin', 'posts'))
    .orderBy('twin.id')
    .select('posts.id as of', 'twin.id', 'twin.uuid', 'twin.contact_id')) as Twin[];
  for (const r of rows) map.set(r.of, [...(map.get(r.of) ?? []), r]);
  return map;
}

/** Two files look like the same photo: the same type and size (the size of a copy is the same to the byte). */
export const sameFile = (
  a: { file_type: string; file_size: number | string },
  b: { file_type: string; file_size: number | string }
) => a.file_type === b.file_type && Number(a.file_size) === Number(b.file_size);

// ── Opprydding: «Like innlegg» ─────────────────────────────────────────────

type GroupRow = {
  id: number;
  uuid: string;
  body: string;
  text: string;
  post_date: Date | string;
  contact_id: number | null;
  created_at: Date | string;
  visibility: string;
  circle_id: number | null;
  created_by: number | null;
  is_sensitive: number | boolean;
};

type MediaRow = {
  id: number;
  post_id: number;
  file_path: string;
  medium_path: string | null;
  thumbnail_path: string | null;
  file_type: string;
  original_name: string | null;
  file_size: number | string;
};

type TagRow = { post_id: number; contact_id: number };

type Circle = Awaited<ReturnType<typeof loadCircle>>;

/** A person the caller may see, as the lists show them; null for anyone else. */
function personIn(circle: Circle, id: number | null): CleanupPerson | null {
  const c = id === null ? undefined : circle.people.get(id);
  return c ? { uuid: c.uuid, first_name: c.first_name, last_name: c.last_name, avatar: c.avatar } : null;
}

const known = <T>(x: T | null): x is T => x !== null;

/** Everyone the posts are about or tag, in the posts' order: the kept post's people after a merge. */
function everyoneOn(posts: readonly GroupRow[], tags: readonly TagRow[]): number[] {
  const people: number[] = [];
  for (const p of posts) {
    for (const id of [p.contact_id, ...tags.filter((t) => t.post_id === p.id).map((t) => t.contact_id)]) {
      if (id !== null && !people.includes(id)) people.push(id);
    }
  }
  return people;
}

/** Tags on the posts, in a fixed order. */
async function tagsOf(q: Knex | Tx, postIds: readonly number[]): Promise<TagRow[]> {
  if (!postIds.length) return [];
  return (await q('post_contacts')
    .whereIn('post_id', postIds)
    .orderBy(['post_id', 'contact_id'])
    .select('post_id', 'contact_id')) as TagRow[];
}

/** The groups among the posts the caller sees, newest first; in each the oldest post first. */
async function findGroups(ctx: MemberCtx, q: Knex | Tx = db, onlyIds?: readonly number[]) {
  const rows = (await q('posts')
    .modify(visiblePosts(ctx))
    .whereExists(
      db('posts as twin')
        .modify(visiblePosts(ctx, 'twin'))
        .modify(twinOf('twin', 'posts'))
        .select(db.raw('1'))
    )
    .modify((w) => {
      if (onlyIds) w.whereIn('posts.id', onlyIds);
    })
    .orderBy([
      { column: 'posts.post_date', order: 'desc' },
      { column: 'posts.id', order: 'asc' }
    ])
    .select(
      'posts.id',
      'posts.uuid',
      'posts.body',
      db.raw('TRIM(posts.body) as text'),
      'posts.post_date',
      'posts.contact_id',
      'posts.created_at',
      'posts.visibility',
      'posts.circle_id',
      'posts.created_by',
      'posts.is_sensitive'
    )) as GroupRow[];
  const groups = new Map<string, GroupRow[]>();
  for (const r of rows) {
    const key = `${toIso(r.post_date)}\n${audienceKey(r)}\n${r.text}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

/** Media of the posts, in the order a post shows them. */
async function mediaOf(q: Knex | Tx, postIds: readonly number[]): Promise<MediaRow[]> {
  if (!postIds.length) return [];
  return (await q('post_media')
    .whereIn('post_id', postIds)
    .orderBy(['sort_order', 'id'])
    .select(
      'id',
      'post_id',
      'file_path',
      'medium_path',
      'thumbnail_path',
      'file_type',
      'original_name',
      'file_size'
    )) as MediaRow[];
}

/** A file as the contracts have it. */
const fileOf = (m: MediaRow) => ({
  id: m.id,
  file_path: m.file_path,
  medium_path: m.medium_path,
  thumbnail_path: m.thumbnail_path,
  file_type: m.file_type,
  original_name: m.original_name
});

/** The first photo of the posts, in their order (else a video's still), for a small picture. */
function coverOf(posts: readonly GroupRow[], media: readonly MediaRow[]) {
  const files = posts.flatMap((p) => media.filter((m) => m.post_id === p.id));
  const cover =
    files.find((m) => m.file_type.startsWith('image/')) ??
    files.find((m) => m.file_type.startsWith('video/') && (m.medium_path ?? m.thumbnail_path));
  return cover ? fileOf(cover) : null;
}

/** Which of the others' files are new to the kept post, and which are copies of one it has (or gets). */
function splitMedia(keepId: number, media: readonly MediaRow[], order: readonly number[]) {
  const kept = media.filter((m) => m.post_id === keepId);
  const moved: MediaRow[] = [];
  const same: MediaRow[] = [];
  for (const id of order) {
    if (id === keepId) continue;
    for (const m of media.filter((x) => x.post_id === id)) {
      if ([...kept, ...moved].some((k) => sameFile(k, m))) same.push(m);
      else moved.push(m);
    }
  }
  return { moved, same };
}

/** GET /api/posts/duplicates (Opprydding): the same moment stored more than once. */
export async function listPostDuplicates(anyCtx: Ctx): Promise<PostDuplicates> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const groups = await findGroups(ctx);
  const ids = groups.flat().map((r) => r.id);
  if (!ids.length) return { groups: [] };

  const [circle, media, tags, comments, reactions] = await Promise.all([
    loadCircle(ctx),
    mediaOf(db, ids),
    tagsOf(db, ids),
    countsOf('post_comments', ids),
    countsOf('post_reactions', ids)
  ]);
  const person = (id: number | null) => personIn(circle, id);

  return {
    groups: groups.map((posts): PostDuplicateGroup => {
      const [keep] = posts as [GroupRow, ...GroupRow[]];
      return {
        post_date: toIso(keep.post_date),
        body: keep.body,
        people: everyoneOn(posts, tags).map(person).filter(known),
        posts: posts.map((p) => ({
          uuid: p.uuid,
          about: person(p.contact_id),
          media: media.filter((m) => m.post_id === p.id).length,
          comments: comments.get(p.id) ?? 0,
          reactions: reactions.get(p.id) ?? 0,
          created_at: toIso(p.created_at)
        })),
        same_media: splitMedia(
          keep.id,
          media,
          posts.map((p) => p.id)
        ).same.length,
        cover: coverOf(posts, media)
      };
    })
  };
}

/** post id → how many comments or reactions it has. */
async function countsOf(table: 'post_comments' | 'post_reactions', postIds: readonly number[]) {
  const rows = (await db(table).whereIn('post_id', postIds).groupBy('post_id').select('post_id').count('id as n')) as {
    post_id: number;
    n: number | string;
  }[];
  return new Map(rows.map((r) => [r.post_id, Number(r.n)]));
}

/**
 * GET /api/posts/duplicates/:uuid (Opprydding): the group the post is in, each copy in full
 * (text, people, writer, who sees it, files, comments), and what merging will do, worked
 * out by the plan the merge follows. Nothing changes.
 */
export async function postDuplicateGroup(anyCtx: Ctx, uuid: string): Promise<PostDuplicateDetail> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const named = await findVisiblePost(ctx, uuid);
  const twins = await twinsOf(ctx, [named.id]);
  const [posts] = await findGroups(ctx, db, [named.id, ...(twins.get(named.id) ?? []).map((t) => t.id)]);
  // No copies (any more): merged here or on another device
  if (!posts) throw new NotFoundError('Post not found');
  const [keep, ...others] = posts as [GroupRow, ...GroupRow[]];
  const ids = posts.map((p) => p.id);

  const [circle, plan, media, tags, comments, reactions, writers, audience] = await Promise.all([
    loadCircle(ctx),
    planMerge(db, keep, others),
    mediaOf(db, ids),
    tagsOf(db, ids),
    commentsWithNames(ids),
    countsOf('post_reactions', ids),
    writersOf(ids),
    // The copies have the same audience (twinOf), so one circle
    keep.visibility === 'circle' && keep.circle_id !== null
      ? (db('visibility_circles').where({ id: keep.circle_id }).first('uuid', 'name') as Promise<
          { uuid: string; name: string } | undefined
        >)
      : undefined
  ]);
  const person = (id: number | null) => personIn(circle, id);
  const movedFiles = new Set(plan.media.moved.map((m) => m.id));
  const movedComments = new Set(plan.comments.moved.map((c) => c.id));

  return {
    post_date: toIso(keep.post_date),
    people: everyoneOn(posts, tags).map(person).filter(known),
    posts: posts.map((p) => ({
      uuid: p.uuid,
      body: p.body,
      about: person(p.contact_id),
      people: tags
        .filter((t) => t.post_id === p.id && t.contact_id !== p.contact_id)
        .map((t) => person(t.contact_id))
        .filter(known),
      author: writers.get(p.id) ?? null,
      visibility: p.visibility as PostVisibility,
      circle: p.visibility === 'circle' ? (audience ?? null) : null,
      is_sensitive: Boolean(p.is_sensitive),
      media: media
        .filter((m) => m.post_id === p.id)
        .map((m) => ({
          ...fileOf(m),
          same: media.some((o) => o.post_id !== p.id && sameFile(o, m)),
          moves: movedFiles.has(m.id)
        })),
      comments: comments
        .filter((c) => c.post_id === p.id)
        .map((c) => ({
          id: c.id,
          body: c.body,
          created_at: toIso(c.created_at),
          name: c.name ?? '?',
          moves: movedComments.has(c.id)
        })),
      reactions: reactions.get(p.id) ?? 0,
      created_at: toIso(p.created_at)
    })),
    merge: {
      groups: 1,
      removed: others.length,
      ...tallyOf(plan),
      added: plan.people.map(person).filter(known),
      sensitive: plan.sensitive
    }
  };
}

/**
 * Comments on the posts, oldest first, with the name the post shows: the contact an import
 * named, the writer's or guest's linked contact, the member, or the guest (listComments).
 */
async function commentsWithNames(postIds: readonly number[]) {
  return (await db('post_comments')
    .leftJoin('users', 'post_comments.user_id', 'users.id')
    .leftJoin('contacts as cc', 'post_comments.contact_id', 'cc.id')
    .leftJoin('portal_guests', 'post_comments.portal_guest_id', 'portal_guests.id')
    .leftJoin('contacts as gc', 'portal_guests.linked_contact_id', 'gc.id')
    .leftJoin('contacts as uc', 'users.linked_contact_id', 'uc.id')
    .whereIn('post_comments.post_id', postIds)
    .orderBy([
      { column: 'post_comments.created_at', order: 'asc' },
      { column: 'post_comments.id', order: 'asc' }
    ])
    .select(
      'post_comments.id',
      'post_comments.post_id',
      'post_comments.body',
      'post_comments.created_at',
      db.raw(
        `COALESCE(NULLIF(cc.first_name, ''), NULLIF(gc.first_name, ''), NULLIF(uc.first_name, ''),
          NULLIF(users.first_name, ''), NULLIF(portal_guests.display_name, '')) as name`
      )
    )) as { id: number; post_id: number; body: string; created_at: Date | string; name: string | null }[];
}

/** post id → who wrote it, as the timeline names them: the contact, the guest, else the member. */
async function writersOf(postIds: readonly number[]): Promise<Map<number, string>> {
  const rows = (await db('posts')
    .leftJoin('contacts as ac', 'posts.author_contact_id', 'ac.id')
    .leftJoin('portal_guests', 'posts.portal_guest_id', 'portal_guests.id')
    .leftJoin('users', 'posts.created_by', 'users.id')
    .whereIn('posts.id', postIds)
    .select(
      'posts.id',
      'ac.first_name as a_first',
      'ac.last_name as a_last',
      'portal_guests.display_name as guest',
      'users.first_name as u_first',
      'users.last_name as u_last'
    )) as {
    id: number;
    a_first: string | null;
    a_last: string | null;
    guest: string | null;
    u_first: string | null;
    u_last: string | null;
  }[];
  const name = (first: string | null, last: string | null) => [first, last].filter(Boolean).join(' ');
  const map = new Map<number, string>();
  for (const r of rows) {
    const writer = r.a_first !== null ? name(r.a_first, r.a_last) : (r.guest ?? name(r.u_first, r.u_last));
    if (writer) map.set(r.id, writer);
  }
  return map;
}

type Tally = Omit<PostsMerged, 'groups' | 'removed'>;

type Who = { user_id: number | null; contact_id: number | null; portal_guest_id: number | null };
type Comment = Who & { id: number; post_id: number; body: string };
type Reaction = Who & { id: number; post_id: number; emoji: string };

/** Who wrote a comment or gave a reaction, as one value. */
const byWhom = (r: Who) =>
  r.user_id !== null ? `u${r.user_id}` : `c${r.contact_id ?? ''}g${r.portal_guest_id ?? ''}`;

/**
 * The others' rows that move to the kept post, and those that are the same as one it has
 * (or gets), by `key`. In the order given.
 */
function splitBy<T extends { post_id: number }>(keepId: number, rows: readonly T[], key: (r: T) => string) {
  const there = new Set(rows.filter((r) => r.post_id === keepId).map(key));
  const moved: T[] = [];
  const same: T[] = [];
  for (const r of rows.filter((x) => x.post_id !== keepId)) {
    const k = key(r);
    if (there.has(k)) same.push(r);
    else {
      there.add(k);
      moved.push(r);
    }
  }
  return { moved, same };
}

/** What merging a group does, worked out before anything changes. */
type Plan = {
  /** Whom the others are about or tag and the kept post is not: tags on it. */
  people: number[];
  /** The others' tagged groups the kept post does not have. */
  groups: { company_id: number; tenant_id: number }[];
  comments: { moved: Comment[]; same: Comment[] };
  reactions: { moved: Reaction[]; same: Reaction[] };
  media: { moved: MediaRow[]; same: MediaRow[] };
  /** A copy is sensitive and the kept post is not. */
  sensitive: boolean;
};

/**
 * The plan for one group: the others' people, tagged groups, comments (unless the kept post
 * has the same text from the same person), reactions (unless the same person reacted the
 * same way there) and files that are not copies move to `keep`. «Like innlegg» shows it;
 * the merge follows it.
 */
async function planMerge(q: Knex | Tx, keep: GroupRow, others: readonly GroupRow[]): Promise<Plan> {
  const allIds = [keep.id, ...others.map((o) => o.id)];
  // One after the other: in a transaction they share one connection
  const tags = await tagsOf(q, allIds);
  const groupRows = (await q('post_groups')
    .whereIn('post_id', allIds)
    .orderBy('id')
    .select('post_id', 'company_id', 'tenant_id')) as { post_id: number; company_id: number; tenant_id: number }[];
  const comments = (await q('post_comments')
    .whereIn('post_id', allIds)
    .orderBy('id')
    .select('id', 'post_id', 'body', 'user_id', 'contact_id', 'portal_guest_id')) as Comment[];
  const reactions = (await q('post_reactions')
    .whereIn('post_id', allIds)
    .orderBy('id')
    .select('id', 'post_id', 'emoji', 'user_id', 'contact_id', 'portal_guest_id')) as Reaction[];
  const media = await mediaOf(q, allIds);

  const kept = new Set(everyoneOn([keep], tags));
  const people = everyoneOn(others, tags).filter((id) => !kept.has(id));
  const groups = splitBy(keep.id, groupRows, (g) => String(g.company_id)).moved.map((g) => ({
    company_id: g.company_id,
    tenant_id: g.tenant_id
  }));
  return {
    people,
    groups,
    comments: splitBy(keep.id, comments, (c) => `${byWhom(c)}\n${c.body.trim()}`),
    reactions: splitBy(keep.id, reactions, (r) => `${byWhom(r)}\n${r.emoji}`),
    media: splitMedia(keep.id, media, allIds),
    sensitive: !keep.is_sensitive && others.some((o) => Boolean(o.is_sensitive))
  };
}

/** The plan's counts, as the merge reports them. */
function tallyOf(plan: Plan): Tally {
  return {
    people: plan.people.length,
    media_moved: plan.media.moved.length,
    media_same: plan.media.same.length,
    comments_moved: plan.comments.moved.length,
    comments_same: plan.comments.same.length,
    reactions_moved: plan.reactions.moved.length,
    reactions_same: plan.reactions.same.length
  };
}

/** One group: the others' people, comments, reactions and new files onto `keep`; the others to the bin. */
async function mergeGroup(tx: Tx, keep: GroupRow, others: readonly GroupRow[], tally: Tally) {
  // Never one post out of posts with different audiences (findGroups keeps them apart)
  if (others.some((o) => audienceKey(o) !== audienceKey(keep))) {
    throw new ConflictError('Posts with different audiences cannot be merged');
  }
  const otherIds = others.map((o) => o.id);
  const plan = await planMerge(tx, keep, others);
  for (const [key, n] of Object.entries(tallyOf(plan)) as [keyof Tally, number][]) tally[key] += n;

  if (plan.people.length) {
    await tx('post_contacts').insert(plan.people.map((contact_id) => ({ post_id: keep.id, contact_id })));
  }
  if (plan.groups.length) {
    await tx('post_groups').insert(plan.groups.map((g) => ({ post_id: keep.id, ...g })));
  }
  if (plan.comments.moved.length) {
    const ids = plan.comments.moved.map((c) => c.id);
    await tx('post_comments').whereIn('id', ids).update({ post_id: keep.id });
  }
  if (plan.reactions.moved.length) {
    const ids = plan.reactions.moved.map((r) => r.id);
    await tx('post_reactions').whereIn('id', ids).update({ post_id: keep.id });
  }

  // Files that are not copies go after the kept post's own; the copies stay with their post in the bin
  const [{ maxSort }] = (await tx('post_media').where({ post_id: keep.id }).max('sort_order as maxSort')) as [
    { maxSort: number | null }
  ];
  for (const [i, m] of plan.media.moved.entries()) {
    await tx('post_media')
      .where({ id: m.id })
      .update({ post_id: keep.id, sort_order: (maxSort ?? 0) + i + 1 });
  }

  // A link preview, when the kept post has none
  const hasLink = await tx('post_link_previews').where({ post_id: keep.id }).first('id');
  if (!hasLink) {
    const link = (await tx('post_link_previews').whereIn('post_id', otherIds).orderBy('id').first('id')) as
      | { id: number }
      | undefined;
    if (link) await tx('post_link_previews').where({ id: link.id }).update({ post_id: keep.id });
  }

  // «Ikke vis igjen» on a copy holds for the moment
  const hidden = (await tx('memory_hidden').whereIn('post_id', otherIds).select('tenant_id', 'user_id')) as {
    tenant_id: number;
    user_id: number;
  }[];
  if (hidden.length) {
    await tx('memory_hidden')
      .insert(hidden.map((h) => ({ tenant_id: h.tenant_id, user_id: h.user_id, post_id: keep.id })))
      .onConflict(['user_id', 'post_id'])
      .ignore();
  }

  // Sensitive when any copy was
  if (plan.sensitive) await tx('posts').where({ id: keep.id }).update({ is_sensitive: true });

  await tx('posts').whereIn('id', otherIds).update({ deleted_at: tx.fn.now() });
}

/**
 * POST /api/posts/duplicates/merge (Opprydding): for each post named, its group becomes one
 * post. The oldest is kept, whichever copy is named; the others go to the bin.
 */
export async function mergePostDuplicates(anyCtx: Ctx, uuids: readonly string[]): Promise<PostsMerged> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const named = await Promise.all([...new Set(uuids)].map((uuid) => findVisiblePost(ctx, uuid)));

  return withTx(ctx, async (tx, emit) => {
    const twins = await twinsOf(ctx, named.map((p) => p.id));
    const ids = [...new Set(named.flatMap((p) => [p.id, ...(twins.get(p.id) ?? []).map((t) => t.id)]))];
    // Already merged (here or on another device) gives no groups, and nothing to do
    const groups = await findGroups(ctx, tx, ids);
    const tally: Tally = {
      people: 0,
      media_moved: 0,
      media_same: 0,
      comments_moved: 0,
      comments_same: 0,
      reactions_moved: 0,
      reactions_same: 0
    };
    let removed = 0;
    for (const group of groups) {
      const [keep, ...others] = group as [GroupRow, ...GroupRow[]];
      await mergeGroup(tx, keep, others, tally);
      removed += others.length;
      emit('post.merged', { kept: keep.uuid, removed: others.map((o) => o.uuid) });
    }
    return { groups: groups.length, removed, ...tally };
  });
}
