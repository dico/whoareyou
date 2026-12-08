// v2's gift screens: the plan for an occasion, a person's history, and the
// facts the person page needs to decide whether to show the gift card. The
// rules themselves are in insight.ts; this file loads what they need.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type {
  GiftCard,
  GiftHistory,
  GiftHonoree,
  GiftOccasion,
  GiftPlanning,
  GiftStatus,
  HistoryGroup,
  HistoryWish,
  NearOccasion,
  PlanPerson
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { requireMember, visibleContacts, type MemberCtx } from '../contacts/access.ts';
import { findContact, type ContactRow } from '../contacts/detail.ts';
import { avatarColumn, loadCircle } from '../contacts/queries.ts';
import { familyContactIds, selfContactId, visibleOrders } from './access.ts';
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
};

/** A gift with its people and where it belongs. */
type Gift = OrderRow & { people: People; chosen: boolean; date: string; event: EventRow | null };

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
  'gift_products.uuid as product_uuid',
  'gift_products.image_url as image'
];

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
      chosen: fromWish.has(r.id),
      event,
      date: dayOf(event?.event_date ?? r.created_at)
    };
  });
}

function toCard(g: Gift, family: ReadonlySet<number>): GiftCard {
  return {
    uuid: g.uuid,
    title: g.title,
    status: g.status,
    order_type: g.order_type,
    price: g.price,
    image: g.image,
    product_uuid: g.product_uuid,
    event_uuid: g.event?.uuid ?? null,
    from_wishlist: g.chosen,
    ours: g.order_type === 'outgoing' || g.people.giverIds.some((id) => family.has(id)),
    notes: g.notes,
    visibility: g.visibility,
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
  return new Map(rows.map((r) => [r.id, Number(r.n)]));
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
  const empty = { people: [], received: [], totals: { people: 0, ready: 0, ideas: 0, missing: 0, spent: 0 } };
  if (!event) return { occasion: null, occasions, ...empty };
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
            .whereIn('gift_orders.status', ['idea', 'reserved'])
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
  const visible = candidateIds.length
    ? ((await db('contacts')
        .modify(visibleContacts(ctx))
        .whereIn('contacts.id', candidateIds)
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
    }
  };
}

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

  const wishRows = (await db('gift_wishlist_items')
    .join('gift_wishlists', 'gift_wishlist_items.wishlist_id', 'gift_wishlists.id')
    .leftJoin('gift_products', 'gift_wishlist_items.product_id', 'gift_products.id')
    .leftJoin('gift_orders as chosen', 'gift_wishlist_items.fulfilled_by_order_id', 'chosen.id')
    .where({ 'gift_wishlists.tenant_id': ctx.tenantId, 'gift_wishlists.contact_id': contact.id })
    .where('gift_wishlist_items.is_fulfilled', false)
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
    occasion: nearestOccasion(now, facts)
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
