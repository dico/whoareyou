// v2's gift screens: the plan for an occasion, a person's history, and the
// facts the person page needs to decide whether to show the gift card. The
// rules themselves are in insight.ts; this file loads what they need.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type {
  EarlierRecipient,
  EarlierRecipients,
  GiftCard,
  GiftFamilyPerson,
  GiftHistory,
  GiftHonoree,
  GiftOccasion,
  GiftParticipant,
  GiftPlanning,
  GiftStatus,
  HistoryGroup,
  HistoryWish,
  NearOccasion,
  PastOccasion,
  PlanPerson,
  PlanRecipient,
  PlanStep,
  RecipientMember,
  ShoppingList
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { requireMember, visibleContacts, type MemberCtx } from '../contacts/access.ts';
import { findContact, type ContactRow } from '../contacts/detail.ts';
import { avatarColumn, loadCircle } from '../contacts/queries.ts';
import {
  familyContactIds,
  isRevealed,
  secretWishIds,
  selfContactId,
  surpriseSubject,
  visibleOrders
} from './access.ts';
import { giftNotes } from './notes.ts';
import {
  dayOf,
  givesGiftsTo,
  nearestOccasion,
  planState,
  repeatedWord,
  similarGift,
  today,
  type GiftFact
} from './insight.ts';
import { honoreesOf, participantsOf, peopleOf, publicHonoree, type Honoree, type People } from './queries.ts';
import { contactKey, groupKey, rowFor, virtualKey, type ListRow } from './recipients.ts';

// ── Loading gifts ───────────────────────────────────────────────────────────

type EventRow = {
  id: number;
  uuid: string;
  name: string;
  event_type: GiftOccasion['event_type'];
  event_date: Date | string | null;
  directions: GiftOccasion['directions'];
  budget: string | null;
};

type OrderRow = {
  id: number;
  uuid: string;
  title: string;
  status: GiftStatus;
  order_type: 'outgoing' | 'incoming';
  price: string | null;
  notes: string | null;
  visibility: GiftCard['visibility'];
  created_at: Date | string;
  event_id: number | null;
  product_uuid: string | null;
  image: string | null;
  recipient_id: number | null;
  giver_name: string | null;
  photo: string | null;
  product_url: string | null;
  product_price: string | null;
  product_name: string | null;
  product_amount: number | boolean | null;
};

/** A gift with its people and where it belongs. */
type Gift = OrderRow & { people: People; fromWish: boolean; date: string; event: EventRow | null };

const ORDER_COLUMNS = [
  'gift_orders.id',
  'gift_orders.uuid',
  'gift_orders.title',
  'gift_orders.status',
  'gift_orders.order_type',
  'gift_orders.price',
  'gift_orders.notes',
  'gift_orders.visibility',
  'gift_orders.created_at',
  'gift_orders.event_id',
  'gift_orders.recipient_id',
  'gift_orders.giver_name',
  'gift_orders.image_url as photo',
  'gift_products.uuid as product_uuid',
  'gift_products.image_url as image',
  'gift_products.url as product_url',
  'gift_products.default_price as product_price',
  'gift_products.name as product_name',
  'gift_products.is_amount as product_amount'
];

/**
 * What a gift cost: its own price, else its product's. An amount (money, a gift card) has only
 * its own: the product's price is not what this one was.
 */
const priceOfGift = (g: OrderRow) => (g.product_amount ? g.price : (g.price ?? g.product_price));

/** Imports wrote this when they had no name: not a title. */
const NO_TITLE = /^(unknown gift|ukjent gave)$/i;

/** The gift's name: its title, else its product's name, else the first line of its note; '' if none. */
function titleOf(g: Pick<OrderRow, 'title' | 'notes' | 'product_name'>): string {
  const title = (g.title ?? '').trim();
  if (title && !NO_TITLE.test(title)) return title;
  const product = (g.product_name ?? '').trim();
  if (product && !NO_TITLE.test(product)) return product;
  return (g.notes ?? '').trim().split('\n')[0]?.slice(0, 80) ?? '';
}

/** Every occasion in the family, latest first (undated last). */
async function loadEvents(ctx: MemberCtx): Promise<EventRow[]> {
  return (await db('gift_events')
    .where('tenant_id', ctx.tenantId)
    .select('id', 'uuid', 'name', 'event_type', 'event_date', 'directions', 'budget')
    .orderByRaw('event_date IS NULL, event_date DESC, id DESC')) as EventRow[];
}

/** Visible gifts that `narrow` picks, with their people, occasion and wish. */
async function loadGifts(
  ctx: MemberCtx,
  events: ReadonlyMap<number, EventRow>,
  narrow: (q: Knex.QueryBuilder) => void
): Promise<Gift[]> {
  const selfId = await selfContactId(ctx);
  const query = db('gift_orders')
    .modify(visibleOrders(ctx, selfId))
    .leftJoin('gift_products', 'gift_orders.product_id', 'gift_products.id')
    .whereNot('gift_orders.status', 'cancelled')
    .select(ORDER_COLUMNS)
    .orderBy('gift_orders.created_at', 'desc');
  narrow(query);
  const rows = (await query) as OrderRow[];
  const ids = rows.map((r) => r.id);
  const [people, chosen] = await Promise.all([
    participantsOf(ids),
    ids.length
      ? (db('gift_wishlist_items').whereIn('fulfilled_by_order_id', ids).pluck('fulfilled_by_order_id') as Promise<
          number[]
        >)
      : []
  ]);
  const fromWish = new Set(chosen);
  return rows.map((r) => {
    const event = (r.event_id !== null && events.get(r.event_id)) || null;
    return {
      ...r,
      people: peopleOf(people, r.id),
      fromWish: fromWish.has(r.id),
      event,
      date: dayOf(event?.event_date ?? r.created_at)
    };
  });
}

/** «xxl.no» from a shop's link. */
function shopOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

function toCard(g: Gift, family: ReadonlySet<number>): GiftCard {
  return {
    uuid: g.uuid,
    title: titleOf(g),
    status: g.status,
    order_type: g.order_type,
    price: priceOfGift(g),
    image: g.photo ?? g.image,
    product_uuid: g.product_uuid,
    amount: Boolean(g.product_amount),
    event_uuid: g.event?.uuid ?? null,
    from_wishlist: g.fromWish,
    ours: g.order_type === 'outgoing' || g.people.giverIds.some((id) => family.has(id)),
    notes: g.notes,
    visibility: g.visibility,
    giver_name: g.giver_name,
    shop: shopOf(g.product_url),
    givers: g.people.givers,
    recipients: g.people.recipients
  };
}

function toOccasion(e: EventRow, honorees: ReadonlyMap<number, Honoree[]>): GiftOccasion {
  return {
    uuid: e.uuid,
    name: e.name,
    event_type: e.event_type,
    date: e.event_date === null ? null : dayOf(e.event_date),
    directions: e.directions || 'both',
    honorees: (honorees.get(e.id) ?? []).map(publicHonoree),
    budget: e.budget
  };
}

/** Open wishes (not fulfilled, not chosen) per contact. */
async function openWishes(ctx: MemberCtx, contactIds: readonly number[]): Promise<Map<number, number>> {
  if (!contactIds.length) return new Map();
  const rows = (await db('gift_wishlist_items')
    .join('gift_wishlists', 'gift_wishlist_items.wishlist_id', 'gift_wishlists.id')
    .where('gift_wishlists.tenant_id', ctx.tenantId)
    .whereIn('gift_wishlists.contact_id', contactIds)
    .where('gift_wishlist_items.is_fulfilled', false)
    .whereNull('gift_wishlist_items.fulfilled_by_order_id')
    .groupBy('gift_wishlists.contact_id')
    .select('gift_wishlists.contact_id as id', db.raw('COUNT(*) as n'))) as { id: number; n: number }[];
  const map = new Map(rows.map((r) => [r.id, Number(r.n)]));
  // Your own wishes chosen or bought as a surprise for you are still open, to you.
  const selfId = await selfContactId(ctx);
  if (selfId !== null && contactIds.includes(selfId)) {
    const secret = await secretWishIds(ctx, selfId);
    if (secret.size) map.set(selfId, (map.get(selfId) ?? 0) + secret.size);
  }
  return map;
}

const isReady = (s: GiftStatus) => s === 'purchased' || s === 'wrapped' || s === 'given';
const isPlanned = (g: Gift) => g.status !== 'given' && g.order_type === 'outgoing';

// ── The plan ────────────────────────────────────────────────────────────────

/**
 * GET /api/gifts/planning?event=<uuid>: who to give to at an occasion, what
 * they have, and what is left. The occasion is the next one when left out.
 *
 * Who is on the plan: the occasion's honorees, everyone with a gift from the
 * family at it, and, for an occasion about everyone (Christmas), everyone who
 * got one at the same occasion before.
 */
export async function giftPlanning(anyCtx: Ctx, eventUuid?: string): Promise<GiftPlanning> {
  const ctx = requireMember(anyCtx);
  const now = today();
  const [events, family] = await Promise.all([loadEvents(ctx), familyContactIds(ctx)]);
  const honorees = await honoreesOf(events.map((e) => e.id));
  const occasions = events.map((e) => toOccasion(e, honorees));

  let event: EventRow | undefined;
  if (eventUuid) {
    event = events.find((e) => e.uuid === eventUuid);
    if (!event) throw new NotFoundError('Event not found');
  } else {
    const upcoming = events.filter((e) => e.event_date !== null && dayOf(e.event_date) >= now);
    event = upcoming.at(-1) ?? events[0];
  }
  const empty = {
    people: [],
    received: [],
    totals: { people: 0, ready: 0, ideas: 0, missing: 0, spent: 0 },
    recipients: [],
    shared_ideas: [],
    previous: null,
    money: { budget: 0, spent: 0, planned: 0 }
  };
  if (!event) return { occasion: null, occasions, ...empty, family: await familyPeople(ctx) };
  const occasion = occasions[events.indexOf(event)] ?? null;
  const date = occasion?.date ?? now;
  const honoreeIds = (honorees.get(event.id) ?? []).map((h) => h.id);

  // The same kind of occasion before this one: last Christmas.
  const before = events.find(
    (e) => e !== event && e.event_type === event.event_type && e.event_date !== null && dayOf(e.event_date) < date
  );
  const byId = new Map(events.map((e) => [e.id, e]));
  const eventIds = [event.id, ...(before && !honoreeIds.length ? [before.id] : [])];
  const gifts = await loadGifts(ctx, byId, (q) =>
    q.where((w) =>
      w
        .whereIn('gift_orders.event_id', eventIds)
        // Loose ideas: not tied to an occasion yet.
        .orWhere((loose) =>
          loose
            .whereNull('gift_orders.event_id')
            .where('gift_orders.order_type', 'outgoing')
            .whereIn('gift_orders.status', ['idea', 'planned', 'reserved'])
        )
    )
  );
  const here = gifts.filter((g) => g.event_id === event.id);
  const outgoingHere = here.filter((g) => g.order_type === 'outgoing');

  const candidateIds = [
    ...new Set([
      ...honoreeIds,
      ...outgoingHere.flatMap((g) => g.people.recipientIds),
      ...gifts
        .filter((g) => before && g.event_id === before.id && g.order_type === 'outgoing')
        .flatMap((g) => g.people.recipientIds)
    ])
  ];
  // You are not on the plan of an occasion that is not over (the surprise rule).
  const selfId = await selfContactId(ctx);
  const hideSelf = selfId !== null && !isRevealed(event.event_date);
  const visible = candidateIds.length
    ? ((await db('contacts')
        .modify(visibleContacts(ctx))
        .whereIn('contacts.id', candidateIds)
        .modify((q) => {
          if (hideSelf) q.whereNot('contacts.id', selfId);
        })
        .select('contacts.id', 'contacts.uuid', 'contacts.first_name', 'contacts.last_name', avatarColumn())
        .orderBy(['contacts.first_name', 'contacts.last_name'])) as (GiftHonoree & { id: number })[])
    : [];
  const [wishes, lastGifts] = await Promise.all([
    openWishes(
      ctx,
      visible.map((p) => p.id)
    ),
    lastGiven(ctx, byId, event, date, visible.map((p) => p.id))
  ]);

  const people: PlanPerson[] = visible.map(({ id, ...person }) => {
    const mine = gifts.filter(
      (g) =>
        g.people.recipientIds.includes(id) &&
        g.order_type === 'outgoing' &&
        (g.event_id === event.id || (g.event_id === null && !isReady(g.status)))
    );
    const last = lastGifts.get(id);
    return {
      person,
      state: planState(mine),
      gifts: mine.map((g) => toCard(g, family)),
      last: last ? { title: last.title, date: last.date } : null,
      wishes: wishes.get(id) ?? 0
    };
  });

  const count = (state: PlanPerson['state']) => people.filter((p) => p.state === state).length;
  const loose = gifts.filter((g) => g.event_id === null && g.order_type === 'outgoing');
  const familyList = await familyPeople(ctx);
  const [list, bank] = await Promise.all([
    planRecipients(ctx, event, date, byId, outgoingHere, loose, family, familyList, {
      honorees: (honorees.get(event.id) ?? []).map((h) => ({ id: h.id, uuid: h.uuid })),
      upcoming: date >= now
    }),
    ideaBank(ctx, byId, sameKind(event, events, honorees), event.event_type === 'christmas')
  ]);
  return {
    occasion,
    occasions,
    people,
    received: here.filter((g) => g.order_type === 'incoming').map((g) => toCard(g, family)),
    totals: {
      people: people.length,
      ready: count('ready'),
      ideas: count('idea'),
      missing: count('missing'),
      spent: outgoingHere.filter((g) => isReady(g.status)).reduce((sum, g) => sum + Number(g.price ?? 0), 0)
    },
    recipients: list.recipients,
    shared_ideas: bank.map((g) => toCard(g, family)),
    family: familyList,
    previous: before ? (occasions[events.indexOf(before)] ?? null) : null,
    money: {
      budget: list.recipients.reduce((sum, r) => sum + Number(r.budget ?? 0), 0),
      spent: list.recipients.reduce((sum, r) => sum + r.spent, 0),
      planned: list.recipients.reduce((sum, r) => sum + r.planned, 0)
    }
  };
}

/**
 * «Idéer uten mottaker»: ideas for no one yet (found in a shop), kept from year to year until
 * someone deletes them. Every occasion's plan shows them all, with an occasion or without one
 * (new ones have none), newest first. «Gi til …» copies one to a recipient, so it stays. Only
 * ideas: an old gift whose recipient is gone is not one. A private idea is its maker's alone
 * (visibleOrders).
 */
/**
 * The occasions whose suggestions show at `event`: itself and the others of the same kind, so
 * they go on from year to year (Julen 2025's to Julen 2026; a birthday's to the same person's
 * next one). The owner's decision (11 and 20 Dec): suggestions belong to an occasion, and
 * Christmas ideas do not show on Teo's birthday.
 */
export function sameKind(
  event: Pick<EventRow, 'id' | 'event_type'>,
  events: readonly Pick<EventRow, 'id' | 'event_type'>[],
  honorees: ReadonlyMap<number, readonly { id: number }[]>
): number[] {
  const mine = new Set((honorees.get(event.id) ?? []).map((h) => h.id));
  return events
    .filter(
      (e) =>
        e.id === event.id ||
        (e.event_type === event.event_type &&
          (event.event_type === 'christmas' || (honorees.get(e.id) ?? []).some((h) => mine.has(h.id))))
    )
    .map((e) => e.id);
}

/**
 * The suggestions at an occasion: outgoing ideas for no one, made at it or at one of the same
 * kind (`kin`, sameKind). Ideas from before they had an occasion show at Christmas.
 */
async function ideaBank(
  ctx: MemberCtx,
  byId: ReadonlyMap<number, EventRow>,
  kin: readonly number[],
  christmas: boolean
): Promise<Gift[]> {
  return loadGifts(ctx, byId, (q) =>
    q
      .where('gift_orders.order_type', 'outgoing')
      .where('gift_orders.status', 'idea')
      .whereNull('gift_orders.recipient_id')
      .whereNotExists(
        db('gift_order_participants as for_whom')
          .whereRaw('for_whom.order_id = gift_orders.id')
          .whereNot('for_whom.role', 'giver')
      )
      .where((w) => {
        w.whereIn('gift_orders.event_id', kin);
        if (christmas) w.orWhereNull('gift_orders.event_id');
      })
  );
}

// ── The list (draft 03c) ────────────────────────────────────────────────────

/**
 * The steps of a gift on the plan, in order. «Brukt» counts from «Bestilt» (reserved), and
 * «planlagt» is what «Skal kjøpes» (planned) will cost; an «Idé» counts in neither (the owner,
 * 12 Dec: ideas made the row's sum wrong).
 */
const STEPS = ['idea', 'planned', 'reserved', 'purchased', 'wrapped', 'given'] as const satisfies readonly GiftStatus[];
const stepOf = (status: GiftStatus) => Math.max(0, (STEPS as readonly string[]).indexOf(status));
/** Ordered or further on: counts in «Brukt». */
const isBought = (status: GiftStatus) => stepOf(status) >= stepOf('reserved');

const keysOf = (list: readonly GiftParticipant[]) =>
  list.map((p) => (p.type === 'contact' ? contactKey(p.uuid) : groupKey(p.uuid)));

const priceOf = (g: Gift) => Number(priceOfGift(g) ?? 0);

/**
 * GET /api/gifts/shopping: what is left to buy. The gifts at «Skal kjøpes» that the family gives,
 * at every occasion and none, that the caller may see (so never a surprise for them). A gift
 * for someone in the household says who, so the app blurs it until «Vis».
 */
export async function shoppingList(anyCtx: Ctx): Promise<ShoppingList> {
  const ctx = requireMember(anyCtx);
  const [events, family, household] = await Promise.all([loadEvents(ctx), familyContactIds(ctx), familyPeople(ctx)]);
  const byId = new Map(events.map((e) => [e.id, e]));
  const gifts = await loadGifts(ctx, byId, (q) => q.where('gift_orders.status', 'planned'));
  const names = new Map(household.map((p) => [p.uuid, p.first_name]));
  return {
    gifts: gifts.flatMap((g) => {
      const card = toCard(g, family);
      if (!card.ours) return [];
      const member = card.recipients.find((p) => p.type === 'contact' && names.has(p.uuid));
      return [{ ...card, event_name: g.event?.name ?? null, hidden_from: member ? (names.get(member.uuid) ?? null) : null }];
    })
  };
}

/** The household: members with a login (adults) and those without (small children). */
async function familyPeople(ctx: MemberCtx): Promise<GiftFamilyPerson[]> {
  const rows = (await db('tenant_members')
    .join('users', 'users.id', 'tenant_members.user_id')
    .join('contacts', 'contacts.id', 'tenant_members.linked_contact_id')
    .where('tenant_members.tenant_id', ctx.tenantId)
    .whereNull('contacts.deleted_at')
    .where((q) => q.where('users.is_active', true).orWhereNull('users.email'))
    .select(
      'contacts.uuid',
      'contacts.first_name',
      'contacts.last_name',
      avatarColumn(),
      db.raw('users.email IS NOT NULL as adult')
    )
    .orderByRaw('users.email IS NULL, contacts.birth_year, contacts.first_name')) as (Omit<
    GiftFamilyPerson,
    'adult'
  > & { adult: number })[];
  return rows.map((r) => ({ ...r, adult: Boolean(r.adult) }));
}

type Draft = {
  key: string;
  row: { uuid: string; label: string | null; budget: string | null; comment: string | null } | null;
  refs: { type: 'contact' | 'company'; uuid: string }[];
  gifts: Gift[];
};

/**
 * Who is on the occasion's list, with their gifts and ideas: the rows of
 * gift_event_recipients in their order, then anyone who has a gift here without a row (from
 * v1, say). A row with the caller in it is left out, so the surprise holds. Gifts with no
 * recipient are not on it: the ideas among them are in the bank (ideaBank).
 */
async function planRecipients(
  ctx: MemberCtx,
  event: EventRow,
  date: string,
  events: ReadonlyMap<number, EventRow>,
  here: readonly Gift[],
  loose: readonly Gift[],
  family: ReadonlySet<number>,
  familyList: readonly GiftFamilyPerson[],
  /** The occasion's honorees (on the list without a row), and whether it is still to come. */
  extra: { honorees: readonly { id: number; uuid: string }[]; upcoming: boolean }
): Promise<{ recipients: PlanRecipient[] }> {
  const { selfId, groups: myGroups } = await surpriseSubject(ctx);
  // Until the occasion is over, a row with the caller in it is left out (the surprise rule).
  const secret = selfId !== null && !isRevealed(event.event_date);
  const rows = (await db('gift_event_recipients')
    .where({ event_id: event.id, tenant_id: ctx.tenantId })
    .select('id', 'uuid', 'label', 'budget', 'comment')
    .orderBy(['position', 'id'])) as {
    id: number;
    uuid: string;
    label: string | null;
    budget: string | null;
    comment: string | null;
  }[];
  const memberRows = rows.length
    ? ((await db('gift_event_recipient_members as m')
        .leftJoin('contacts', 'm.contact_id', 'contacts.id')
        .leftJoin('companies', 'm.company_id', 'companies.id')
        .whereIn('m.recipient_id', rows.map((r) => r.id))
        .select(
          'm.recipient_id',
          'm.contact_id',
          'm.company_id',
          'contacts.uuid as contact_uuid',
          'companies.uuid as company_uuid'
        )
        .orderBy(['m.recipient_id', 'm.position', 'm.id'])) as {
        recipient_id: number;
        contact_id: number | null;
        company_id: number | null;
        contact_uuid: string | null;
        company_uuid: string | null;
      }[])
    : [];
  const hidden = new Set(
    memberRows
      .filter((m) => secret && (m.contact_id === selfId || (m.company_id !== null && myGroups.has(m.company_id))))
      .map((m) => m.recipient_id)
  );
  const drafts = new Map<string, Draft>();
  const listRows: ListRow[] = [];
  for (const r of rows) {
    if (hidden.has(r.id)) continue;
    const refs = memberRows
      .filter((m) => m.recipient_id === r.id)
      .flatMap((m): Draft['refs'] =>
        m.contact_uuid
          ? [{ type: 'contact', uuid: m.contact_uuid }]
          : m.company_uuid
            ? [{ type: 'company', uuid: m.company_uuid }]
            : []
      );
    drafts.set(String(r.id), { key: r.uuid, row: r, refs, gifts: [] });
    listRows.push({ id: r.id, members: refs.map((m) => (m.type === 'contact' ? contactKey(m.uuid) : groupKey(m.uuid))) });
  }

  const virtual = new Map<string, Draft>();
  for (const g of here) {
    if (g.recipient_id !== null && hidden.has(g.recipient_id)) continue;
    const keys = keysOf(g.people.recipients);
    const id = rowFor({ recipient_id: g.recipient_id, recipientKeys: keys }, listRows);
    if (id !== null) {
      drafts.get(String(id))?.gifts.push(g);
    } else if (!keys.length) {
      // For no one: an idea in the bank (ideaBank), or an old gift whose recipient is gone.
      continue;
    } else {
      const key = virtualKey(keys);
      let draft = virtual.get(key);
      if (!draft) {
        draft = {
          key,
          row: null,
          refs: g.people.recipients.map((p) => ({ type: p.type, uuid: p.uuid })),
          gifts: []
        };
        virtual.set(key, draft);
      }
      draft.gifts.push(g);
    }
  }
  // The honorees (the birthday child) are on the list from the start.
  for (const { id: contactId, uuid } of extra.honorees) {
    const keys = [contactKey(uuid)];
    if (secret && contactId === selfId) continue;
    if (rowFor({ recipient_id: null, recipientKeys: keys }, listRows) !== null) continue;
    const key = virtualKey(keys);
    if (!virtual.has(key)) virtual.set(key, { key, row: null, refs: [{ type: 'contact', uuid }], gifts: [] });
  }
  // Loose ideas (no occasion yet) show with whoever they are for; on an occasion still to
  // come, someone with only a loose idea is on the list too (v1's ideas).
  for (const g of loose) {
    if (isReady(g.status)) continue;
    const keys = keysOf(g.people.recipients);
    if (!keys.length) continue;
    const id = rowFor({ recipient_id: null, recipientKeys: keys }, listRows);
    if (id !== null) {
      drafts.get(String(id))?.gifts.push(g);
      continue;
    }
    const key = virtualKey(keys);
    let draft = virtual.get(key);
    if (!draft && extra.upcoming) {
      draft = { key, row: null, refs: g.people.recipients.map((p) => ({ type: p.type, uuid: p.uuid })), gifts: [] };
      virtual.set(key, draft);
    }
    draft?.gifts.push(g);
  }
  const all = [...drafts.values(), ...virtual.values()];

  // The people and groups in them, as the caller may see them, with their notes.
  const contactUuids = [...new Set(all.flatMap((d) => d.refs.filter((m) => m.type === 'contact').map((m) => m.uuid)))];
  const groupUuids = [...new Set(all.flatMap((d) => d.refs.filter((m) => m.type === 'company').map((m) => m.uuid)))];
  const [contacts, groups, circle] = await Promise.all([
    contactUuids.length
      ? (db('contacts')
          .modify(visibleContacts(ctx))
          .whereIn('contacts.uuid', contactUuids)
          .select('contacts.id', 'contacts.uuid', 'contacts.first_name', 'contacts.last_name', avatarColumn()) as Promise<
          { id: number; uuid: string; first_name: string; last_name: string | null; avatar: string | null }[]
        >)
      : [],
    groupUuids.length
      ? (db('companies')
          .where('tenant_id', ctx.tenantId)
          .whereIn('uuid', groupUuids)
          .select('id', 'uuid', 'name', 'logo_path as avatar') as Promise<
          { id: number; uuid: string; name: string; avatar: string | null }[]
        >)
      : [],
    loadCircle(ctx)
  ]);
  const contactBy = new Map(contacts.map((c) => [c.uuid, c]));
  const groupBy = new Map(groups.map((g) => [g.uuid, g]));
  // Their gift notes (never the contact note, and not the caller's own).
  const notes = await giftNotes(ctx, contacts.map((c) => c.id), groups.map((g) => g.id), { selfId, groups: myGroups });
  const wishes = await openWishes(ctx, contacts.map((c) => c.id));
  // Everyone in the household, with or without a login: a child can read over your shoulder too.
  const household = new Set(familyList.map((p) => p.uuid));
  const past = await pastWith(ctx, events, event, date, contacts.map((c) => c.id), groups.map((g) => g.id));

  const recipients: PlanRecipient[] = [];
  for (const d of all) {
    const members: RecipientMember[] = d.refs.flatMap((m): RecipientMember[] => {
      if (m.type === 'contact') {
        const c = contactBy.get(m.uuid);
        return c ? [{ type: 'contact', uuid: c.uuid, first_name: c.first_name, last_name: c.last_name, avatar: c.avatar, notes: notes.contacts.get(c.id) ?? null }] : [];
      }
      const g = groupBy.get(m.uuid);
      return g ? [{ type: 'company', uuid: g.uuid, name: g.name, avatar: g.avatar, notes: notes.groups.get(g.id) ?? null }] : [];
    });
    // Someone only on gifts that the caller cannot see is not shown.
    if (!d.row && !members.length) continue;
    const keys = new Set(d.refs.map((m) => (m.type === 'contact' ? contactKey(m.uuid) : groupKey(m.uuid))));
    // Every gift on a row is planned for them (the owner's decision, 12 Dec): there is no
    // picking among ideas any more, so an old unpicked one counts like the rest. Oldest
    // first, so a new one lands at the bottom, by the field.
    const gifts = [...d.gifts].sort((a, b) => a.id - b.id);
    const status: PlanStep = gifts.length
      ? (STEPS[Math.min(...gifts.map((g) => stepOf(g.status)))] ?? 'idea')
      : 'none';
    const ids = members.flatMap((m) => (m.type === 'contact' ? [contactBy.get(m.uuid)?.id ?? 0] : []));
    const only = members.length === 1 && members[0]?.type === 'contact' ? contactBy.get(members[0].uuid) : undefined;
    const familyMember = members.find((m) => m.type === 'contact' && household.has(m.uuid));
    recipients.push({
      key: d.key,
      uuid: d.row?.uuid ?? null,
      label: d.row?.label ?? null,
      members,
      context: only ? circle.contextOf(only.id) : null,
      budget: d.row?.budget ?? null,
      comment: d.row?.comment ?? null,
      gifts: gifts.map((g) => toCard(g, family)),
      status,
      spent: gifts.filter((g) => isBought(g.status) && g.event_id === event.id).reduce((s, g) => s + priceOf(g), 0),
      planned: gifts.filter((g) => g.status === 'planned').reduce((s, g) => s + priceOf(g), 0),
      wishes: ids.reduce((s, id) => s + (wishes.get(id) ?? 0), 0),
      hidden_from: familyMember?.type === 'contact' ? familyMember.first_name : null,
      past: past(keys)
    });
  }
  return { recipients };
}

/**
 * Earlier occasions with these people and groups: what the family gave them and what they
 * gave the family. Answers a function that picks one recipient's, the latest four.
 */
async function pastWith(
  ctx: MemberCtx,
  events: ReadonlyMap<number, EventRow>,
  event: EventRow,
  date: string,
  contactIds: readonly number[],
  groupIds: readonly number[]
): Promise<(keys: ReadonlySet<string>) => PastOccasion[]> {
  if (!contactIds.length && !groupIds.length) return () => [];
  const gifts = await loadGifts(ctx, events, (q) =>
    q
      .join('gift_events as kind', 'gift_orders.event_id', 'kind.id')
      .whereNot('kind.id', event.id)
      .where('kind.event_date', '<', date)
      .where((w) => w.where('gift_orders.order_type', 'incoming').orWhere('gift_orders.status', 'given'))
      .whereExists(
        db('gift_order_participants as on_it')
          .select(db.raw('1'))
          .whereRaw('on_it.order_id = gift_orders.id')
          .where((w) => {
            if (contactIds.length) w.whereIn('on_it.contact_id', contactIds);
            if (groupIds.length) w.orWhereIn('on_it.company_id', groupIds);
          })
      )
  );
  return (keys) => {
    const byEvent = new Map<number, PastOccasion & { sort: string }>();
    const entry = (g: Gift) => {
      const e = g.event;
      if (!e) return null;
      let o = byEvent.get(e.id);
      if (!o) {
        o = { name: e.name, date: e.event_date === null ? null : dayOf(e.event_date), gave: [], got: [], sort: g.date };
        byEvent.set(e.id, o);
      }
      return o;
    };
    for (const g of gifts) {
      if (g.order_type === 'outgoing' && keysOf(g.people.recipients).some((k) => keys.has(k))) {
        entry(g)?.gave.push({
          title: titleOf(g),
          price: priceOfGift(g),
          product_uuid: g.product_uuid,
          amount: Boolean(g.product_amount)
        });
      } else if (g.order_type === 'incoming' && keysOf(g.people.givers).some((k) => keys.has(k))) {
        entry(g)?.got.push({
          title: titleOf(g),
          price: priceOfGift(g),
          to: g.people.recipients.map(participantFirstName),
          product_uuid: g.product_uuid,
          amount: Boolean(g.product_amount)
        });
      }
    }
    return [...byEvent.values()]
      .sort((a, b) => (a.sort < b.sort ? 1 : a.sort > b.sort ? -1 : 0))
      .slice(0, 4)
      .map((o) => ({ name: o.name, date: o.date, gave: o.gave, got: o.got }));
  };
}

const participantFirstName = (p: GiftParticipant) => (p.type === 'contact' ? p.first_name : p.name);

/** The last gift the family gave each person at the same kind of occasion, before `date`. */
async function lastGiven(
  ctx: MemberCtx,
  events: ReadonlyMap<number, EventRow>,
  event: EventRow,
  date: string,
  contactIds: readonly number[]
): Promise<Map<number, Gift>> {
  const map = new Map<number, Gift>();
  if (!contactIds.length) return map;
  const gifts = await loadGifts(ctx, events, (q) =>
    q
      .join('gift_events as kind', 'gift_orders.event_id', 'kind.id')
      .where('kind.event_type', event.event_type)
      .whereNot('kind.id', event.id)
      .where('kind.event_date', '<', date)
      .where('gift_orders.order_type', 'outgoing')
      .where('gift_orders.status', 'given')
      .whereExists(
        db('gift_order_participants as r')
          .select(db.raw('1'))
          .whereRaw('r.order_id = gift_orders.id')
          .where('r.role', 'recipient')
          .whereIn('r.contact_id', contactIds)
      )
  );
  gifts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  for (const g of gifts) {
    for (const id of g.people.recipientIds) if (!map.has(id)) map.set(id, g);
  }
  return map;
}

// ── A person's history ──────────────────────────────────────────────────────

/** Visible gifts with this person on them, giving or getting. */
function giftsWith(ctx: MemberCtx, events: ReadonlyMap<number, EventRow>, contactId: number) {
  return loadGifts(ctx, events, (q) =>
    q.whereExists(
      db('gift_order_participants as on_it')
        .select(db.raw('1'))
        .whereRaw('on_it.order_id = gift_orders.id')
        .where('on_it.contact_id', contactId)
    )
  );
}

/** Whether a gift is history (given, or got by the family) rather than a plan. */
const isHistory = (g: Gift) => g.status === 'given' || g.order_type === 'incoming';

function groupByOccasion(gifts: readonly Gift[], family: ReadonlySet<number>): HistoryGroup[] {
  const groups = new Map<string, HistoryGroup>();
  for (const g of gifts) {
    const key = g.event ? `e${g.event.id}` : `d${g.date}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        occasion: g.event ? { uuid: g.event.uuid, name: g.event.name, event_type: g.event.event_type } : null,
        date: g.date,
        gifts: []
      };
      groups.set(key, group);
    }
    group.gifts.push(toCard(g, family));
  }
  return [...groups.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** What the occasion rules need from someone's gifts and occasions. */
async function occasionFacts(ctx: MemberCtx, contact: ContactRow, gifts: readonly Gift[]) {
  const toThem = gifts.filter((g) => g.people.recipientIds.includes(contact.id) && g.order_type === 'outgoing');
  const facts: GiftFact[] = toThem.map((g) => ({ status: g.status, event_type: g.event?.event_type ?? null, date: g.date }));
  const honoured = (await db('gift_event_honorees')
    .join('gift_events', 'gift_event_honorees.event_id', 'gift_events.id')
    .where({ 'gift_event_honorees.contact_id': contact.id, 'gift_events.tenant_id': ctx.tenantId })
    .select('gift_events.name', 'gift_events.event_date')) as { name: string; event_date: Date | null }[];
  const events = [
    ...honoured.map((e) => ({ name: e.name, date: e.event_date && dayOf(e.event_date) })),
    ...toThem.filter((g) => g.event && isPlanned(g)).map((g) => ({ name: g.event?.name ?? '', date: g.date }))
  ];
  const birthday =
    contact.birth_month && contact.birth_day ? { month: contact.birth_month, day: contact.birth_day } : null;
  return { gifts: facts, birthday, events };
}

/**
 * For the person page (domain/contacts/profile.ts): whether the family gives
 * them gifts, how many days until the nearest occasion, and whether they have
 * gifts (that the caller can see) or open wishes at all.
 */
export async function giftFacts(
  ctx: MemberCtx,
  contact: ContactRow
): Promise<{ givesGifts: boolean; occasion: NearOccasion | null; gifts: number; wishes: number }> {
  const now = today();
  const events = new Map((await loadEvents(ctx)).map((e) => [e.id, e]));
  const gifts = await loadGifts(ctx, events, (q) =>
    q.where('gift_orders.order_type', 'outgoing').whereExists(
      db('gift_order_participants as r')
        .select(db.raw('1'))
        .whereRaw('r.order_id = gift_orders.id')
        .where({ 'r.role': 'recipient', 'r.contact_id': contact.id })
    )
  );
  const [facts, wishes] = await Promise.all([occasionFacts(ctx, contact, gifts), openWishes(ctx, [contact.id])]);
  return {
    givesGifts: givesGiftsTo(facts.gifts, now),
    occasion: nearestOccasion(now, facts),
    gifts: gifts.length,
    wishes: wishes.get(contact.id) ?? 0
  };
}

/** GET /api/gifts/history/:contactUuid: what they got and gave, from whom, and their wishes. */
export async function giftHistory(anyCtx: Ctx, contactUuid: string): Promise<GiftHistory> {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, contactUuid);
  const now = today();
  const [eventRows, family, circle] = await Promise.all([loadEvents(ctx), familyContactIds(ctx), loadCircle(ctx)]);
  const events = new Map(eventRows.map((e) => [e.id, e]));
  const gifts = await giftsWith(ctx, events, contact.id);

  const received = gifts.filter((g) => g.people.recipientIds.includes(contact.id) && isHistory(g));
  const given = gifts.filter((g) => g.people.giverIds.includes(contact.id) && isHistory(g));
  const planned = gifts.filter((g) => g.people.recipientIds.includes(contact.id) && isPlanned(g));

  // Your own wishes that are got as a surprise for you are still open, to you.
  const secretWishes = [...(await secretWishIds(ctx, await selfContactId(ctx)))];
  const wishRows = (await db('gift_wishlist_items')
    .join('gift_wishlists', 'gift_wishlist_items.wishlist_id', 'gift_wishlists.id')
    .leftJoin('gift_products', 'gift_wishlist_items.product_id', 'gift_products.id')
    .leftJoin('gift_orders as chosen', 'gift_wishlist_items.fulfilled_by_order_id', 'chosen.id')
    .where({ 'gift_wishlists.tenant_id': ctx.tenantId, 'gift_wishlists.contact_id': contact.id })
    .where((open) => {
      open.where('gift_wishlist_items.is_fulfilled', false);
      if (secretWishes.length) open.orWhereIn('gift_wishlist_items.id', secretWishes);
    })
    .select(
      'gift_wishlist_items.id',
      'gift_wishlists.uuid as wishlist_uuid',
      'gift_wishlist_items.title',
      'gift_wishlist_items.notes',
      'gift_wishlist_items.priority',
      'gift_products.image_url as image',
      'gift_products.uuid as product_uuid',
      'gift_products.default_price as price',
      'chosen.uuid as chosen'
    )
    .orderBy([
      { column: 'gift_wishlist_items.priority', order: 'desc' },
      { column: 'gift_wishlist_items.id' }
    ])) as Omit<HistoryWish, 'similar'>[];
  // A chosen gift the caller cannot see stays a secret.
  const seen = new Set(gifts.map((g) => g.uuid));
  const wishes: HistoryWish[] = wishRows.map((w) => {
    const like = similarGift(w.title, received);
    return {
      ...w,
      chosen: w.chosen && seen.has(w.chosen) ? w.chosen : null,
      similar: like ? { title: like.title, occasion: like.event?.name ?? null, date: like.date } : null
    };
  });

  const receivedGroups = groupByOccasion(received, family);
  const facts = await occasionFacts(ctx, contact, gifts);
  return {
    person: {
      uuid: contact.uuid,
      first_name: contact.first_name,
      last_name: contact.last_name,
      avatar: circle.people.get(contact.id)?.avatar ?? null,
      birth_day: contact.birth_day,
      birth_month: contact.birth_month,
      birth_year: contact.birth_year,
      context: circle.contextOf(contact.id)
    },
    received: receivedGroups,
    given: groupByOccasion(given, family),
    planned: planned.map((g) => toCard(g, family)),
    wishes,
    insight: {
      repeated: repeatedAtOccasions(receivedGroups),
      open_wishes: wishes.filter((w) => !w.chosen).length
    },
    count: received.length,
    since: receivedGroups.length ? Number(receivedGroups.at(-1)?.date.slice(0, 4)) : null,
    occasion: nearestOccasion(now, facts),
    note: (await giftNotes(ctx, [contact.id], [], await surpriseSubject(ctx))).contacts.get(contact.id) ?? null
  };
}

/** The longest run of a shared word in the family's gifts at Christmas, or else at birthdays. */
function repeatedAtOccasions(groups: readonly HistoryGroup[]) {
  let best: { word: string; times: number; event_type: GiftOccasion['event_type'] } | null = null;
  for (const type of ['christmas', 'birthday'] as const) {
    const titles = groups
      .filter((g) => g.occasion?.event_type === type)
      .map((g) => g.gifts.filter((x) => x.ours).map((x) => x.title))
      .filter((t) => t.length);
    const found = repeatedWord(titles);
    if (found && (!best || found.times > best.times)) best = { ...found, event_type: type };
  }
  return best;
}

/**
 * GET /api/gifts/planning/earlier?event=<uuid>: everyone the family gave a gift to in the
 * three years before the occasion (bought, wrapped or given; at an occasion or with none),
 * with what they got, latest first. For «Ta med fra tidligere år» (11 Dec 2026: last
 * Christmas alone was not enough, and gifts registered without an occasion never showed).
 */
export async function earlierRecipients(anyCtx: Ctx, eventUuid: string): Promise<EarlierRecipients> {
  const ctx = requireMember(anyCtx);
  const events = await loadEvents(ctx);
  const event = events.find((e) => e.uuid === eventUuid);
  if (!event) throw new NotFoundError('Event not found');
  const until = event.event_date === null ? today() : dayOf(event.event_date);
  const since = `${Number(until.slice(0, 4)) - 3}${until.slice(4)}`;
  const byId = new Map(events.map((e) => [e.id, e]));
  const gifts = (
    await loadGifts(ctx, byId, (q) =>
      q
        .where('gift_orders.order_type', 'outgoing')
        .whereIn('gift_orders.status', ['purchased', 'wrapped', 'given'])
        .where((w) => w.whereNull('gift_orders.event_id').orWhereNot('gift_orders.event_id', event.id))
    )
  ).filter((g) => g.date >= since && g.date < until && g.people.recipients.length);

  type Draft = { key: string; refs: Gift['people']['recipients']; gifts: Gift[]; last: string };
  const drafts = new Map<string, Draft>();
  for (const g of gifts) {
    const key = virtualKey(keysOf(g.people.recipients));
    const d = drafts.get(key) ?? { key, refs: g.people.recipients, gifts: [], last: '' };
    d.gifts.push(g);
    if (g.date > d.last) d.last = g.date;
    drafts.set(key, d);
  }
  if (!drafts.size) return { recipients: [] };

  const all = [...drafts.values()];
  const contactUuids = [...new Set(all.flatMap((d) => d.refs.flatMap((p) => (p.type === 'contact' ? [p.uuid] : []))))];
  const groupUuids = [...new Set(all.flatMap((d) => d.refs.flatMap((p) => (p.type === 'company' ? [p.uuid] : []))))];
  const [contacts, groups] = await Promise.all([
    contactUuids.length
      ? (db('contacts')
          .modify(visibleContacts(ctx))
          .whereIn('contacts.uuid', contactUuids)
          .select('contacts.uuid', 'contacts.first_name', 'contacts.last_name', avatarColumn()) as Promise<
          { uuid: string; first_name: string; last_name: string | null; avatar: string | null }[]
        >)
      : [],
    groupUuids.length
      ? (db('companies')
          .where('tenant_id', ctx.tenantId)
          .whereIn('uuid', groupUuids)
          .select('uuid', 'name', 'logo_path as avatar') as Promise<
          { uuid: string; name: string; avatar: string | null }[]
        >)
      : []
  ]);
  const contactBy = new Map(contacts.map((c) => [c.uuid, c]));
  const groupBy = new Map(groups.map((g) => [g.uuid, g]));

  // Their budget on the latest earlier list they were on (gift_event_recipients).
  const budgets = await earlierBudgets(ctx, events, event, since, until);

  const recipients: EarlierRecipient[] = [];
  for (const d of all.sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : b.gifts.length - a.gifts.length))) {
    const members: RecipientMember[] = d.refs.flatMap((p): RecipientMember[] => {
      if (p.type === 'contact') {
        const c = contactBy.get(p.uuid);
        return c ? [{ type: 'contact', ...c, notes: null }] : [];
      }
      const g = groupBy.get(p.uuid);
      return g ? [{ type: 'company', ...g, notes: null }] : [];
    });
    // Someone the caller cannot see is left out.
    if (members.length !== d.refs.length) continue;
    recipients.push({
      key: d.key,
      members,
      gave: [...d.gifts]
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
        .map((g) => ({ occasion: g.event?.name ?? null, date: g.date, title: titleOf(g) })),
      budget: budgets.get(d.key) ?? null
    });
  }
  return { recipients };
}

/** Each recipient's budget on the latest list (same window) that had one, by their key. */
async function earlierBudgets(
  ctx: MemberCtx,
  events: readonly EventRow[],
  event: EventRow,
  since: string,
  until: string
): Promise<Map<string, string>> {
  const ids = events
    .filter((e) => e.id !== event.id && e.event_date !== null && dayOf(e.event_date) >= since && dayOf(e.event_date) < until)
    .sort((a, b) => (dayOf(a.event_date!) < dayOf(b.event_date!) ? 1 : -1))
    .map((e) => e.id);
  if (!ids.length) return new Map();
  const rows = (await db('gift_event_recipients as r')
    .join('gift_event_recipient_members as m', 'm.recipient_id', 'r.id')
    .leftJoin('contacts', 'm.contact_id', 'contacts.id')
    .leftJoin('companies', 'm.company_id', 'companies.id')
    .where('r.tenant_id', ctx.tenantId)
    .whereIn('r.event_id', ids)
    .whereNotNull('r.budget')
    .select('r.id', 'r.event_id', 'r.budget', 'contacts.uuid as contact_uuid', 'companies.uuid as company_uuid')) as {
    id: number;
    event_id: number;
    budget: string;
    contact_uuid: string | null;
    company_uuid: string | null;
  }[];
  const byRow = new Map<number, { event: number; budget: string; keys: string[] }>();
  for (const r of rows) {
    const row = byRow.get(r.id) ?? { event: r.event_id, budget: r.budget, keys: [] };
    if (r.contact_uuid) row.keys.push(contactKey(r.contact_uuid));
    else if (r.company_uuid) row.keys.push(groupKey(r.company_uuid));
    byRow.set(r.id, row);
  }
  const out = new Map<string, string>();
  // Latest occasion first: the first budget found for a key wins.
  for (const id of ids) {
    for (const row of byRow.values()) {
      if (row.event !== id) continue;
      const key = virtualKey(row.keys);
      if (!out.has(key)) out.set(key, row.budget);
    }
  }
  return out;
}
