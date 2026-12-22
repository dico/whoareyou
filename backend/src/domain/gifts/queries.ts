// Reading gifts, occasions, products and wishlists, in the shapes v1's routes
// have always answered with (shared/contracts/src/gifts.ts). Writing goes
// through service.ts, the only writer of the gift tables (domain/ownership.ts).
import { db } from '../../db.js';
import type {
  GiftEventDetail,
  GiftEventSummary,
  GiftHonoree,
  GiftOrder,
  GiftParticipant,
  GiftProduct,
  GiftProductDetail,
  GiftProductLink,
  Wishlist,
  WishlistDetail,
  WishlistShareList,
  PortalWishlists
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { ForbiddenError, NotFoundError } from '../../platform/errors.ts';
import { requireMember, type MemberCtx } from '../contacts/access.ts';
import { avatarColumn } from '../contacts/queries.ts';
import { guestAccess, guestPeople } from '../portal/access.ts';
import { guestWishes, secretWishIds, selfContactId, visibleOrders, visibleProducts } from './access.ts';

// ── People on gifts and occasions ───────────────────────────────────────────

export type People = {
  givers: GiftParticipant[];
  recipients: GiftParticipant[];
  /** Contact ids, for the rules (who is family, who the gift is for). */
  giverIds: number[];
  recipientIds: number[];
};

const noPeople = (): People => ({ givers: [], recipients: [], giverIds: [], recipientIds: [] });

/** Givers and recipients of each gift, people first and then groups. */
export async function participantsOf(orderIds: readonly number[]): Promise<Map<number, People>> {
  const map = new Map<number, People>();
  if (!orderIds.length) return map;
  const [contacts, groups] = await Promise.all([
    db('gift_order_participants as p')
      .join('contacts', 'p.contact_id', 'contacts.id')
      .leftJoin('contact_photos', function () {
        this.on('contact_photos.contact_id', 'contacts.id').andOn('contact_photos.is_primary', db.raw('true'));
      })
      .whereIn('p.order_id', orderIds)
      .select(
        'p.order_id',
        'p.role',
        'contacts.id',
        'contacts.uuid',
        'contacts.first_name',
        'contacts.last_name',
        'contact_photos.thumbnail_path as avatar'
      ) as Promise<
      {
        order_id: number;
        role: string;
        id: number;
        uuid: string;
        first_name: string;
        last_name: string | null;
        avatar: string | null;
      }[]
    >,
    db('gift_order_participants as p')
      .join('companies', 'p.company_id', 'companies.id')
      .whereIn('p.order_id', orderIds)
      .select('p.order_id', 'p.role', 'companies.uuid', 'companies.name', 'companies.logo_path as avatar') as Promise<
      { order_id: number; role: string; uuid: string; name: string; avatar: string | null }[]
    >
  ]);
  const entry = (orderId: number) => {
    let people = map.get(orderId);
    if (!people) map.set(orderId, (people = noPeople()));
    return people;
  };
  for (const c of contacts) {
    const people = entry(c.order_id);
    const person: GiftParticipant = {
      type: 'contact',
      uuid: c.uuid,
      first_name: c.first_name,
      last_name: c.last_name,
      avatar: c.avatar
    };
    if (c.role === 'giver') {
      people.givers.push(person);
      people.giverIds.push(c.id);
    } else {
      people.recipients.push(person);
      people.recipientIds.push(c.id);
    }
  }
  for (const g of groups) {
    const people = entry(g.order_id);
    const group: GiftParticipant = { type: 'company', uuid: g.uuid, name: g.name, avatar: g.avatar };
    (g.role === 'giver' ? people.givers : people.recipients).push(group);
  }
  return map;
}

/** The people on each gift, or none. */
export function peopleOf(map: Map<number, People>, orderId: number): People {
  return map.get(orderId) ?? noPeople();
}

export type Honoree = GiftHonoree & { id: number };

/** Who each occasion is about, in the order they were picked. */
export async function honoreesOf(eventIds: readonly number[]): Promise<Map<number, Honoree[]>> {
  const map = new Map<number, Honoree[]>();
  if (!eventIds.length) return map;
  const rows = (await db('gift_event_honorees as h')
    .join('contacts', 'h.contact_id', 'contacts.id')
    .leftJoin('contact_photos', function () {
      this.on('contact_photos.contact_id', 'contacts.id').andOn('contact_photos.is_primary', db.raw('true'));
    })
    .whereIn('h.event_id', eventIds)
    .select(
      'h.event_id',
      'contacts.id',
      'contacts.uuid',
      'contacts.first_name',
      'contacts.last_name',
      'contact_photos.thumbnail_path as avatar'
    )
    .orderBy(['h.event_id', 'h.position', 'contacts.first_name'])) as (Honoree & { event_id: number })[];
  for (const { event_id, ...h } of rows) {
    const list = map.get(event_id) ?? [];
    map.set(event_id, list);
    list.push(h);
  }
  return map;
}

/** An honoree as the API sends them (without the id). */
export function publicHonoree({ uuid, first_name, last_name, avatar }: Honoree): GiftHonoree {
  return { uuid, first_name, last_name, avatar };
}

// ── Finding one thing, or 404 ───────────────────────────────────────────────

type Row = { id: number; uuid: string } & Record<string, unknown>;

/** A product the caller may see (not one only a surprise for them uses), or 404. */
export async function findProduct(ctx: MemberCtx, uuid: string): Promise<Row> {
  const row = (await db('gift_products')
    .modify(visibleProducts(ctx, await selfContactId(ctx)))
    .where('gift_products.uuid', uuid)
    .first()) as Row | undefined;
  if (!row) throw new NotFoundError('Product not found');
  return row;
}

export async function findEvent(ctx: MemberCtx, uuid: string): Promise<Row> {
  const row = (await db('gift_events').where({ uuid, tenant_id: ctx.tenantId }).first()) as Row | undefined;
  if (!row) throw new NotFoundError('Event not found');
  return row;
}

export async function findOrder(ctx: MemberCtx, uuid: string): Promise<Row> {
  const row = (await db('gift_orders').where({ uuid, tenant_id: ctx.tenantId }).first()) as Row | undefined;
  if (!row) throw new NotFoundError('Gift not found');
  return row;
}

export async function findWishlist(ctx: MemberCtx, uuid: string): Promise<Row & { contact_id: number }> {
  const row = (await db('gift_wishlists').where({ uuid, tenant_id: ctx.tenantId }).first()) as
    | (Row & { contact_id: number })
    | undefined;
  if (!row) throw new NotFoundError('Wishlist not found');
  return row;
}

// ── Products ────────────────────────────────────────────────────────────────

/**
 * GET /api/gifts/products?search&url&amount&limit. gift_count: the gifts (that you may see) that are it,
 * not the suggestions (outgoing with no recipient).
 * `url`: the products with this shop address, as their own or as one of their links (with or
 * without a trailing slash), so «Legg til fra nettbutikk» can say it is already there.
 */
export async function listProducts(
  anyCtx: Ctx,
  q: { search?: string; url?: string; amount?: string; limit?: string }
): Promise<{ products: GiftProduct[] }> {
  const ctx = requireMember(anyCtx);
  const limit = Math.min(Number.parseInt(q.limit ?? '') || 50, 200);
  const amounts = q.amount === '1';
  const selfId = await selfContactId(ctx);
  // The amounts are sorted by use below, so all of them are read before the limit applies
  const query = db('gift_products')
    .modify(visibleProducts(ctx, selfId))
    .select('id', 'uuid', 'name', 'description', 'url', 'image_url', 'default_price', 'currency_code', 'is_amount', 'created_at')
    .orderBy('name')
    .limit(amounts ? 200 : limit);
  if (q.search) query.where('name', 'like', `%${q.search}%`);
  // ?amount=1: the amounts only (money, gift cards), offered when a number is typed as a gift
  if (amounts) query.where('is_amount', true);
  if (q.url) {
    const bare = q.url.trim().replace(/\/+$/, '');
    const urls = [bare, `${bare}/`];
    query.where((w) =>
      w
        .whereIn('gift_products.url', urls)
        .orWhereExists((e) =>
          e
            .select(db.raw('1'))
            .from('gift_product_links')
            .whereRaw('gift_product_links.product_id = gift_products.id')
            .whereIn('gift_product_links.url', urls)
        )
    );
  }
  const rows = (await query) as (GiftProduct & { id: number })[];
  if (!rows.length) return { products: [] };
  const counts = (await db('gift_orders')
    .modify(visibleOrders(ctx, selfId))
    .whereIn(
      'gift_orders.product_id',
      rows.map((r) => r.id)
    )
    // A suggestion (outgoing, nobody to get it) is not a gift yet
    .where((w) =>
      w.where('gift_orders.order_type', 'incoming').orWhereExists((e) =>
        e
          .select(db.raw('1'))
          .from('gift_order_participants as r')
          .whereRaw('r.order_id = gift_orders.id')
          .where('r.role', 'recipient')
      )
    )
    .groupBy('gift_orders.product_id')
    .select('gift_orders.product_id')
    .count({ n: 'gift_orders.id' })) as { product_id: number; n: number | string }[];
  const byId = new Map(counts.map((c) => [c.product_id, Number(c.n)]));
  // The amounts the family gives most come first (Penger before thirty gift cards), then by name
  if (amounts) {
    rows.sort((a, b) => (byId.get(b.id) ?? 0) - (byId.get(a.id) ?? 0));
    rows.splice(limit);
  }
  // Without a price of its own: what the newest gift (that you may see) with a price cost, so a
  // new idea of it is not «pris?» (ProductSheet says the same: «Sist betalt 119 kr»). Not an
  // amount (money, a gift card): each gift has its own.
  const unpriced = rows.filter((r) => r.default_price === null && !r.is_amount).map((r) => r.id);
  const paid = unpriced.length
    ? ((await db('gift_orders')
        .modify(visibleOrders(ctx, selfId))
        .leftJoin('gift_events', 'gift_orders.event_id', 'gift_events.id')
        .whereIn('gift_orders.product_id', unpriced)
        .where('gift_orders.price', '>', 0)
        .orderByRaw(BY_OCCASION_DATE)
        .select('gift_orders.product_id', 'gift_orders.price')) as { product_id: number; price: string }[])
    : [];
  const lastPrice = new Map<number, string>();
  for (const o of paid) if (!lastPrice.has(o.product_id)) lastPrice.set(o.product_id, String(o.price));
  return {
    products: rows.map(({ id, ...p }) => ({
      ...p,
      is_amount: Boolean(p.is_amount),
      gift_count: byId.get(id) ?? 0,
      ...(lastPrice.has(id) ? { last_price: lastPrice.get(id) } : {})
    }))
  };
}

function linksOf(productId: number): Promise<GiftProductLink[]> {
  return db('gift_product_links')
    .where({ product_id: productId })
    .orderBy([{ column: 'position' }, { column: 'id' }])
    .select('id', 'store_name', 'url', 'price');
}

/** GET /api/gifts/products/:uuid/links */
export async function productLinks(anyCtx: Ctx, uuid: string): Promise<{ links: GiftProductLink[] }> {
  const ctx = requireMember(anyCtx);
  const product = await findProduct(ctx, uuid);
  return { links: await linksOf(product.id) };
}

// Newest first by when the gift belongs (its occasion's date), falling back to
// when it was registered. Imported history is registered long after the
// occasion, so created_at alone would put old Christmases on top.
export const BY_OCCASION_DATE =
  'COALESCE(gift_events.event_date, DATE(gift_orders.created_at)) DESC, gift_orders.created_at DESC';

/** GET /api/gifts/products/:uuid: the product, its links, the gifts and the wishes that use it. */
export async function productDetail(anyCtx: Ctx, uuid: string): Promise<GiftProductDetail> {
  const ctx = requireMember(anyCtx);
  const product = await findProduct(ctx, uuid);
  const selfId = await selfContactId(ctx);
  const orders = (await db('gift_orders')
    .modify(visibleOrders(ctx, selfId))
    .where('gift_orders.product_id', product.id)
    .leftJoin('gift_events', 'gift_orders.event_id', 'gift_events.id')
    .select(
      'gift_orders.id',
      'gift_orders.uuid',
      'gift_orders.title',
      'gift_orders.status',
      'gift_orders.order_type',
      'gift_orders.price',
      'gift_orders.notes',
      'gift_orders.visibility',
      'gift_orders.giver_name',
      'gift_orders.created_at',
      'gift_events.uuid as event_uuid',
      'gift_events.name as event_name',
      'gift_events.event_date'
    )
    .orderByRaw(BY_OCCASION_DATE)) as ({ id: number } & Record<string, unknown>)[];
  const people = await participantsOf(orders.map((o) => o.id));

  const [links, wishlistItems, secret] = await Promise.all([
    linksOf(product.id),
    db('gift_wishlist_items')
      .join('gift_wishlists', 'gift_wishlist_items.wishlist_id', 'gift_wishlists.id')
      .join('contacts', 'gift_wishlists.contact_id', 'contacts.id')
      .leftJoin('contact_photos', function () {
        this.on('contact_photos.contact_id', 'contacts.id').andOn('contact_photos.is_primary', db.raw('true'));
      })
      .where({ 'gift_wishlist_items.product_id': product.id, 'gift_wishlists.tenant_id': ctx.tenantId })
      .select(
        'gift_wishlist_items.id',
        'gift_wishlists.uuid as wishlist_uuid',
        'gift_wishlist_items.title',
        'gift_wishlist_items.notes',
        'gift_wishlist_items.is_fulfilled',
        'contacts.uuid as contact_uuid',
        'contacts.first_name',
        'contacts.last_name',
        'contact_photos.thumbnail_path as avatar'
      ) as Promise<({ id: number; is_fulfilled: unknown } & Record<string, unknown>)[]>,
    secretWishIds(ctx, selfId)
  ]);

  return {
    product: {
      uuid: product.uuid,
      name: product.name,
      description: product.description,
      url: product.url,
      image_url: product.image_url,
      default_price: product.default_price,
      currency_code: product.currency_code,
      is_amount: Boolean(product.is_amount)
    },
    links,
    orders: orders.map(({ id, ...o }) => {
      const { givers, recipients } = peopleOf(people, id);
      return { ...o, givers, recipients };
    }),
    // Your own wish shows as open while the gift for it is a surprise. The list and the id
    // open the wish from the product's panel.
    wishlist_items: wishlistItems.map((w) => (secret.has(w.id) ? { ...w, is_fulfilled: false } : w))
  } as GiftProductDetail;
}

// ── Occasions ───────────────────────────────────────────────────────────────

/** GET /api/gifts/events?year&type: newest first, with gift counts and honorees. */
export async function listEvents(
  anyCtx: Ctx,
  q: { year?: string; type?: string }
): Promise<{ events: GiftEventSummary[] }> {
  const ctx = requireMember(anyCtx);
  const query = db('gift_events')
    .where('gift_events.tenant_id', ctx.tenantId)
    .select(
      'gift_events.id',
      'gift_events.uuid',
      'gift_events.name',
      'gift_events.event_type',
      'gift_events.event_date',
      'gift_events.notes',
      'gift_events.directions',
      'gift_events.created_at'
    )
    .orderBy('gift_events.event_date', 'desc');
  if (q.year) query.whereRaw('YEAR(gift_events.event_date) = ?', [q.year]);
  if (q.type) query.where('gift_events.event_type', q.type);
  const events = (await query) as ({ id: number } & Record<string, unknown>)[];

  const ids = events.map((e) => e.id);
  // Only the gifts this member may see: the count alone would give away someone else's
  // private idea, or a surprise for the member.
  const selfId = ids.length ? await selfContactId(ctx) : null;
  const [counts, honorees] = await Promise.all([
    ids.length
      ? (db('gift_orders')
          .modify(visibleOrders(ctx, selfId))
          .whereIn('gift_orders.event_id', ids)
          .groupBy('gift_orders.event_id')
          .select('gift_orders.event_id', db.raw('COUNT(*) as gift_count')) as Promise<
          { event_id: number; gift_count: number }[]
        >)
      : [],
    honoreesOf(ids)
  ]);
  const countOf = new Map(counts.map((c) => [c.event_id, Number(c.gift_count)]));

  return {
    events: events.map(({ id, ...e }) => {
      const list = (honorees.get(id) ?? []).map(publicHonoree);
      const first = list[0];
      return {
        ...e,
        gift_count: countOf.get(id) ?? 0,
        honorees: list,
        // v1's single honoree, for the code that has not moved to the list.
        ...(first && {
          honoree_uuid: first.uuid,
          honoree_first_name: first.first_name,
          honoree_last_name: first.last_name,
          honoree_avatar: first.avatar
        })
      } as GiftEventSummary;
    })
  };
}

/** GET /api/gifts/events/:uuid: the occasion with the gifts the caller may see. */
export async function eventDetail(anyCtx: Ctx, uuid: string): Promise<GiftEventDetail> {
  const ctx = requireMember(anyCtx);
  const event = await findEvent(ctx, uuid);
  const selfId = await selfContactId(ctx);
  const [honorees, gifts] = await Promise.all([
    honoreesOf([event.id]),
    db('gift_orders')
      .modify(visibleOrders(ctx, selfId))
      .where('gift_orders.event_id', event.id)
      .leftJoin('gift_products', 'gift_orders.product_id', 'gift_products.id')
      .select(
        'gift_orders.id',
        'gift_orders.uuid',
        'gift_orders.title',
        'gift_orders.status',
        'gift_orders.order_type',
        'gift_orders.price',
        'gift_orders.currency_code',
        'gift_orders.notes',
        'gift_orders.visibility',
        'gift_orders.created_by',
        'gift_orders.created_at',
        'gift_products.uuid as product_uuid',
        'gift_products.name as product_name',
        'gift_products.url as product_url',
        'gift_products.image_url as product_image_url'
      )
      .orderBy('gift_orders.created_at', 'desc') as Promise<({ id: number } & Record<string, unknown>)[]>
  ]);
  const people = await participantsOf(gifts.map((g) => g.id));
  const list = (honorees.get(event.id) ?? []).map(publicHonoree);

  return {
    event: {
      uuid: event.uuid,
      name: event.name,
      event_type: event.event_type,
      event_date: event.event_date,
      notes: event.notes,
      directions: event.directions || 'both',
      honorees: list,
      honoree: list[0] ?? null
    },
    gifts: gifts.map(({ id, ...g }) => {
      const { givers, recipients } = peopleOf(people, id);
      return { ...g, givers, recipients };
    })
  } as GiftEventDetail;
}

// ── Gifts ───────────────────────────────────────────────────────────────────

/** GET /api/gifts/orders?event_uuid&contact_uuid&status&type&limit */
export async function listOrders(
  anyCtx: Ctx,
  q: { event_uuid?: string; contact_uuid?: string; status?: string; type?: string; limit?: string }
): Promise<{ orders: GiftOrder[] }> {
  const ctx = requireMember(anyCtx);
  // A person's history over many years needs more than the usual page.
  const limit = Math.min(Number.parseInt(q.limit ?? '') || 50, 1000);
  const selfId = await selfContactId(ctx);
  const query = db('gift_orders')
    .modify(visibleOrders(ctx, selfId))
    .leftJoin('gift_products', 'gift_orders.product_id', 'gift_products.id')
    .leftJoin('gift_events', 'gift_orders.event_id', 'gift_events.id')
    .select(
      'gift_orders.id',
      'gift_orders.uuid',
      'gift_orders.title',
      'gift_orders.status',
      'gift_orders.order_type',
      'gift_orders.price',
      'gift_orders.currency_code',
      'gift_orders.visibility',
      'gift_orders.created_at',
      'gift_events.uuid as event_uuid',
      'gift_events.name as event_name',
      'gift_events.event_date',
      'gift_products.uuid as product_uuid',
      'gift_products.name as product_name',
      'gift_products.url as product_url',
      'gift_products.image_url as product_image_url'
    )
    .orderByRaw(BY_OCCASION_DATE)
    .limit(limit);
  if (q.event_uuid) query.where('gift_events.uuid', q.event_uuid);
  if (q.status) query.where('gift_orders.status', q.status);
  if (q.type) query.where('gift_orders.order_type', q.type);
  if (q.contact_uuid) {
    query.whereExists(
      db('gift_order_participants as gop')
        .join('contacts as c', 'gop.contact_id', 'c.id')
        .select(db.raw('1'))
        .whereRaw('gop.order_id = gift_orders.id')
        .where('c.uuid', q.contact_uuid)
    );
  }
  const orders = (await query) as ({ id: number } & Record<string, unknown>)[];
  const people = await participantsOf(orders.map((o) => o.id));
  return {
    orders: orders.map(({ id, ...o }) => {
      const { givers, recipients } = peopleOf(people, id);
      return { ...o, givers, recipients } as GiftOrder;
    })
  };
}

// ── Wishlists ───────────────────────────────────────────────────────────────

/** GET /api/gifts/wishlists?contact_uuid: with how many wishes each has. */
export async function listWishlists(anyCtx: Ctx, q: { contact_uuid?: string }): Promise<{ wishlists: Wishlist[] }> {
  const ctx = requireMember(anyCtx);
  const query = db('gift_wishlists')
    .join('contacts', 'gift_wishlists.contact_id', 'contacts.id')
    .where('gift_wishlists.tenant_id', ctx.tenantId)
    .select(
      'gift_wishlists.uuid',
      'gift_wishlists.name',
      'gift_wishlists.is_default',
      'gift_wishlists.visibility',
      'gift_wishlists.created_at',
      'contacts.uuid as contact_uuid',
      'contacts.first_name',
      'contacts.last_name',
      db.raw(
        '(SELECT COUNT(*) FROM gift_wishlist_items WHERE gift_wishlist_items.wishlist_id = gift_wishlists.id) as item_count'
      )
    )
    .orderBy('contacts.first_name');
  if (q.contact_uuid) query.where('contacts.uuid', q.contact_uuid);
  const rows = (await query) as (Wishlist & { item_count: number | string })[];
  return { wishlists: rows.map((w) => ({ ...w, item_count: Number(w.item_count) })) };
}

/**
 * GET /api/gifts/wishlists/:uuid: open wishes first, by priority. `bought`: on the caller's
 * own list, show the wishes someone else marked as bought by hand («Vis det som er kjøpt»).
 */
export async function wishlistDetail(
  anyCtx: Ctx,
  uuid: string,
  { bought = false }: { bought?: boolean } = {}
): Promise<WishlistDetail> {
  const ctx = requireMember(anyCtx);
  const wishlist = (await db('gift_wishlists')
    .join('contacts', 'gift_wishlists.contact_id', 'contacts.id')
    .where({ 'gift_wishlists.uuid': uuid, 'gift_wishlists.tenant_id': ctx.tenantId })
    .select(
      'gift_wishlists.id',
      'gift_wishlists.uuid',
      'gift_wishlists.name',
      'contacts.uuid as contact_uuid',
      'contacts.first_name',
      'contacts.last_name'
    )
    .first()) as ({ id: number } & WishlistDetail['wishlist']) | undefined;
  if (!wishlist) throw new NotFoundError('Wishlist not found');

  const items = (await db('gift_wishlist_items')
    .leftJoin('gift_products', 'gift_wishlist_items.product_id', 'gift_products.id')
    .where('gift_wishlist_items.wishlist_id', wishlist.id)
    .select(
      'gift_wishlist_items.id',
      'gift_wishlist_items.title',
      'gift_wishlist_items.priority',
      'gift_wishlist_items.notes',
      'gift_wishlist_items.is_fulfilled',
      'gift_wishlist_items.on_shared_links',
      'gift_products.uuid as product_uuid',
      'gift_products.url as product_url',
      'gift_products.image_url as product_image_url',
      'gift_products.default_price',
      'gift_products.description as product_description'
    )
    .orderBy([
      { column: 'gift_wishlist_items.is_fulfilled' },
      { column: 'gift_wishlist_items.priority', order: 'desc' },
      { column: 'gift_wishlist_items.id' }
    ])) as WishlistDetail['items'];

  // On your own list, a wish chosen or bought as a surprise for you is still open. Asked for
  // (?bought=1), a mark someone made by hand shows; a gift chosen from it waits for its day.
  const selfId = await selfContactId(ctx);
  const secret = await secretWishIds(ctx, selfId);
  const stillSecret = bought ? await secretWishIds(ctx, selfId, { handMarks: false }) : secret;
  const shown = secret.size
    ? items
        .map((i) =>
          stillSecret.has(i.id)
            ? { ...i, is_fulfilled: false }
            : secret.has(i.id)
              ? { ...i, bought_by_other: true }
              : i
        )
        .sort(
          (a, b) =>
            Number(Boolean(a.is_fulfilled)) - Number(Boolean(b.is_fulfilled)) ||
            Number(b.priority ?? 0) - Number(a.priority ?? 0) ||
            a.id - b.id
        )
    : items;

  const { uuid: listUuid, name, contact_uuid, first_name, last_name } = wishlist;
  return { wishlist: { uuid: listUuid, name, contact_uuid, first_name, last_name }, items: shown };
}

/** GET /api/gifts/wishlist-shares: every public link in the family, with who it covers. */
export async function listShares(anyCtx: Ctx): Promise<WishlistShareList> {
  const ctx = requireMember(anyCtx);
  const shares = (await db('wishlist_shares')
    .where({ tenant_id: ctx.tenantId })
    .select('id', 'uuid', 'token', 'note', 'created_at')
    .orderBy('created_at')) as {
    id: number;
    uuid: string;
    token: string;
    note: string | null;
    created_at: string;
  }[];
  const people = shares.length
    ? ((await db('wishlist_share_contacts')
        .join('contacts', 'wishlist_share_contacts.contact_id', 'contacts.id')
        .whereIn(
          'wishlist_share_contacts.share_id',
          shares.map((s) => s.id)
        )
        .whereNull('contacts.deleted_at')
        .select('wishlist_share_contacts.share_id', 'contacts.uuid', 'contacts.first_name', 'contacts.last_name')
        .orderBy('contacts.first_name')) as {
        share_id: number;
        uuid: string;
        first_name: string;
        last_name: string | null;
      }[])
    : [];
  return {
    shares: shares.map((s) => ({
      uuid: s.uuid,
      token: s.token,
      note: s.note,
      created_at: s.created_at,
      contacts: people
        .filter((p) => p.share_id === s.id)
        .map(({ uuid, first_name, last_name }) => ({ uuid, first_name, last_name }))
    }))
  };
}

// ── The family portal ───────────────────────────────────────────────────────

/** Each person's list as a share link shows it: their default one, else their first. */
export async function defaultListIds(tenantId: number, contactIds: readonly number[]): Promise<Map<number, number>> {
  if (!contactIds.length) return new Map();
  const rows = (await db('gift_wishlists')
    .where('tenant_id', tenantId)
    .whereIn('contact_id', contactIds)
    .orderBy([{ column: 'is_default', order: 'desc' }, { column: 'id' }])
    .select('id', 'contact_id')) as { id: number; contact_id: number }[];
  const lists = new Map<number, number>();
  for (const r of rows) if (!lists.has(r.contact_id)) lists.set(r.contact_id, r.id);
  return lists;
}

/**
 * Whose lists a guest sees and which is their own (docs/portal.md «Ønskelister»): with
 * see_wishlists their people's; with edit_own_wishes their own, which they may change. The
 * person they are linked to is always their own list, also when they only see it, so a
 * surprise for them never shows. 403 with neither right.
 */
export async function guestLists(anyCtx: Ctx) {
  const access = await guestAccess(anyCtx);
  const { rights, self } = access;
  if (!rights.see_wishlists && !rights.edit_own_wishes) throw new ForbiddenError('Not allowed for this guest');
  const people = rights.see_wishlists ? await guestPeople(access.ctx) : [];
  const own = self !== null && (rights.edit_own_wishes || people.includes(self)) ? self : null;
  const ids = own === null ? people : [own, ...people.filter((id) => id !== own)];
  const lists = await defaultListIds(anyCtx.tenantId, ids);
  const ownList = own === null ? null : (lists.get(own) ?? null);
  return {
    ...access,
    people: ids,
    own,
    lists,
    ownList,
    others: [...lists.entries()].filter(([contact]) => contact !== own).map(([, list]) => list)
  };
}

type GuestWishRow = {
  id: number;
  wishlist_id: number;
  title: string;
  notes: string | null;
  product_uuid: string | null;
  product_url: string | null;
  product_image_url: string | null;
  default_price: string | null;
  product_description: string | null;
};

/** A product's picture as a guest may load it: its own upload, or a shop's address. */
function guestImage(w: GuestWishRow): string | null {
  const url = w.product_image_url;
  if (!url) return null;
  if (url.startsWith('/uploads/')) return w.product_uuid && url.startsWith(`/uploads/products/${w.product_uuid}/`) ? url : null;
  return /^https?:\/\//i.test(url) ? url : null;
}

/**
 * GET /api/portal/wishlists: the wishes a guest may see (guestWishes), with what a share link
 * shows of each (routes/public-wishlists.js) and the wish's own note. Pictures are paths
 * under /uploads (the portal's media cookie) or a shop's address.
 */
export async function guestWishlists(anyCtx: Ctx): Promise<PortalWishlists> {
  const scope = await guestLists(anyCtx);
  if (!scope.people.length) return { people: [] };
  const [people, items] = await Promise.all([
    db('contacts')
      .whereIn('id', scope.people)
      .select('id', 'uuid', 'first_name', 'last_name', avatarColumn()) as Promise<
      { id: number; uuid: string; first_name: string; last_name: string | null; avatar: string | null }[]
    >,
    db('gift_wishlist_items')
      .leftJoin('gift_products', 'gift_wishlist_items.product_id', 'gift_products.id')
      .modify(guestWishes(anyCtx.tenantId, scope.others, scope.ownList))
      .select(
        'gift_wishlist_items.id',
        'gift_wishlist_items.wishlist_id',
        'gift_wishlist_items.title',
        'gift_wishlist_items.notes',
        'gift_products.uuid as product_uuid',
        'gift_products.url as product_url',
        'gift_products.image_url as product_image_url',
        'gift_products.default_price',
        'gift_products.description as product_description'
      )
      .orderBy([
        { column: 'gift_wishlist_items.priority', order: 'desc' },
        { column: 'gift_wishlist_items.id' }
      ]) as Promise<GuestWishRow[]>
  ]);
  const byId = new Map(people.map((p) => [p.id, p]));
  return {
    people: scope.people.flatMap((id) => {
      const p = byId.get(id);
      if (!p) return [];
      const list = scope.lists.get(id);
      const own = id === scope.own;
      return [
        {
          uuid: p.uuid,
          first_name: p.first_name,
          last_name: p.last_name,
          avatar: p.avatar,
          own,
          editable: own && scope.rights.edit_own_wishes,
          items: items
            .filter((i) => list !== undefined && i.wishlist_id === list)
            .map((i) => ({
              id: i.id,
              title: i.title,
              description: i.notes || i.product_description || null,
              notes: i.notes,
              url: /^https?:\/\//i.test(i.product_url || '') ? i.product_url : null,
              price: i.default_price,
              image: guestImage(i)
            }))
        }
      ];
    })
  };
}

/**
 * Whether a portal guest may load a product's picture (/uploads/products/<uuid>/…): only one
 * on a wish they see on the wishlists page.
 */
export async function guestMaySeeProduct(anyCtx: Ctx, productId: number): Promise<boolean> {
  let scope;
  try {
    scope = await guestLists(anyCtx);
  } catch (err) {
    if (err instanceof ForbiddenError) return false;
    throw err;
  }
  const row = (await db('gift_wishlist_items')
    .where('gift_wishlist_items.product_id', productId)
    .modify(guestWishes(anyCtx.tenantId, scope.others, scope.ownList))
    .first('gift_wishlist_items.id')) as { id: number } | undefined;
  return Boolean(row);
}
