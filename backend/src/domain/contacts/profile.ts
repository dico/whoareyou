// v2's person page: the person, the people and places around them, and which
// sections have something to show (docs/conventions.md, One place per thing: the page never guesses).
//
// Most people are acquaintances (colleagues, parents of the children's friends),
// so the page adapts: «Slik kjenner dere hverandre» for people outside the
// family, the family card only when there is family, no nagging about a
// missing birthday for acquaintances (that is the page's job to leave out).
import { db } from '../../db.js';
import type { ContactProfile, ProfileRelation, ProfileSections } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { giftFacts } from '../gifts/planning.ts';
import { SIX_WEEKS, dayOf, today } from '../gifts/insight.ts';
import { visiblePosts } from '../posts/access.ts';
import { requireMember, visibleContacts, type MemberCtx } from './access.ts';
import {
  addressesOf,
  fieldsOf,
  findContact,
  groupLinksOf,
  homesOf,
  householdOf,
  relationshipsOf
} from './detail.ts';
import { loadCircle, toIso } from './queries.ts';

/** The family a person usually lives with: the «Bor» shortcuts look at these. */
export const HOME_TYPES = [
  'spouse',
  'partner',
  'cohabitant',
  'boyfriend_girlfriend',
  'parent',
  'stepparent',
  'child',
  'stepchild'
];

/** How many posts the overview shows. */
export const RECENT_POSTS = 3;
/** Longest post text in the overview. */
export const POST_PREVIEW = 240;

type Facts = {
  family: boolean;
  isSelf: boolean;
  hasHowWeMet: boolean;
  groups: number;
  fields: number;
  familyRelations: number;
  posts: number;
  hasNotes: boolean;
  /** The family gives them gifts (domain/gifts/insight.ts). */
  givesGifts: boolean;
  /** Days until the nearest occasion to give them one, or null. */
  occasionDays: number | null;
  /** Gifts to or from them that the caller can see, and their open wishes. */
  hasGifts: boolean;
  hasWishes: boolean;
};

/** Which sections the person page shows. Pure, so the rules are tested on their own. */
export function sectionsFor(f: Facts): ProfileSections {
  return {
    how_we_know: !f.family && !f.isSelf && (f.hasHowWeMet || f.groups > 0),
    contact: f.fields > 0,
    family: f.familyRelations > 0,
    timeline: f.posts > 0,
    notes: f.hasNotes,
    // Gifts are not what most people are about: only when there are gifts or wishes, or an
    // occasion is near for someone the family gives to.
    gifts:
      f.hasGifts || f.hasWishes || (f.givesGifts && f.occasionDays !== null && f.occasionDays < SIX_WEEKS)
  };
}

/** Posts about or tagging the person that the caller can see: the newest few and the count. */
async function postsAbout(ctx: MemberCtx, contactId: number) {
  const about = (q: ReturnType<typeof db>) =>
    q
      .modify(visiblePosts(ctx))
      .where((w) => {
        w.where('posts.contact_id', contactId).orWhereExists(
          db('post_contacts')
            .whereRaw('post_contacts.post_id = posts.id')
            .where('post_contacts.contact_id', contactId)
        );
      });
  const [recent, [{ n }]] = await Promise.all([
    about(db('posts'))
      .leftJoin('contacts as author', 'posts.author_contact_id', 'author.id')
      .select('posts.uuid', 'posts.body', 'posts.post_date', 'author.first_name as author')
      .orderBy('posts.post_date', 'desc')
      .limit(RECENT_POSTS) as Promise<
      { uuid: string; body: string | null; post_date: Date; author: string | null }[]
    >,
    about(db('posts')).count('posts.id as n') as unknown as Promise<[{ n: number }]>
  ]);
  return {
    count: Number(n),
    recent: recent.map((p) => ({
      uuid: p.uuid,
      body: cut(p.body ?? ''),
      post_date: toIso(p.post_date),
      author: p.author
    }))
  };
}

/** The person's pictures, the primary one (their avatar) first. */
async function photosOf(ctx: MemberCtx, contactId: number) {
  const rows = (await db('contact_photos')
    .where({ contact_id: contactId, tenant_id: ctx.tenantId })
    .orderBy([{ column: 'is_primary', order: 'desc' }, { column: 'sort_order' }, { column: 'id' }])
    .select('id', 'file_path', 'thumbnail_path', 'is_primary')) as {
    id: number;
    file_path: string;
    thumbnail_path: string | null;
    is_primary: number | boolean;
  }[];
  return rows.map((p) => ({
    id: p.id,
    file_path: p.file_path,
    thumbnail_path: p.thumbnail_path,
    is_primary: Boolean(p.is_primary)
  }));
}

/** Their labels: groups («Klassen») and interests («Dinosaurer»), by name. */
async function labelsOf(ctx: MemberCtx, contactId: number) {
  const rows = (await db('contact_labels')
    .join('labels', 'contact_labels.label_id', 'labels.id')
    .where('contact_labels.contact_id', contactId)
    .where('labels.tenant_id', ctx.tenantId)
    .orderBy('labels.name')
    .select('labels.id', 'labels.name', 'labels.color', 'labels.category')) as {
    id: number;
    name: string;
    color: string | null;
    category: string | null;
  }[];
  return rows.map((l) => ({
    id: l.id,
    name: l.name,
    color: l.color,
    category: l.category === 'interest' ? ('interest' as const) : ('group' as const)
  }));
}

type Visible = Map<string, { uuid: string; first_name: string; last_name: string | null }>;

/**
 * Life events that are theirs or that they are linked to, newest first (v1's GET /api/life-events
 * with contact_uuid). An event whose main person the caller cannot see is left out, and the
 * others in it are named only when the caller can see them.
 */
async function lifeEventsOf(ctx: MemberCtx, contactId: number, visible: Visible) {
  const rows = (await db('life_events')
    .join('life_event_types', 'life_events.event_type_id', 'life_event_types.id')
    .join('contacts', 'life_events.contact_id', 'contacts.id')
    .where('life_events.tenant_id', ctx.tenantId)
    .modify(visibleContacts(ctx))
    .where((w) => {
      w.where('life_events.contact_id', contactId).orWhereIn(
        'life_events.id',
        db('life_event_contacts').where('contact_id', contactId).select('life_event_id')
      );
    })
    .orderBy([
      { column: 'life_events.event_date', order: 'desc' },
      { column: 'life_events.id', order: 'desc' }
    ])
    .select(
      'life_events.id',
      'life_events.uuid',
      'life_events.event_date',
      'life_events.description',
      'life_events.remind_annually',
      'life_event_types.name as type',
      'life_event_types.icon',
      'life_event_types.color',
      'life_events.contact_id',
      'contacts.uuid as owner'
    )) as {
    id: number;
    uuid: string;
    event_date: Date | string;
    description: string | null;
    remind_annually: number | boolean;
    type: string;
    icon: string | null;
    color: string | null;
    contact_id: number;
    owner: string;
  }[];
  const linked = rows.length
    ? ((await db('life_event_contacts')
        .join('contacts', 'life_event_contacts.contact_id', 'contacts.id')
        .whereIn(
          'life_event_contacts.life_event_id',
          rows.map((r) => r.id)
        )
        .whereNot('life_event_contacts.contact_id', contactId)
        .select('life_event_contacts.life_event_id', 'contacts.uuid')) as { life_event_id: number; uuid: string }[])
    : [];
  return rows.map((r) => {
    const others = [
      ...(r.contact_id === contactId ? [] : [r.owner]),
      ...linked.filter((l) => l.life_event_id === r.id).map((l) => l.uuid)
    ];
    return {
      uuid: r.uuid,
      type: r.type,
      icon: r.icon,
      color: r.color,
      date: dayOf(r.event_date),
      description: r.description,
      remind_annually: Boolean(r.remind_annually),
      people: others.flatMap((uuid) => {
        const p = visible.get(uuid);
        return p ? [{ uuid: p.uuid, first_name: p.first_name, last_name: p.last_name }] : [];
      })
    };
  });
}

/**
 * Reminders about them that are not done, the next first; a yearly one's next date is this
 * year's or next. Birthday reminders are left out: the page shows the birthday itself.
 */
async function remindersOf(ctx: MemberCtx, contactId: number) {
  const rows = (await db('reminders')
    .where({ tenant_id: ctx.tenantId, contact_id: contactId, is_completed: false, is_birthday: false })
    .select('id', 'title', 'reminder_date', 'is_recurring', 'completed_year')) as {
    id: number;
    title: string;
    reminder_date: Date | string;
    is_recurring: number | boolean;
    completed_year: number | null;
  }[];
  const now = today();
  return rows
    .flatMap((r) => {
      const day = dayOf(r.reminder_date);
      let next = day;
      if (r.is_recurring) {
        next = `${now.slice(0, 4)}${day.slice(4)}`;
        if (next < now) next = `${Number(now.slice(0, 4)) + 1}${day.slice(4)}`;
      }
      // A yearly one ticked off for this occurrence is left out until the next.
      if (r.is_recurring && r.completed_year === Number(next.slice(0, 4))) return [];
      return [{ id: r.id, title: r.title, next_date: next, is_recurring: Boolean(r.is_recurring) }];
    })
    .sort((a, b) => a.next_date.localeCompare(b.next_date));
}

function cut(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > POST_PREVIEW ? `${flat.slice(0, POST_PREVIEW).trimEnd()}…` : flat;
}

/** GET /api/contacts/:uuid/profile */
export async function contactProfile(anyCtx: Ctx, uuid: string): Promise<{ id: number; body: ContactProfile }> {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, uuid);
  const [circle, fields, addresses, groups, relationships, posts, photos, gifts, labels, reminders] =
    await Promise.all([
      loadCircle(ctx),
      fieldsOf(ctx, contact.id),
      addressesOf(ctx, contact.id),
      groupLinksOf(ctx, contact.id),
      relationshipsOf(ctx, contact.id),
      postsAbout(ctx, contact.id),
      photosOf(ctx, contact.id),
      giftFacts(ctx, contact),
      labelsOf(ctx, contact.id),
      remindersOf(ctx, contact.id)
    ]);
  const household = await householdOf(ctx, contact.id, addresses);

  // Birth year and death for the people around them, from what the caller can see.
  const byUuid = new Map(circle.contacts.map((c) => [c.uuid, c]));
  const lifeEvents = await lifeEventsOf(ctx, contact.id, byUuid as unknown as Visible);
  const relations: ProfileRelation[] = relationships.map((r) => {
    const other = byUuid.get(String(r.uuid));
    return {
      relationship_id: Number(r.relationship_id),
      type: String(r.relationship),
      category: String(r.category),
      stored: {
        a: r.is_inverse ? String(r.uuid) : contact.uuid,
        b: r.is_inverse ? contact.uuid : String(r.uuid),
        type: String(r.stored_type)
      },
      mine: Number(r.mine) === 1,
      person: {
        uuid: String(r.uuid),
        first_name: String(r.first_name),
        last_name: (r.last_name as string | null) ?? null,
        avatar: (r.avatar as string | null) ?? null,
        birth_year: other?.birth_year ?? null,
        deceased: Boolean(other?.deceased_date)
      }
    };
  });

  const near = relations.filter((r) => HOME_TYPES.includes(r.type) && !r.person.deceased);
  const homes = await homesOf(
    ctx,
    near.map((r) => r.person.uuid)
  );
  const familyHomes = near.map((r) => {
    const home = homes.get(r.person.uuid);
    return {
      uuid: r.person.uuid,
      first_name: r.person.first_name,
      type: r.type,
      address: home
        ? {
            address_id: Number(home.address_id),
            street: (home.street as string | null) ?? null,
            postal_code: (home.postal_code as string | null) ?? null,
            city: (home.city as string | null) ?? null
          }
        : null
    };
  });

  const isSelf = circle.selfId === contact.id;
  const family = circle.closeness.family.has(contact.id) && !isSelf;
  const sections = sectionsFor({
    family,
    isSelf,
    hasHowWeMet: Boolean(contact.how_we_met?.trim()),
    groups: groups.length,
    fields: fields.length,
    familyRelations: relations.filter((r) => r.category === 'family').length,
    posts: posts.count,
    hasNotes: Boolean(contact.notes?.trim()),
    givesGifts: gifts.givesGifts,
    occasionDays: gifts.occasion?.days ?? null,
    hasGifts: gifts.gifts > 0,
    hasWishes: gifts.wishes > 0
  });

  const body = {
    person: {
      uuid: contact.uuid,
      first_name: contact.first_name,
      last_name: contact.last_name,
      nickname: contact.nickname,
      avatar: circle.people.get(contact.id)?.avatar ?? null,
      birth_day: contact.birth_day,
      birth_month: contact.birth_month,
      birth_year: contact.birth_year,
      deceased_date: contact.deceased_date && toIso(contact.deceased_date),
      how_we_met: contact.how_we_met,
      notes: contact.notes,
      is_favorite: Boolean(contact.is_favorite),
      is_sensitive: Boolean(contact.is_sensitive),
      visibility: contact.visibility,
      is_self: isSelf,
      family,
      followed: circle.closeness.followed.has(contact.id),
      context: circle.contextOf(contact.id),
      mine: contact.created_by === ctx.userId
    },
    fields,
    addresses,
    groups,
    relations,
    household: household.map((h: Record<string, unknown>) => ({
      uuid: String(h.uuid),
      first_name: String(h.first_name),
      last_name: (h.last_name as string | null) ?? null,
      avatar: (h.avatar as string | null) ?? null,
      address_id: Number(h.address_id)
    })),
    family_homes: familyHomes,
    recent_posts: posts.recent,
    counts: { posts: posts.count, photos: photos.length },
    sections,
    photos,
    labels,
    life_events: lifeEvents,
    reminders
  };
  return { id: contact.id, body: body as unknown as ContactProfile };
}
