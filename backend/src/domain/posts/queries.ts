// Reading posts for v2: the timeline (home, a person's and a group's Tidslinje
// tab), memories, and who was in a tagged group on the post's day. Writing goes through service.ts. Who may see a post is decided in
// access.ts; who is close is decided in contacts/closeness.ts.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type {
  HiddenPosts,
  MemoryDay,
  MemoryDayQuery,
  PhotoMap,
  PostComment,
  PostComments,
  PostGroup,
  PostGroupMembers,
  PostPerson,
  PostView,
  TimelinePage,
  TimelinePost,
  TimelineQuery,
  TrashedPost
} from '../../contracts.ts';
import { safeLinkPreview } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, NotFoundError } from '../../platform/errors.ts';
import { descendantIds, loadGroupTree } from '../../utils/group-tree.js';
import { roleIn } from '../auth/household.ts';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember, type MemberCtx } from '../contacts/access.ts';
import { loadCircle, toIso } from '../contacts/queries.ts';
import { findVisiblePost, mayChangeAudience, mayEditPost, postRights, postsInBin, visiblePosts } from './access.ts';
import { notHiddenTwin, sameFile, twinOf, twinsOf, type Twin } from './duplicates.ts';
import {
  addDays,
  anniversaries,
  formatDay,
  parseDay,
  pickHighlight,
  yearsAgo,
  type Anniversary,
  type Candidate
} from './memories.ts';

type Circle = Awaited<ReturnType<typeof loadCircle>>;

type Row = {
  id: number;
  uuid: string;
  body: string | null;
  post_date: Date | string;
  place: string | null;
  visibility: TimelinePost['visibility'];
  circle_id: number | null;
  is_sensitive: number | boolean;
  contact_id: number | null;
  company_id: number | null;
  author_contact_id: number | null;
  portal_guest_id: number | null;
  created_by: number | null;
};

const COLUMNS = [
  'posts.id',
  'posts.uuid',
  'posts.body',
  'posts.post_date',
  'posts.place',
  'posts.visibility',
  'posts.circle_id',
  'posts.is_sensitive',
  'posts.contact_id',
  'posts.company_id',
  'posts.author_contact_id',
  'posts.portal_guest_id',
  'posts.created_by'
];

/** How many hidden people «2 innlegg om andre» names. */
const HIDDEN_NAMES = 3;

/** post id → tagged contact ids (in a fixed order: the table keeps no other). */
async function tagsOf(postIds: readonly number[]): Promise<Map<number, number[]>> {
  const map = new Map<number, number[]>();
  if (!postIds.length) return map;
  const rows = (await db('post_contacts')
    .whereIn('post_id', postIds)
    .orderBy(['post_id', 'contact_id'])
    .select('post_id', 'contact_id')) as { post_id: number; contact_id: number }[];
  for (const r of rows) map.set(r.post_id, [...(map.get(r.post_id) ?? []), r.contact_id]);
  return map;
}

/** post id → tagged groups, as the caller's circle knows them (by name). */
async function groupTagsOf(circle: Circle, postIds: readonly number[]): Promise<Map<number, PostGroup[]>> {
  const map = new Map<number, PostGroup[]>();
  if (!postIds.length) return map;
  const rows = (await db('post_groups')
    .whereIn('post_id', postIds)
    .orderBy('id')
    .select('post_id', 'company_id')) as { post_id: number; company_id: number }[];
  for (const r of rows) {
    const g = circle.groupById.get(r.company_id);
    if (!g) continue;
    const group = { uuid: g.uuid, name: g.name, type: g.type, logo: g.logo_path };
    map.set(r.post_id, [...(map.get(r.post_id) ?? []), group]);
  }
  return map;
}

/**
 * Tagged people per post, with everyone its copies are about or tag: a moment the
 * MomentGarden import stored once per child shows as one post about all of them
 * (duplicates.ts). Also the copies, for their photos.
 */
async function peopleTags(
  ctx: MemberCtx,
  rows: readonly Pick<Row, 'id' | 'contact_id'>[]
): Promise<{ tags: Map<number, number[]>; twins: Map<number, Twin[]> }> {
  const twins = await twinsOf(
    ctx,
    rows.map((r) => r.id)
  );
  const twinIds = [...twins.values()].flat().map((t) => t.id);
  const own = await tagsOf([...new Set([...rows.map((r) => r.id), ...twinIds])]);
  const tags = new Map<number, number[]>();
  for (const r of rows) {
    const ids = [...(own.get(r.id) ?? [])];
    for (const t of twins.get(r.id) ?? []) {
      for (const id of [t.contact_id, ...(own.get(t.id) ?? [])]) {
        if (id !== null && id !== r.contact_id && !ids.includes(id)) ids.push(id);
      }
    }
    tags.set(r.id, ids);
  }
  return { tags, twins };
}

/**
 * Shown under «Nære»: about or tagging someone close, in a group you follow,
 * or about nobody in particular (a note, a photo of the day). Who wrote it does
 * not matter: Kari's post about her colleague is about her colleague.
 */
function isClosePost(circle: Circle, post: Row, tags: readonly number[]): boolean {
  const people = post.contact_id === null ? tags : [post.contact_id, ...tags];
  if (people.some((id) => circle.people.has(id) && circle.closeness.isClose(id))) return true;
  if (post.company_id !== null) return Boolean(circle.groupById.get(post.company_id)?.is_followed);
  return people.length === 0;
}

function personOf(circle: Circle, id: number | null): PostPerson | null {
  const c = id === null ? undefined : circle.people.get(id);
  if (!c) return null;
  return {
    uuid: c.uuid,
    first_name: c.first_name,
    last_name: c.last_name,
    avatar: c.avatar,
    close: circle.closeness.isClose(c.id)
  };
}

const fullName = (first: string | null, last: string | null) =>
  [first, last].filter(Boolean).join(' ');

/** Posts with their people, photos, link, author, counts and reactions, in the order given. */
async function assemble(ctx: MemberCtx, circle: Circle, rows: readonly Row[]): Promise<TimelinePost[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const authorIds = [...new Set(rows.map((r) => r.author_contact_id).filter((id) => id !== null))];
  const guestIds = [...new Set(rows.map((r) => r.portal_guest_id).filter((id) => id !== null))];
  const userIds = [...new Set(rows.map((r) => r.created_by).filter((id) => id !== null))];
  const groupIds = [...new Set(rows.map((r) => r.company_id).filter((id) => id !== null))];
  const rights = await postRights(ctx);
  const { tags, twins } = await peopleTags(ctx, rows);
  const twinIds = [...twins.values()].flat().map((t) => t.id);

  const [media, links, comments, reactions, authors, guests, users, groups, tagged] = await Promise.all([
    db('post_media')
      .whereIn('post_id', [...new Set([...ids, ...twinIds])])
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
      ) as Promise<
      {
        id: number;
        post_id: number;
        file_path: string;
        medium_path: string | null;
        thumbnail_path: string | null;
        file_type: string;
        original_name: string | null;
        file_size: number;
      }[]
    >,
    db('post_link_previews')
      .whereIn('post_id', ids)
      .select('post_id', 'url', 'title', 'description', 'image_url', 'site_name') as Promise<
      {
        post_id: number;
        url: string;
        title: string | null;
        description: string | null;
        image_url: string | null;
        site_name: string | null;
      }[]
    >,
    db('post_comments').whereIn('post_id', ids).groupBy('post_id').select('post_id').count('id as n') as Promise<
      { post_id: number; n: number | string }[]
    >,
    db('post_reactions')
      .whereIn('post_reactions.post_id', ids)
      .leftJoin('users', 'post_reactions.user_id', 'users.id')
      .leftJoin('contacts as rc', 'post_reactions.contact_id', 'rc.id')
      .leftJoin('contacts as uc', 'users.linked_contact_id', 'uc.id')
      .leftJoin('portal_guests', 'post_reactions.portal_guest_id', 'portal_guests.id')
      .orderBy('post_reactions.id')
      .select(
        'post_reactions.post_id',
        'post_reactions.user_id',
        'post_reactions.contact_id',
        'rc.first_name as contact_first',
        'portal_guests.display_name as guest_name',
        'uc.first_name as linked_first',
        'users.first_name as user_first'
      ) as Promise<
      {
        post_id: number;
        user_id: number | null;
        contact_id: number | null;
        contact_first: string | null;
        guest_name: string | null;
        linked_first: string | null;
        user_first: string | null;
      }[]
    >,
    authorIds.length
      ? (db('contacts')
          .whereIn('id', authorIds)
          .select(
            'id',
            'uuid',
            'first_name',
            'last_name',
            db.raw(
              `(SELECT cp.thumbnail_path FROM contact_photos cp
                WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar`
            )
          ) as Promise<
          { id: number; uuid: string; first_name: string; last_name: string | null; avatar: string | null }[]
        >)
      : [],
    guestIds.length
      ? (db('portal_guests').whereIn('id', guestIds).select('id', 'display_name') as Promise<
          { id: number; display_name: string }[]
        >)
      : [],
    userIds.length
      ? (db('users').whereIn('id', userIds).select('id', 'first_name', 'last_name') as Promise<
          { id: number; first_name: string; last_name: string | null }[]
        >)
      : [],
    groupIds.length
      ? (db('companies').whereIn('id', groupIds).select('id', 'uuid', 'name') as Promise<
          { id: number; uuid: string; name: string }[]
        >)
      : [],
    groupTagsOf(circle, ids)
  ]);

  const ownMedia = new Map<number, typeof media>();
  for (const m of media) ownMedia.set(m.post_id, [...(ownMedia.get(m.post_id) ?? []), m]);
  // The post's own files, then its copies' files that are not copies of one already shown
  const mediaOf = new Map<number, TimelinePost['media']>();
  for (const r of rows) {
    const shown = [...(ownMedia.get(r.id) ?? [])];
    for (const twin of twins.get(r.id) ?? []) {
      for (const m of ownMedia.get(twin.id) ?? []) if (!shown.some((s) => sameFile(s, m))) shown.push(m);
    }
    mediaOf.set(
      r.id,
      shown.map((m) => ({
        id: m.id,
        file_path: m.file_path,
        medium_path: m.medium_path,
        thumbnail_path: m.thumbnail_path,
        file_type: m.file_type,
        original_name: m.original_name
      }))
    );
  }
  const linkOf = new Map<number, TimelinePost['link_preview']>();
  for (const { post_id, ...l } of links) if (!linkOf.has(post_id)) linkOf.set(post_id, safeLinkPreview(l));
  const commentsOf = new Map(comments.map((c) => [c.post_id, Number(c.n)]));
  const authorOf = new Map(authors.map((a) => [a.id, a]));
  const guestOf = new Map(guests.map((g) => [g.id, g.display_name]));
  const userOf = new Map(users.map((u) => [u.id, u]));
  const groupOf = new Map(groups.map((g) => [g.id, { uuid: g.uuid, name: g.name }]));
  const circleIds = [...new Set(rows.map((r) => (r.visibility === 'circle' ? r.circle_id : null)))].filter(
    (id): id is number => id !== null
  );
  const circleOf = new Map(
    (circleIds.length
      ? ((await db('visibility_circles').whereIn('id', circleIds).select('id', 'uuid', 'name')) as {
          id: number;
          uuid: string;
          name: string;
        }[])
      : []
    ).map((c) => [c.id, { uuid: c.uuid, name: c.name }])
  );

  const reactionsOf = new Map<number, { count: number; reacted: boolean; names: string[] }>();
  for (const r of reactions) {
    const entry = reactionsOf.get(r.post_id) ?? { count: 0, reacted: false, names: [] };
    entry.count++;
    if (r.user_id === ctx.userId || (circle.selfId !== null && r.contact_id === circle.selfId)) {
      entry.reacted = true;
    }
    const name = r.contact_first ?? r.guest_name ?? r.linked_first ?? r.user_first;
    if (name && entry.names.length < 3) entry.names.push(name);
    reactionsOf.set(r.post_id, entry);
  }

  return rows.map((p): TimelinePost => {
    const people = tags.get(p.id) ?? [];
    const contact = p.author_contact_id === null ? undefined : authorOf.get(p.author_contact_id);
    const user = p.created_by === null ? undefined : userOf.get(p.created_by);
    const guest = p.portal_guest_id === null ? undefined : guestOf.get(p.portal_guest_id);
    const author = contact
      ? {
          uuid: circle.people.has(contact.id) ? contact.uuid : null,
          name: fullName(contact.first_name, contact.last_name),
          avatar: contact.avatar
        }
      : guest
        ? { uuid: null, name: guest, avatar: null }
        : user
          ? { uuid: null, name: fullName(user.first_name, user.last_name), avatar: null }
          : null;
    const reaction = reactionsOf.get(p.id);
    return {
      uuid: p.uuid,
      body: p.body ?? '',
      post_date: toIso(p.post_date),
      place: p.place,
      visibility: p.visibility,
      circle: p.visibility === 'circle' && p.circle_id !== null ? (circleOf.get(p.circle_id) ?? null) : null,
      is_sensitive: Boolean(p.is_sensitive),
      author,
      about: personOf(circle, p.contact_id),
      group: p.company_id === null ? null : (groupOf.get(p.company_id) ?? null),
      people: people
        .filter((id) => id !== p.contact_id)
        .map((id) => personOf(circle, id))
        .filter((person) => person !== null),
      groups: tagged.get(p.id) ?? [],
      media: mediaOf.get(p.id) ?? [],
      link_preview: linkOf.get(p.id) ?? null,
      comment_count: commentsOf.get(p.id) ?? 0,
      reaction_count: reaction?.count ?? 0,
      reacted: reaction?.reacted ?? false,
      reaction_names: reaction?.names ?? [],
      close: isClosePost(circle, p, people),
      mine: p.created_by !== null && p.created_by === ctx.userId,
      can_edit: mayEditPost(ctx, rights, p),
      can_change_visibility: mayChangeAudience(ctx, rights, p)
    };
  });
}

// ── Timeline ────────────────────────────────────────────────────────────────

type Cursor = { date: Date; id: number };

function encodeCursor(row: Row): string {
  return Buffer.from(`${toIso(row.post_date)}~${row.id}`).toString('base64url');
}

function decodeCursor(text: string): Cursor {
  const [date, id] = Buffer.from(text, 'base64url').toString().split('~');
  const cursor = { date: new Date(date ?? ''), id: Number(id) };
  if (Number.isNaN(cursor.date.getTime()) || !Number.isInteger(cursor.id)) {
    throw new AppError('Invalid cursor', 400);
  }
  return cursor;
}

/** Older than the cursor, newest first (post_date, then id, so equal dates page right). */
function after(cursor: Cursor | null) {
  return (q: Knex.QueryBuilder) => {
    if (!cursor) return;
    q.where((w) => {
      w.where('posts.post_date', '<', cursor.date).orWhere((same) => {
        same.where('posts.post_date', '=', cursor.date).andWhere('posts.id', '<', cursor.id);
      });
    });
  };
}

/** About or tagging the person, or a copy of it is (one moment stored once per child). */
function aboutPerson(ctx: MemberCtx, contactId: number) {
  return (q: Knex.QueryBuilder) => {
    q.where((w) => {
      w.where('posts.contact_id', contactId)
        .orWhereExists(
          db('post_contacts').whereRaw('post_contacts.post_id = posts.id').where('post_contacts.contact_id', contactId)
        )
        .orWhereExists(
          db('posts as twin')
            .modify(visiblePosts(ctx, 'twin'))
            .modify(twinOf('twin', 'posts'))
            .where((t) => {
              t.where('twin.contact_id', contactId).orWhereExists(
                db('post_contacts as twin_tag')
                  .whereRaw('twin_tag.post_id = twin.id')
                  .where('twin_tag.contact_id', contactId)
              );
            })
            .select(db.raw('1'))
        );
    });
  };
}

/**
 * Written in or tagged with one of these groups (a group and the groups under it). Never
 * through its members: a post about a member is theirs, not the group's.
 */
function inGroups(groupIds: readonly number[]) {
  return (q: Knex.QueryBuilder) => {
    q.where((w) => {
      w.whereIn('posts.company_id', groupIds).orWhereExists(
        db('post_groups').whereRaw('post_groups.post_id = posts.id').whereIn('post_groups.company_id', groupIds)
      );
    });
  };
}

/** The group with this uuid and the groups under it, or 404. */
async function groupAndBelow(ctx: MemberCtx, uuid: string): Promise<number[]> {
  const tree = (await loadGroupTree(ctx.tenantId)) as {
    byId: Map<number, { id: number; uuid: string }>;
  };
  const group = [...tree.byId.values()].find((g) => g.uuid === uuid);
  if (!group) throw new NotFoundError('Group not found');
  return descendantIds(tree, group.id) as number[];
}

/** How many posts you can see in these groups (a group's Tidslinje tab). */
export async function groupPostCount(ctx: MemberCtx, groupIds: readonly number[]): Promise<number> {
  if (!groupIds.length) return 0;
  const [row] = (await db('posts')
    .modify(visiblePosts(ctx))
    .modify(notHiddenTwin(ctx))
    .modify(inGroups(groupIds))
    .count('posts.id as n')) as { n: number | string }[];
  return Number(row?.n ?? 0);
}

/**
 * GET /api/posts/timeline. With scope=close the posts about others are left
 * out here, so a page is always full, and `others` says what was left out
 * between the newest and the oldest post on the page (to the end, on the last
 * page), with the first few people they are about.
 */
export async function timeline(anyCtx: Ctx, query: TimelineQuery): Promise<TimelinePage> {
  const ctx = requireMember(anyCtx);
  const circle = await loadCircle(ctx);
  const person = query.contact ? circle.contacts.find((c) => c.uuid === query.contact) : undefined;
  if (query.contact && !person) throw new NotFoundError('Contact not found');
  const groupIds = query.group ? await groupAndBelow(ctx, query.group) : null;

  const { limit } = query;
  const onlyClose = query.scope === 'close';
  let batch = onlyClose ? limit * 3 : limit + 1;
  const shown: Row[] = [];
  const hidden: { row: Row; tags: number[]; afterLast: boolean }[] = [];
  let cursor = query.cursor ? decodeCursor(query.cursor) : null;
  let more = false;

  scan: for (;;) {
    const rows = (await db('posts')
      .modify(visiblePosts(ctx))
      .modify(notHiddenTwin(ctx))
      .modify((q) => {
        if (person) q.modify(aboutPerson(ctx, person.id));
        if (groupIds) q.modify(inGroups(groupIds));
      })
      .modify(after(cursor))
      .orderBy([
        { column: 'posts.post_date', order: 'desc' },
        { column: 'posts.id', order: 'desc' }
      ])
      .limit(batch)
      .select(COLUMNS)) as Row[];
    const tags = onlyClose ? (await peopleTags(ctx, rows)).tags : new Map<number, number[]>();
    for (const row of rows) {
      const rowTags = tags.get(row.id) ?? [];
      if (onlyClose && !isClosePost(circle, row, rowTags)) {
        hidden.push({ row, tags: rowTags, afterLast: shown.length === limit });
        continue;
      }
      if (shown.length === limit) {
        more = true;
        break scan;
      }
      shown.push(row);
    }
    const last = rows[rows.length - 1];
    if (rows.length < batch || !last) break;
    cursor = { date: new Date(toIso(last.post_date)), id: last.id };
    // Few close posts far back: take bigger steps
    batch = Math.min(batch * 2, 500);
  }

  const lastShown = shown[shown.length - 1];
  return {
    posts: await assemble(ctx, circle, shown),
    next: more && lastShown ? encodeCursor(lastShown) : null,
    // Up to the last post shown; the next page counts the rest
    others: hiddenSummary(
      circle,
      hidden.filter((h) => !more || !h.afterLast)
    )
  };
}

function hiddenSummary(circle: Circle, hidden: readonly { row: Row; tags: number[] }[]): HiddenPosts {
  const people: HiddenPosts['people'] = [];
  const seen = new Set<number>();
  for (const { row, tags } of hidden) {
    for (const id of row.contact_id === null ? tags : [row.contact_id, ...tags]) {
      const p = circle.people.get(id);
      if (!p || seen.has(id) || people.length >= HIDDEN_NAMES) continue;
      seen.add(id);
      people.push({ uuid: p.uuid, first_name: p.first_name, last_name: p.last_name, avatar: p.avatar });
    }
  }
  return { count: hidden.length, people };
}

// ── Memories ────────────────────────────────────────────────────────────────

/** Most posts on one memory page; a family with years of posts has far fewer per day. */
const MEMORY_MAX = 300;

/** Visible posts on the given days in earlier years that the user has not hidden. */
function onDays(ctx: MemberCtx, days: readonly Anniversary[]) {
  return db('posts')
    .modify(visiblePosts(ctx))
    .modify(notHiddenTwin(ctx))
    .whereNotExists(
      db('memory_hidden').whereRaw('memory_hidden.post_id = posts.id').where('memory_hidden.user_id', ctx.userId)
    )
    .where((w) => {
      for (const a of days) {
        w.orWhere((d) => {
          d.whereRaw('MONTH(posts.post_date) = ?', [a.month])
            .whereRaw('DAY(posts.post_date) = ?', [a.day])
            .whereRaw('YEAR(posts.post_date) < ?', [a.year]);
        });
      }
    });
}

/** Image and video counts per post (videos are not photos). */
async function mediaCounts(
  postIds: readonly number[]
): Promise<Map<number, { photos: number; videos: number }>> {
  if (!postIds.length) return new Map();
  const rows = (await db('post_media')
    .whereIn('post_id', postIds)
    .groupBy('post_id')
    .select('post_id')
    .select(
      db.raw("SUM(file_type LIKE 'image/%') as photos"),
      db.raw("SUM(file_type LIKE 'video/%') as videos")
    )) as { post_id: number; photos: number | string | null; videos: number | string | null }[];
  return new Map(
    rows.map((r) => [r.post_id, { photos: Number(r.photos ?? 0), videos: Number(r.videos ?? 0) }])
  );
}

/** Yesterday's highlight, worked out the same way, so today can avoid it. */
async function yesterdaysPick(ctx: MemberCtx, circle: Circle, date: Date) {
  const yesterday = addDays(date, -1);
  const rows = (await onDays(ctx, anniversaries(yesterday, 1))
    .limit(MEMORY_MAX)
    .select(COLUMNS)) as Row[];
  const ids = rows.map((r) => r.id);
  const [{ tags }, media] = await Promise.all([peopleTags(ctx, rows), mediaCounts(ids)]);
  const candidates = rows.map(
    (r): Candidate => ({
      uuid: r.uuid,
      year: new Date(toIso(r.post_date)).getFullYear(),
      photos: media.get(r.id)?.photos ?? 0,
      videos: media.get(r.id)?.videos ?? 0,
      close: isClosePost(circle, r, tags.get(r.id) ?? []),
      text: (r.body ?? '').trim().length
    })
  );
  const uuid = pickHighlight(candidates, formatDay(yesterday));
  const pick = candidates.find((c) => c.uuid === uuid);
  return pick ? { uuid: pick.uuid, year: pick.year } : null;
}

/**
 * GET /api/posts/memories/day: posts from this day (or the week around it) in
 * earlier years, newest first, and the day's highlight among them.
 */
export async function memoryDay(anyCtx: Ctx, query: MemoryDayQuery): Promise<MemoryDay> {
  const ctx = requireMember(anyCtx);
  const today = new Date();
  const date = query.date ? parseDay(query.date) : new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!date) throw new AppError('Invalid date', 400);
  const days = anniversaries(date, query.days);

  const circle = await loadCircle(ctx);
  const rows = (await onDays(ctx, days)
    .orderBy([
      { column: 'posts.post_date', order: 'desc' },
      { column: 'posts.id', order: 'desc' }
    ])
    .limit(MEMORY_MAX)
    .select(COLUMNS)) as Row[];
  const [posts, previous] = await Promise.all([assemble(ctx, circle, rows), yesterdaysPick(ctx, circle, date)]);

  const memories = posts.map((p) => ({ ...p, years_ago: yearsAgo(new Date(p.post_date), days) }));
  const candidates = memories.map(
    (p): Candidate => ({
      uuid: p.uuid,
      year: new Date(p.post_date).getFullYear(),
      photos: p.media.filter((m) => m.file_type.startsWith('image/')).length,
      videos: p.media.filter((m) => m.file_type.startsWith('video/')).length,
      close: p.close,
      text: p.body.trim().length
    })
  );
  return {
    date: formatDay(date),
    days: query.days,
    highlight: pickHighlight(candidates, formatDay(date), previous),
    posts: memories
  };
}

/** GET /api/posts/trash: posts in the bin the caller may see, the newest first (Papirkurv). */
export async function listPostBin(anyCtx: Ctx): Promise<{ posts: TrashedPost[] }> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const rows = (await db('posts')
    .modify(postsInBin(ctx))
    .select(
      'uuid',
      'body',
      'post_date',
      'deleted_at',
      db.raw('(SELECT COUNT(*) FROM post_media WHERE post_media.post_id = posts.id) as media_count')
    )
    .orderBy('deleted_at', 'desc')) as {
    uuid: string;
    body: string | null;
    post_date: Date | string;
    deleted_at: Date | string;
    media_count: number | string;
  }[];
  return {
    posts: rows.map((r) => ({
      ...r,
      post_date: toIso(r.post_date),
      deleted_at: toIso(r.deleted_at),
      media_count: Number(r.media_count)
    }))
  };
}

// ── One post, and the map's photos ──────────────────────────────────────────

/** GET /api/posts/:uuid/view: one post the caller can see, as the timeline shows it. */
export async function postView(anyCtx: Ctx, uuid: string): Promise<PostView> {
  const ctx = requireMember(anyCtx);
  const row = (await db('posts')
    .modify(visiblePosts(ctx))
    .where('posts.uuid', uuid)
    .select(COLUMNS)
    .first()) as Row | undefined;
  if (!row) throw new NotFoundError('Post not found');
  const [post] = await assemble(ctx, await loadCircle(ctx), [row]);
  if (!post) throw new NotFoundError('Post not found');
  return { post };
}

type CommentRow = {
  id: number;
  body: string;
  created_at: Date | string;
  user_id: number | null;
  first_name: string | null;
  linked_contact_id: number | null;
  contact_first: string | null;
  contact_id_resolved: number | null;
  contact_uuid: string | null;
  guest_name: string | null;
  guest_linked_contact_id: number | null;
};

/**
 * GET /api/posts/:uuid/comments (v1 and v2): a post's comments, oldest first, on a post the
 * member may see (sensitive mode counts). The name is the comment's contact (an import), the
 * writer's or guest's linked contact, the guest's name, or the user's, in that order. Own
 * comments may be removed, and an admin may remove any (removeComment).
 */
export async function listComments(anyCtx: Ctx, uuid: string): Promise<PostComments> {
  const ctx = requireMember(anyCtx);
  const post = await findVisiblePost(ctx, uuid, { sensitive: true });
  const rows = (await db('post_comments')
    .leftJoin('users', 'post_comments.user_id', 'users.id')
    .leftJoin('contacts as cc', 'post_comments.contact_id', 'cc.id')
    .leftJoin('portal_guests', 'post_comments.portal_guest_id', 'portal_guests.id')
    .where({ 'post_comments.post_id': post.id })
    .select(
      'post_comments.id',
      'post_comments.body',
      'post_comments.created_at',
      'post_comments.user_id',
      'users.first_name',
      'users.linked_contact_id',
      'cc.first_name as contact_first',
      'cc.id as contact_id_resolved',
      'cc.uuid as contact_uuid',
      'portal_guests.display_name as guest_name',
      'portal_guests.linked_contact_id as guest_linked_contact_id'
    )
    .orderBy([
      { column: 'post_comments.created_at', order: 'asc' },
      { column: 'post_comments.id', order: 'asc' }
    ])) as CommentRow[];

  const linkedIds = [
    ...new Set(rows.map((c) => c.guest_linked_contact_id ?? c.linked_contact_id).filter((id): id is number => !!id))
  ];
  const linked = new Map<number, { uuid: string; first_name: string }>();
  if (linkedIds.length) {
    const contacts = (await db('contacts').whereIn('id', linkedIds).select('id', 'uuid', 'first_name')) as {
      id: number;
      uuid: string;
      first_name: string;
    }[];
    for (const c of contacts) linked.set(c.id, c);
  }
  const avatarIds = [
    ...new Set(
      rows
        .map((c) => c.contact_id_resolved ?? c.linked_contact_id ?? c.guest_linked_contact_id)
        .filter((id): id is number => !!id)
    )
  ];
  const avatars = new Map<number, string | null>();
  if (avatarIds.length) {
    const photos = (await db('contact_photos')
      .whereIn('contact_id', avatarIds)
      .where({ is_primary: true })
      .select('contact_id', 'thumbnail_path')) as { contact_id: number; thumbnail_path: string | null }[];
    for (const p of photos) avatars.set(p.contact_id, p.thumbnail_path);
  }
  const admin = (await roleIn(ctx.userId, ctx.tenantId)) === 'admin';

  return {
    comments: rows.map((c) => {
      const contact =
        (c.guest_linked_contact_id ? linked.get(c.guest_linked_contact_id) : undefined) ??
        (c.linked_contact_id ? linked.get(c.linked_contact_id) : undefined);
      const avatarId = c.contact_id_resolved ?? c.linked_contact_id ?? c.guest_linked_contact_id;
      const own = c.user_id === ctx.userId;
      return {
        id: c.id,
        body: c.body,
        created_at: toIso(c.created_at),
        user: {
          first_name: c.contact_first || contact?.first_name || c.first_name || c.guest_name || '?',
          avatar: (avatarId ? avatars.get(avatarId) : null) ?? null
        },
        contact_uuid: c.contact_uuid ?? contact?.uuid ?? null,
        is_own: own,
        can_delete: own || admin
      };
    })
  };
}

/** One comment as listComments shows it (POST /api/posts/:uuid/comments answers with it). */
export async function commentView(anyCtx: Ctx, uuid: string, id: number): Promise<PostComment> {
  const { comments } = await listComments(anyCtx, uuid);
  const comment = comments.find((c) => c.id === id);
  if (!comment) throw new NotFoundError('Comment not found');
  return comment;
}

/**
 * GET /api/posts/:uuid/groups/:groupUuid/members: «Medlemmer på den tiden». Who was in a
 * group tagged on the post (or the one it was written in), here or in a subgroup, on the
 * post's day: a membership that had started (or has no start) and had not ended (or has no
 * end). Worked out when asked, never stored, and only people the caller can see.
 */
export async function postGroupMembers(anyCtx: Ctx, uuid: string, groupUuid: string): Promise<PostGroupMembers> {
  const ctx = requireMember(anyCtx);
  const post = (await db('posts')
    .modify(visiblePosts(ctx))
    .where('posts.uuid', uuid)
    .first('posts.id', 'posts.company_id', db.raw("DATE_FORMAT(posts.post_date, '%Y-%m-%d') as day"))) as
    | { id: number; company_id: number | null; day: string }
    | undefined;
  if (!post) throw new NotFoundError('Post not found');
  const [groupId, ...below] = await groupAndBelow(ctx, groupUuid);
  if (groupId === undefined) throw new NotFoundError('Group not found');
  const onPost =
    post.company_id === groupId ||
    Boolean(await db('post_groups').where({ post_id: post.id, company_id: groupId }).first('id'));
  if (!onPost) throw new NotFoundError('Group not found');

  const links = (await db('contact_companies')
    .whereIn('company_id', [groupId, ...below])
    .where('tenant_id', ctx.tenantId)
    .where((w) => w.whereNull('start_date').orWhere('start_date', '<=', post.day))
    .where((w) => w.whereNull('end_date').orWhere('end_date', '>=', post.day))
    .orderBy('id')
    .select('contact_id', 'company_id', 'title')) as { contact_id: number; company_id: number; title: string | null }[];

  const circle = await loadCircle(ctx);
  const titleOf = new Map<number, string | null>();
  for (const l of links) {
    if (!circle.people.has(l.contact_id)) continue;
    // The title in the group itself before one in a subgroup
    if (!titleOf.has(l.contact_id) || (l.company_id === groupId && l.title)) titleOf.set(l.contact_id, l.title);
  }
  const members = [...titleOf.entries()]
    .map(([id, title]) => {
      const c = circle.people.get(id);
      return c && { uuid: c.uuid, first_name: c.first_name, last_name: c.last_name, avatar: c.avatar, title };
    })
    .filter((m) => m !== undefined)
    .sort((a, b) => fullName(a.first_name, a.last_name).localeCompare(fullName(b.first_name, b.last_name), 'nb'));
  return { date: post.day, members };
}

type PhotoRow = Row & {
  media_id: number;
  file_path: string;
  medium_path: string | null;
  thumbnail_path: string | null;
  latitude: string | number;
  longitude: string | number;
  taken_at: string | null;
  file_type: string;
  file_size: number;
};

/**
 * GET /api/posts/map: photos with a position from the file (GPS), on posts the
 * caller can see (visibility and sensitive mode as everywhere), newest first.
 * Who the post is about and whether it is close follow the timeline's rules.
 */
export async function photoMap(anyCtx: Ctx): Promise<PhotoMap> {
  const ctx = requireMember(anyCtx);
  const rows = (await db('post_media')
    .join('posts', 'post_media.post_id', 'posts.id')
    .modify(visiblePosts(ctx))
    .where('post_media.file_type', 'like', 'image/%')
    .whereNotNull('post_media.latitude')
    .whereNotNull('post_media.longitude')
    // A camera without a fix may write 0, 0
    .whereNot((q) => q.where('post_media.latitude', 0).andWhere('post_media.longitude', 0))
    .orderBy([
      { column: 'post_media.taken_at', order: 'desc' },
      { column: 'posts.post_date', order: 'desc' },
      { column: 'post_media.id', order: 'desc' }
    ])
    .select(
      ...COLUMNS,
      'post_media.id as media_id',
      'post_media.file_path',
      'post_media.medium_path',
      'post_media.thumbnail_path',
      'post_media.latitude',
      'post_media.longitude',
      'post_media.file_type',
      'post_media.file_size',
      db.raw("DATE_FORMAT(post_media.taken_at, '%Y-%m-%d') as taken_at")
    )) as PhotoRow[];
  if (!rows.length) return { photos: [] };

  const [circle, { tags, twins }] = await Promise.all([loadCircle(ctx), peopleTags(ctx, rows)]);

  // A moment stored once per child: its photos belong to the oldest copy, the post shown
  // for it, and a photo every copy has shows once
  const shownOf = (r: PhotoRow) => {
    const oldest = twins.get(r.id)?.[0];
    return oldest && oldest.id < r.id ? oldest : { id: r.id, uuid: r.uuid, contact_id: r.contact_id };
  };
  const sameAs = (r: PhotoRow) => `${shownOf(r).id}|${r.file_type}|${Number(r.file_size)}`;
  const firstPost = new Map<string, number>();
  for (const r of rows) firstPost.set(sameAs(r), Math.min(r.id, firstPost.get(sameAs(r)) ?? r.id));

  return {
    photos: rows.filter((r) => firstPost.get(sameAs(r)) === r.id).map((r) => {
      const shown = shownOf(r);
      const tagged = [r.contact_id, ...(tags.get(r.id) ?? [])].filter(
        (id, i, all): id is number => id !== null && id !== shown.contact_id && all.indexOf(id) === i
      );
      return {
        id: r.media_id,
        post_uuid: shown.uuid,
        latitude: Number(r.latitude),
        longitude: Number(r.longitude),
        file_path: r.file_path,
        medium_path: r.medium_path,
        thumbnail_path: r.thumbnail_path,
        taken_at: r.taken_at,
        post_date: toIso(r.post_date),
        body: r.body ?? '',
        place: r.place,
        about: personOf(circle, shown.contact_id),
        people: tagged.map((id) => personOf(circle, id)).filter((person) => person !== null),
        close: isClosePost(circle, { ...r, contact_id: shown.contact_id }, tagged)
      };
    })
  };
}
