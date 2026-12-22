// Hjem, Minner and a person's and a group's Tidslinje and Bilder for the fake API: the
// timeline, memories from this day, «Snart», reminders, photos and the circles a post can be
// shared with, seen on Saturday 5 December 2026. Posts written in a test are kept in a
// store, so the timeline shows them; two pages can share one.
import type { Page, Route } from '@playwright/test';

const person = (uuid: string, first_name: string, last_name: string, close: boolean) => ({
  uuid,
  first_name,
  last_name,
  avatar: null,
  close
});
const ELLA = person('p-ella', 'Ella', 'Nordby', true);
const OLA = person('p-ola', 'Ola', 'Nordby', true);
const LEIF = person('p-leif', 'Leif', 'Nordby', true);
const MONA = person('p-mona', 'Mona', 'Strand', true);
const MARTE = person('p-marte', 'Marte', 'Haugen', false);
const LARS = person('p-lars', 'Lars', 'Ødegård', false);
const PEOPLE = [ELLA, OLA, LEIF, MONA, MARTE, LARS];

const KARI_WROTE = { uuid: 'p-kari', name: 'Kari Nordby', avatar: null };
const OLA_WROTE = { uuid: 'p-ola', name: 'Ola Nordby', avatar: null };
const CLASS = { uuid: 'g-class', name: '3B, Lilleby skole' };
const TEAM = { uuid: 'g-team', name: 'Byåsen J2018' };
const GROUPS = [CLASS, TEAM];

/** Photos are drawn by the fake /uploads route: the name picks the colours. */
const photos = (name: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: name.length * 100 + i,
    file_path: `/uploads/posts/${name}-${i}.jpg`,
    medium_path: `/uploads/posts/${name}-${i}-medium.jpg`,
    thumbnail_path: `/uploads/posts/${name}-${i}-thumb.jpg`,
    file_type: 'image/jpeg',
    original_name: `${name}-${i}.jpg`
  }));

type Post = {
  uuid: string;
  body: string;
  post_date: string;
  place: string | null;
  visibility: 'shared' | 'family' | 'circle' | 'private';
  is_sensitive: boolean;
  author: { uuid: string | null; name: string; avatar: string | null } | null;
  about: ReturnType<typeof person> | null;
  group: { uuid: string; name: string } | null;
  people: ReturnType<typeof person>[];
  media: ReturnType<typeof photos>;
  link_preview: {
    url: string;
    title: string | null;
    description: string | null;
    image_url: string | null;
    site_name: string | null;
  } | null;
  comment_count: number;
  reaction_count: number;
  reacted: boolean;
  reaction_names: string[];
  close: boolean;
  can_edit?: boolean;
  can_change_visibility?: boolean;
};

const post = (fields: Partial<Post> & Pick<Post, 'uuid' | 'post_date'>): Post => ({
  body: '',
  place: null,
  visibility: 'shared',
  is_sensitive: false,
  author: KARI_WROTE,
  about: null,
  group: null,
  people: [],
  media: [],
  link_preview: null,
  comment_count: 0,
  reaction_count: 0,
  reacted: false,
  reaction_names: [],
  close: true,
  can_edit: true,
  can_change_visibility: true,
  ...fields
});

export const TIMELINE: Post[] = [
  post({
    uuid: 't-snow',
    post_date: '2026-12-04T15:20:00.000Z',
    body: 'Første ordentlige snøen i år! Ella bygde snøhule hele ettermiddagen, og @[p-ola:Ola] insisterte på at hulen måtte ha vindu.',
    place: 'Hytta, Oppdal',
    people: [ELLA, OLA],
    media: photos('snow', 5),
    reaction_count: 2,
    reaction_names: ['Ola', 'Leif'],
    comment_count: 1
  }),
  post({
    uuid: 't-hall',
    post_date: '2026-12-03T09:00:00.000Z',
    author: OLA_WROTE,
    people: [MARTE],
    group: CLASS,
    link_preview: {
      url: 'https://www.adressa.no/lilleby-hall',
      title: 'Lilleby får ny flerbrukshall etter tre års kamp',
      description: null,
      image_url: null,
      site_name: 'adressa.no'
    },
    close: false
  }),
  post({
    uuid: 't-coach',
    post_date: '2026-12-01T19:00:00.000Z',
    about: LARS,
    group: TEAM,
    body: 'Lars tar over som trener etter jul, og juleavslutningen blir 17. desember.',
    close: false
  }),
  post({
    uuid: 't-dinner',
    post_date: '2026-11-29T18:00:00.000Z',
    author: OLA_WROTE,
    about: LEIF,
    body: 'Middag på Oppdal. Leif fortalte endelig hele historien om da han kjørte Volvoen ut på isen i 1974.',
    reaction_count: 1,
    reacted: true,
    reaction_names: ['Kari']
  })
];

/**
 * Older posts in 3B. Only the group's Tidslinje asks for them here (Hjem would page down to
 * them), so Hjem's pictures and counts stay as they are.
 */
export const CLASS_POSTS: Post[] = [
  post({
    uuid: 'g-lucia',
    post_date: '2026-11-27T16:00:00.000Z',
    author: OLA_WROTE,
    group: CLASS,
    body: 'Luciakostymene er klare. Øving i gymsalen torsdag kl. 17, ta med lys med batteri.',
    media: photos('lucia', 2),
    reaction_count: 3,
    reaction_names: ['Kari', 'Marte', 'Kjetil'],
    close: false
  }),
  post({
    uuid: 'g-trip',
    post_date: '2026-10-14T10:00:00.000Z',
    group: CLASS,
    people: [ELLA],
    body: 'Klassetur til Bymarka. @[p-ella:Ella] fant tre kantareller og en frosk.',
    place: 'Bymarka',
    media: photos('trip', 3),
    comment_count: 2
  })
];

const memory = (years: number, fields: Partial<Post> & Pick<Post, 'uuid'>) => ({
  ...post({ post_date: `${2026 - years}-12-05T14:00:00.000Z`, ...fields }),
  years_ago: years
});

export const MEMORIES = [
  memory(1, {
    uuid: 'm-gingerbread',
    author: OLA_WROTE,
    body: 'Pepperkakebaking hos Leif. Ella pyntet alle med rosa glasur.',
    people: [ELLA, LEIF],
    media: photos('cake', 3)
  }),
  memory(1, {
    uuid: 'm-lights',
    author: OLA_WROTE,
    body: 'Ola fant endelig julelysene. De lå i boksen merket «Sommerklær».'
  }),
  memory(2, {
    uuid: 'm-meeting',
    about: MARTE,
    body: 'Foreldremøte i 3B hjemme hos Marte.',
    close: false
  }),
  memory(3, {
    uuid: 'm-workshop',
    body: 'Juleverksted i barnehagen.',
    people: [ELLA],
    media: photos('knit', 2)
  }),
  memory(4, {
    uuid: 'm-ski',
    body: 'Første skitur med Ella. Hun falt elleve ganger og ville bare fortsette. Leif hadde med kakao på termos, og vi ble sittende i solveggen til det ble mørkt.',
    place: 'Oppdal',
    people: [ELLA, LEIF],
    media: photos('ski', 8)
  }),
  memory(5, {
    uuid: 'm-santa',
    about: ELLA,
    body: '«Er nissen pensjonist om sommeren?»'
  }),
  memory(6, {
    uuid: 'm-fjord',
    author: OLA_WROTE,
    body: 'Tur langs Ladestien i sludd.',
    media: photos('fjord', 1)
  })
];

export const UPCOMING = {
  from: '2026-12-05',
  days: 21,
  items: [
    {
      kind: 'birthday',
      date: '2026-12-08',
      person: { uuid: 'p-leif', first_name: 'Leif', last_name: 'Nordby', avatar: null },
      age: 70,
      context: {
        kind: 'via',
        type: 'parent',
        person: { uuid: 'p-ola', first_name: 'Ola', last_name: 'Nordby' },
        group: null
      },
      gift: 'bought'
    },
    {
      kind: 'birthday',
      date: '2026-12-12',
      person: { uuid: 'p-ola', first_name: 'Ola', last_name: 'Nordby', avatar: null },
      age: 40,
      context: { kind: 'relation', type: 'spouse' },
      gift: 'none'
    },
    {
      kind: 'group_date',
      date: '2026-12-17',
      event: { id: 2, title: 'Juleavslutning', time: '17:00', note: 'Ta med kake' },
      group: { uuid: 'g-class', name: '3B', type: 'class' },
      family: [{ uuid: 'p-ella', first_name: 'Ella', last_name: 'Nordby' }]
    },
    {
      kind: 'anniversary',
      date: '2026-12-19',
      person: { uuid: 'p-ola', first_name: 'Ola', last_name: 'Nordby', avatar: null },
      with: { uuid: 'p-kari', first_name: 'Kari', last_name: 'Nordby' },
      years: 16,
      event_type: 'married'
    },
    {
      kind: 'gift_event',
      date: '2026-12-24',
      event: { uuid: 'e-christmas', name: 'Jul 2026', event_type: 'christmas' },
      gifts: { ready: 14, total: 22 }
    }
  ]
};

const reminder = (id: number, title: string, next_date: string) => ({
  id,
  title,
  reminder_date: next_date,
  is_recurring: false,
  is_birthday: false,
  is_completed: false,
  created_at: '2026-11-01T12:00:00.000Z',
  contact_uuid: null,
  contact_first_name: null,
  contact_last_name: null,
  next_date
});

export const REMINDERS = {
  reminders: [
    reminder(1, 'Ring Aud om juleselskapet', '2026-12-05'),
    reminder(2, 'Bestill kake til Leif', '2026-12-07'),
    reminder(3, 'Send hyttebildene til Mona', '2026-12-10')
  ]
};

const viewed = (uuid: string, first_name: string, last_name: string, at: string) => ({
  uuid,
  first_name,
  last_name,
  nickname: null,
  birth_day: null,
  birth_month: null,
  birth_year: null,
  deceased_date: null,
  is_favorite: false,
  last_contacted_at: null,
  created_at: '2026-01-01T12:00:00.000Z',
  visibility: 'shared',
  is_sensitive: false,
  last_viewed_at: at,
  avatar: null
});

export const RECENTLY_VIEWED = {
  contacts: [
    viewed('p-ella', 'Ella', 'Nordby', '2026-12-05T09:00:00.000Z'),
    viewed('p-marte', 'Marte', 'Haugen', '2026-12-04T20:00:00.000Z'),
    viewed('p-lars', 'Lars', 'Ødegård', '2026-12-03T20:00:00.000Z')
  ],
  pagination: { total: 3, page: 1, limit: 5, pages: 1 }
};

/** The colours of a stand-in photo, picked by its name. */
const COLOURS: Record<string, [string, string]> = {
  snow: ['#e4edf5', '#93acc4'],
  ski: ['#dfe9f3', '#7d9bb8'],
  cake: ['#f3d6b3', '#b9733f'],
  knit: ['#e7c6cf', '#9c5a6e'],
  fjord: ['#7fb0d0', '#2c4f6b']
};

function drawPhoto(route: Route) {
  const name = new URL(route.request().url()).pathname.split('/').pop() ?? '';
  const [from, to] = COLOURS[name.split('-')[0] ?? ''] ?? ['#d8d2c8', '#8a8070'];
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><circle cx="300" cy="80" r="34" fill="#fff" fill-opacity="0.5"/></svg>`;
  return route.fulfill({ contentType: 'image/svg+xml', body });
}

/** A comment as GET /api/posts/:uuid/comments gives it. */
type Comment = {
  id: number;
  body: string;
  created_at: string;
  user: { first_name: string; avatar: string | null };
  contact_uuid: string | null;
  is_own: boolean;
  can_delete: boolean;
};

const comment = (
  id: number,
  who: string,
  uuid: string | null,
  body: string,
  at: string,
  own = false
) => ({
  id,
  body,
  created_at: at,
  user: { first_name: who, avatar: null },
  contact_uuid: uuid,
  is_own: own,
  can_delete: own
});

/** The comments the fake server starts with: as many as the posts' comment_count. */
const COMMENTS: Record<string, Comment[]> = {
  't-snow': [
    comment(
      1,
      'Ola',
      'p-ola',
      'Vinduet var min idé, bare så det er sagt.',
      '2026-12-04T17:02:00.000Z'
    )
  ],
  'g-trip': [
    comment(
      2,
      'Marte',
      'p-marte',
      'Så fin tur! Ella var så stolt av kantarellene.',
      '2026-10-14T18:10:00.000Z'
    ),
    comment(3, 'Kari', null, 'Frosken fikk bli igjen i skogen 🐸', '2026-10-14T19:30:00.000Z', true)
  ]
};

/** What the fake server keeps for a test: posts written, likes and hidden memories. */
export type PostStore = {
  created: Post[];
  liked: Set<string>;
  hidden: Set<string>;
  completed: Set<number>;
  sent: { body: Record<string, unknown>; files: number }[];
  /** Comments by post, written ones added and removed ones gone. */
  comments: Map<string, Comment[]>;
  /** What PUT /api/posts/:uuid was sent, in order. */
  changes: { uuid: string; body: Record<string, unknown> }[];
  /** Photos and files taken away (DELETE …/media/:id) and turned (…/rotate). */
  removedMedia: number[];
  rotated: number[];
  /** Tags on photos (POST /api/photo-tags), by media id. */
  tags: { media: number; tag: Record<string, unknown> }[];
};

export const newStore = (): PostStore => ({
  created: [],
  liked: new Set(),
  hidden: new Set(),
  completed: new Set(),
  sent: [],
  comments: new Map(Object.entries(COMMENTS).map(([k, v]) => [k, [...v]])),
  changes: [],
  removedMedia: [],
  rotated: [],
  tags: []
});

/** A post as the fake server has it now: its comments counted, the changes sent applied. */
function current(p: Post, store: PostStore): Post {
  let out: Post = {
    ...withLikes(p, store),
    comment_count: store.comments.get(p.uuid)?.length ?? 0
  };
  for (const { uuid, body } of store.changes) {
    if (uuid !== p.uuid) continue;
    const find = (id: unknown) => PEOPLE.find((q) => q.uuid === id) ?? null;
    if (typeof body.body === 'string') out = { ...out, body: body.body };
    if ('place' in body) out = { ...out, place: (body.place as string | null) ?? null };
    if (typeof body.visibility === 'string') {
      out = { ...out, visibility: body.visibility as Post['visibility'] };
    }
    if (typeof body.is_sensitive === 'boolean') out = { ...out, is_sensitive: body.is_sensitive };
    if (Array.isArray(body.contact_uuids)) {
      out = { ...out, people: body.contact_uuids.flatMap((id) => find(id) ?? []) };
    }
    if ('about_contact_uuid' in body) out = { ...out, about: find(body.about_contact_uuid) };
    if ('company_uuid' in body) {
      out = { ...out, group: GROUPS.find((g) => g.uuid === body.company_uuid) ?? null };
    }
  }
  return { ...out, media: out.media.filter((m) => !store.removedMedia.includes(m.id)) };
}

/** Every post the fake server knows, as it is now. */
const allPosts = (store: PostStore): Post[] =>
  [...store.created, ...TIMELINE, ...CLASS_POSTS, ...MEMORIES].map((p) => current(p, store));

const stores = new WeakMap<Page, PostStore>();
/** The store a page writes to, to share it with a second page. */
export const storeOf = (page: Page): PostStore | undefined => stores.get(page);

function withLikes(p: Post, store: PostStore): Post {
  if (!store.liked.has(p.uuid)) return p;
  return p.reacted
    ? { ...p, reacted: false, reaction_count: p.reaction_count - 1 }
    : { ...p, reacted: true, reaction_count: p.reaction_count + 1 };
}

/** The timeline answer: newest first, «Nære» leaves out posts about others. */
function timeline(url: URL, store: PostStore) {
  const contact = url.searchParams.get('contact');
  const group = url.searchParams.get('group');
  const close = url.searchParams.get('scope') === 'close';
  let all = [...store.created, ...TIMELINE, ...(group ? CLASS_POSTS : [])].map((p) =>
    current(p, store)
  );
  if (contact) {
    all = all.filter((p) => p.about?.uuid === contact || p.people.some((q) => q.uuid === contact));
  }
  if (group) all = all.filter((p) => p.group?.uuid === group);
  const left = close ? all.filter((p) => !p.close) : [];
  const people = left.flatMap((p) => [...(p.about ? [p.about] : []), ...p.people]);
  return {
    posts: close ? all.filter((p) => p.close) : all,
    next: null,
    others: {
      count: left.length,
      people: people.map(({ uuid, first_name, last_name, avatar }) => ({
        uuid,
        first_name,
        last_name,
        avatar
      }))
    }
  };
}

/** Fakes the posts, memories and calendar API on top of fakeApi (routes added later win). */
export async function fakePosts(page: Page, store: PostStore = newStore()) {
  stores.set(page, store);
  let next = 1;
  await page.route(
    (url) => url.pathname.startsWith('/uploads/'),
    (route) => drawPhoto(route)
  );
  await page.route(
    (url) =>
      url.pathname.startsWith('/api/posts') ||
      url.pathname.startsWith('/api/photo-tags') ||
      url.pathname.startsWith('/api/circles') ||
      url.pathname.startsWith('/api/calendar') ||
      url.pathname.startsWith('/api/reminders') ||
      (url.pathname === '/api/contacts' && url.searchParams.get('sort') === 'last_viewed'),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      const method = request.method();

      if (path === '/api/posts/timeline') return route.fulfill({ json: timeline(url, store) });
      if (path === '/api/circles/mine') {
        return route.fulfill({ json: { circles: [{ uuid: 'c-parents', name: 'Foreldre' }] } });
      }
      if (path === '/api/posts/memories/day') {
        const posts = MEMORIES.filter((m) => !store.hidden.has(m.uuid));
        const highlight = posts.find((m) => m.uuid === 'm-ski') ?? posts[0];
        return route.fulfill({
          json: {
            date: url.searchParams.get('date') ?? '2026-12-05',
            days: Number(url.searchParams.get('days') ?? 1),
            highlight: highlight?.uuid ?? null,
            posts
          }
        });
      }
      const hide = /^\/api\/posts\/([^/]+)\/hide-memory$/.exec(path);
      if (hide) {
        if (method === 'POST') store.hidden.add(hide[1] ?? '');
        else store.hidden.delete(hide[1] ?? '');
        return route.fulfill({ status: 204 });
      }
      if (path === '/api/posts/gallery') {
        const contact = url.searchParams.get('contact');
        const images = [...TIMELINE, ...MEMORIES]
          .filter((p) => p.about?.uuid === contact || p.people.some((q) => q.uuid === contact))
          .flatMap((p) =>
            p.media.map((m) => ({
              id: m.id,
              file_path: m.file_path,
              thumbnail_path: m.thumbnail_path,
              post_uuid: p.uuid,
              post_body: p.body,
              post_date: p.post_date,
              reaction_count: p.reaction_count,
              comment_count: p.comment_count
            }))
          );
        return route.fulfill({ json: { images } });
      }
      const react = /^\/api\/posts\/([^/]+)\/reactions$/.exec(path);
      if (react && method === 'POST') {
        const uuid = react[1] ?? '';
        if (store.liked.has(uuid)) store.liked.delete(uuid);
        else store.liked.add(uuid);
        return route.fulfill({ json: { message: 'ok' } });
      }
      const upload = /^\/api\/posts\/([^/]+)\/media$/.exec(path);
      if (upload && method === 'POST') {
        const created = store.created.find((p) => p.uuid === upload[1]);
        const files = (
          request
            .postDataBuffer()
            ?.toString('latin1')
            .match(/name="media"/g) ?? []
        ).length;
        // The composer sends one file at a time: each is added after those before it
        const last = store.sent[store.sent.length - 1];
        if (last) last.files += files;
        if (created) {
          const before = created.media.length;
          created.media = [...created.media, ...photos('snow', before + files).slice(before)];
        }
        return route.fulfill({
          status: 201,
          json: { media: created?.media ?? [], suggestedDate: null }
        });
      }
      if (path === '/api/posts' && method === 'POST') {
        const body = request.postDataJSON() as {
          body: string;
          about_contact_uuid?: string;
          company_uuid?: string;
          contact_uuids?: string[];
          place?: string | null;
          visibility?: Post['visibility'];
          post_date?: string;
        };
        store.sent.push({ body, files: 0 });
        const uuid = `new-post-${next++}`;
        const find = (id: string) => PEOPLE.find((p) => p.uuid === id);
        store.created.unshift(
          post({
            uuid,
            post_date: body.post_date
              ? new Date(`${body.post_date}T12:00:00`).toISOString()
              : new Date().toISOString(),
            body: body.body,
            place: body.place ?? null,
            visibility: body.visibility ?? 'shared',
            about: (body.about_contact_uuid && find(body.about_contact_uuid)) || null,
            group: GROUPS.find((g) => g.uuid === body.company_uuid) ?? null,
            people: (body.contact_uuids ?? []).flatMap((id) => find(id) ?? [])
          })
        );
        return route.fulfill({ status: 201, json: { post: { uuid } } });
      }
      const view = /^\/api\/posts\/([^/]+)\/view$/.exec(path);
      if (view) {
        const found = allPosts(store).find((p) => p.uuid === view[1]);
        return found
          ? route.fulfill({ json: { post: found } })
          : route.fulfill({ status: 404, json: { error: 'Post not found' } });
      }
      const comments = /^\/api\/posts\/([^/]+)\/comments(?:\/(\d+))?$/.exec(path);
      if (comments) {
        const uuid = comments[1] ?? '';
        const list = store.comments.get(uuid) ?? [];
        if (method === 'GET') return route.fulfill({ json: { comments: list } });
        if (method === 'POST') {
          const { body } = request.postDataJSON() as { body: string };
          const added = {
            ...comment(100 + list.length, 'Kari', null, body.trim(), new Date().toISOString(), true)
          };
          store.comments.set(uuid, [...list, added]);
          return route.fulfill({ status: 201, json: { comment: added } });
        }
        if (method === 'DELETE') {
          store.comments.set(
            uuid,
            list.filter((c) => c.id !== Number(comments[2]))
          );
          return route.fulfill({ json: { message: 'Comment deleted' } });
        }
      }
      // Tags on a post's photo: a person (from PEOPLE) or text
      if (path === '/api/photo-tags' && method === 'GET') {
        const id = Number(url.searchParams.get('media'));
        return route.fulfill({
          json: { tags: store.tags.filter((t) => t.media === id).map((t) => t.tag) }
        });
      }
      if (path === '/api/photo-tags' && method === 'POST') {
        const body = request.postDataJSON() as Record<string, unknown>;
        const who = PEOPLE.find((q) => q.uuid === body.contact_uuid);
        const tag = {
          uuid: `tag-${next++}`,
          box: body.box,
          person: who
            ? {
                uuid: who.uuid,
                first_name: who.first_name,
                last_name: who.last_name,
                avatar: null
              }
            : null,
          label: who ? null : (body.label ?? null),
          can_remove: true,
          can_use_as_profile: Boolean(who)
        };
        store.tags.push({ media: Number(body.media), tag });
        return route.fulfill({ status: 201, json: { tag } });
      }
      const untag = /^\/api\/photo-tags\/([^/]+)$/.exec(path);
      if (untag && method === 'DELETE') {
        store.tags = store.tags.filter((t) => t.tag.uuid !== untag[1]);
        return route.fulfill({ status: 204 });
      }
      const media = /^\/api\/posts\/([^/]+)\/media\/(\d+)(\/rotate)?$/.exec(path);
      if (media) {
        const id = Number(media[2]);
        if (media[3]) {
          store.rotated.push(id);
          return route.fulfill({
            json: {
              message: 'Rotated',
              media: {
                id,
                file_path: '/uploads/posts/turned.jpg',
                medium_path: null,
                thumbnail_path: null
              }
            }
          });
        }
        store.removedMedia.push(id);
        return route.fulfill({ json: { message: 'Media deleted' } });
      }
      const change = /^\/api\/posts\/([^/]+)$/.exec(path);
      if (change && method === 'PUT') {
        store.changes.push({
          uuid: change[1] ?? '',
          body: request.postDataJSON() as Record<string, unknown>
        });
        return route.fulfill({ json: { post: { uuid: change[1] } } });
      }
      if (path === '/api/calendar/upcoming') return route.fulfill({ json: UPCOMING });
      if (path === '/api/reminders') {
        return route.fulfill({
          json: {
            reminders: REMINDERS.reminders.map((r) => ({
              ...r,
              is_completed: store.completed.has(r.id)
            }))
          }
        });
      }
      const done = /^\/api\/reminders\/(\d+)$/.exec(path);
      if (done && method === 'PUT') {
        store.completed.add(Number(done[1]));
        return route.fulfill({ json: { message: 'Reminder updated' } });
      }
      if (path === '/api/contacts') return route.fulfill({ json: RECENTLY_VIEWED });
      return route.fallback();
    }
  );
}
