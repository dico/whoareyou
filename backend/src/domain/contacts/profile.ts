// v2's person page: the person, the people and places around them, and which
// sections have something to show (docs/v2-plan.md §5.1: the page never guesses).
//
// Most people are acquaintances (colleagues, parents of the children's friends),
// so the page adapts: «Slik kjenner dere hverandre» for people outside the
// family, the family card only when there is family, no nagging about a
// missing birthday for acquaintances (that is the page's job to leave out).
import { db } from '../../db.js';
import type { ContactProfile, ProfileRelation, ProfileSections } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { giftFacts } from '../gifts/planning.ts';
import { SIX_WEEKS } from '../gifts/insight.ts';
import { visiblePosts } from '../posts/access.ts';
import { requireMember, type MemberCtx } from './access.ts';
import {
  addressesOf,
  fieldsOf,
  findContact,
  groupLinksOf,
  householdOf,
  relationshipsOf
} from './detail.ts';
import { loadCircle, toIso } from './queries.ts';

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
};

/** Which sections the person page shows. Pure, so the rules are tested on their own. */
export function sectionsFor(f: Facts): ProfileSections {
  return {
    how_we_know: !f.family && !f.isSelf && (f.hasHowWeMet || f.groups > 0),
    contact: f.fields > 0,
    family: f.familyRelations > 0,
    timeline: f.posts > 0,
    notes: f.hasNotes,
    // Gifts are not what most people are about: only near an occasion, and only for people you give to.
    gifts: f.givesGifts && f.occasionDays !== null && f.occasionDays < SIX_WEEKS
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

function cut(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > POST_PREVIEW ? `${flat.slice(0, POST_PREVIEW).trimEnd()}…` : flat;
}

/** GET /api/contacts/:uuid/profile */
export async function contactProfile(anyCtx: Ctx, uuid: string): Promise<{ id: number; body: ContactProfile }> {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, uuid);
  const [circle, fields, addresses, groups, relationships, posts, photos, gifts] = await Promise.all([
    loadCircle(ctx),
    fieldsOf(ctx, contact.id),
    addressesOf(ctx, contact.id),
    groupLinksOf(ctx, contact.id),
    relationshipsOf(ctx, contact.id),
    postsAbout(ctx, contact.id),
    db('contact_photos').where({ contact_id: contact.id, tenant_id: ctx.tenantId }).count('id as n'),
    giftFacts(ctx, contact)
  ]);
  const household = await householdOf(ctx, contact.id, addresses);

  // Birth year and death for the people around them, from what the caller can see.
  const byUuid = new Map(circle.contacts.map((c) => [c.uuid, c]));
  const relations: ProfileRelation[] = relationships.map((r) => {
    const other = byUuid.get(String(r.uuid));
    return {
      relationship_id: Number(r.relationship_id),
      type: String(r.relationship),
      category: String(r.category),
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
    occasionDays: gifts.occasion?.days ?? null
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
      avatar: (h.avatar as string | null) ?? null
    })),
    recent_posts: posts.recent,
    counts: { posts: posts.count, photos: Number((photos[0] as { n: number } | undefined)?.n ?? 0) },
    sections
  };
  return { id: contact.id, body: body as unknown as ContactProfile };
}
