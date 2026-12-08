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
// files that are not copies; the others go to the bin, as a deleted post does.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type { PostDuplicateGroup, PostDuplicates, PostsMerged } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { ConflictError } from '../../platform/errors.ts';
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
};

type MediaRow = { id: number; post_id: number; file_type: string; file_size: number | string };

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
      'posts.created_by'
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
    .select('id', 'post_id', 'file_type', 'file_size')) as MediaRow[];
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
    db('post_contacts').whereIn('post_id', ids).orderBy(['post_id', 'contact_id']).select('post_id', 'contact_id') as Promise<
      { post_id: number; contact_id: number }[]
    >,
    db('post_comments').whereIn('post_id', ids).groupBy('post_id').select('post_id').count('id as n') as Promise<
      { post_id: number; n: number | string }[]
    >,
    db('post_reactions').whereIn('post_id', ids).groupBy('post_id').select('post_id').count('id as n') as Promise<
      { post_id: number; n: number | string }[]
    >
  ]);
  const commentsOf = new Map(comments.map((c) => [c.post_id, Number(c.n)]));
  const reactionsOf = new Map(reactions.map((r) => [r.post_id, Number(r.n)]));
  const person = (id: number | null) => {
    const c = id === null ? undefined : circle.people.get(id);
    return c ? { uuid: c.uuid, first_name: c.first_name, last_name: c.last_name, avatar: c.avatar } : null;
  };

  return {
    groups: groups.map((posts): PostDuplicateGroup => {
      const [keep] = posts as [GroupRow, ...GroupRow[]];
      const people: number[] = [];
      for (const p of posts) {
        for (const id of [p.contact_id, ...tags.filter((t) => t.post_id === p.id).map((t) => t.contact_id)]) {
          if (id !== null && !people.includes(id)) people.push(id);
        }
      }
      return {
        post_date: toIso(keep.post_date),
        body: keep.body,
        people: people.map(person).filter((p) => p !== null),
        posts: posts.map((p) => ({
          uuid: p.uuid,
          about: person(p.contact_id),
          media: media.filter((m) => m.post_id === p.id).length,
          comments: commentsOf.get(p.id) ?? 0,
          reactions: reactionsOf.get(p.id) ?? 0,
          created_at: toIso(p.created_at)
        })),
        same_media: splitMedia(
          keep.id,
          media,
          posts.map((p) => p.id)
        ).same.length
      };
    })
  };
}

type Tally = Omit<PostsMerged, 'groups' | 'removed'>;

type Who = { user_id: number | null; contact_id: number | null; portal_guest_id: number | null };
type Comment = Who & { id: number; post_id: number; body: string };
type Reaction = Who & { id: number; post_id: number; emoji: string };

/** Who wrote a comment or gave a reaction, as one value. */
const byWhom = (r: Who) =>
  r.user_id !== null ? `u${r.user_id}` : `c${r.contact_id ?? ''}g${r.portal_guest_id ?? ''}`;

/** One group: the others' people, comments, reactions and new files onto `keep`; the others to the bin. */
async function mergeGroup(tx: Tx, keep: GroupRow, others: readonly GroupRow[], tally: Tally) {
  // Never one post out of posts with different audiences (findGroups keeps them apart)
  if (others.some((o) => audienceKey(o) !== audienceKey(keep))) {
    throw new ConflictError('Posts with different audiences cannot be merged');
  }
  const otherIds = others.map((o) => o.id);
  const allIds = [keep.id, ...otherIds];

  // People: whom the others are about, and their tags, become tags on the kept post
  const tagRows = (await tx('post_contacts').whereIn('post_id', allIds).select('post_id', 'contact_id')) as {
    post_id: number;
    contact_id: number;
  }[];
  const has = new Set<number>([
    ...(keep.contact_id === null ? [] : [keep.contact_id]),
    ...tagRows.filter((t) => t.post_id === keep.id).map((t) => t.contact_id)
  ]);
  const add: number[] = [];
  for (const o of others) {
    for (const id of [o.contact_id, ...tagRows.filter((t) => t.post_id === o.id).map((t) => t.contact_id)]) {
      if (id !== null && !has.has(id)) {
        has.add(id);
        add.push(id);
      }
    }
  }
  if (add.length) await tx('post_contacts').insert(add.map((contact_id) => ({ post_id: keep.id, contact_id })));
  tally.people += add.length;

  // Tagged groups: the others' too
  const groupRows = (await tx('post_groups').whereIn('post_id', allIds).select('post_id', 'company_id', 'tenant_id')) as {
    post_id: number;
    company_id: number;
    tenant_id: number;
  }[];
  const keptGroups = new Set(groupRows.filter((g) => g.post_id === keep.id).map((g) => g.company_id));
  const addGroups = groupRows.filter((g) => {
    if (keptGroups.has(g.company_id)) return false;
    keptGroups.add(g.company_id);
    return true;
  });
  if (addGroups.length) {
    await tx('post_groups').insert(
      addGroups.map((g) => ({ post_id: keep.id, company_id: g.company_id, tenant_id: g.tenant_id }))
    );
  }

  // Comments: moved, unless the kept post has the same text from the same person
  const comments = (await tx('post_comments')
    .whereIn('post_id', allIds)
    .orderBy('id')
    .select('id', 'post_id', 'body', 'user_id', 'contact_id', 'portal_guest_id')) as Comment[];
  const saidOnKept = new Set(comments.filter((c) => c.post_id === keep.id).map((c) => `${byWhom(c)}\n${c.body.trim()}`));
  for (const c of comments.filter((x) => x.post_id !== keep.id)) {
    const key = `${byWhom(c)}\n${c.body.trim()}`;
    if (saidOnKept.has(key)) {
      tally.comments_same++;
      continue;
    }
    saidOnKept.add(key);
    await tx('post_comments').where({ id: c.id }).update({ post_id: keep.id });
    tally.comments_moved++;
  }

  // Reactions: moved, unless the same person already reacted the same way on the kept post
  const reactions = (await tx('post_reactions')
    .whereIn('post_id', allIds)
    .orderBy('id')
    .select('id', 'post_id', 'emoji', 'user_id', 'contact_id', 'portal_guest_id')) as Reaction[];
  const onKept = new Set(reactions.filter((r) => r.post_id === keep.id).map((r) => `${byWhom(r)}\n${r.emoji}`));
  for (const r of reactions.filter((x) => x.post_id !== keep.id)) {
    const key = `${byWhom(r)}\n${r.emoji}`;
    if (onKept.has(key)) {
      tally.reactions_same++;
      continue;
    }
    onKept.add(key);
    await tx('post_reactions').where({ id: r.id }).update({ post_id: keep.id });
    tally.reactions_moved++;
  }

  // Files: those that are not copies move, after the kept post's own; the copies stay with their post in the bin
  const media = await mediaOf(tx, allIds);
  const { moved, same } = splitMedia(keep.id, media, allIds);
  const [{ maxSort }] = (await tx('post_media').where({ post_id: keep.id }).max('sort_order as maxSort')) as [
    { maxSort: number | null }
  ];
  for (const [i, m] of moved.entries()) {
    await tx('post_media')
      .where({ id: m.id })
      .update({ post_id: keep.id, sort_order: (maxSort ?? 0) + i + 1 });
  }
  tally.media_moved += moved.length;
  tally.media_same += same.length;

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
  const sensitive = await tx('posts').whereIn('id', otherIds).where('is_sensitive', true).first('id');
  if (sensitive) await tx('posts').where({ id: keep.id }).update({ is_sensitive: true });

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
