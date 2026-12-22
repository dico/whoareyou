// The only code that writes gifts, occasions, products, wishlists and public
// wishlist links (domain/ownership.ts). Every write is one transaction that
// sends one typed event after commit (platform/tx.ts).
//
// Rules kept from v1: an idea is private until it is shared or given, and a
// given gift is shared; a birthday or a wedding is about gifts received; a
// gift needs a title or a product. New: only gifts the caller can see can be
// changed, and a wishlist item that an idea was chosen from points to it.
// Everything is a product (the owner, 11 Dec 2026): a gift or a wish made from a
// typed title gets the product of that name, a new one if there is none.
import crypto from 'node:crypto';
import path from 'node:path';
import type { Knex } from 'knex';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../../db.js';
import type {
  GiftEventInput,
  GiftEventPatch,
  GiftOrderInput,
  GiftOrderPatch,
  GiftProductInput,
  GiftProductLinkInput,
  GiftProductPatch,
  GiftStatus,
  PortalWishChanges,
  PortalWishNew,
  ShopOrderInput,
  WishlistInput,
  WishlistItemInput,
  WishlistItemPatch,
  WishlistShareInput
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, ForbiddenError, NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { hashShareToken } from '../../routes/public-wishlists.js';
import { processImage } from '../../services/image.js';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember, type MemberCtx } from '../contacts/access.ts';
import { guestWishes, secretWishIds, selfContactId, visibleOrders, visibleProducts } from './access.ts';
import { findEvent, findProduct, findWishlist, guestLists } from './queries.ts';
import { splitAmount } from './amount.ts';
import { isPastIdea } from './recipients.ts';

type Tx = Knex.Transaction | typeof db;

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Contact uuids → ids in the tenant, in the order given. Unknown ones are left out, as in v1. */
export async function contactIds(ctx: MemberCtx, uuids: readonly string[] | null | undefined): Promise<number[]> {
  if (!uuids?.length) return [];
  const rows = (await db('contacts')
    .whereIn('uuid', [...new Set(uuids)])
    .where({ tenant_id: ctx.tenantId })
    .select('id', 'uuid')) as { id: number; uuid: string }[];
  const byUuid = new Map(rows.map((r) => [r.uuid, r.id]));
  return [...new Set(uuids)].flatMap((u) => byUuid.get(u) ?? []);
}

export async function groupIds(ctx: MemberCtx, uuids: readonly string[] | null | undefined): Promise<number[]> {
  if (!uuids?.length) return [];
  const rows = (await db('companies')
    .whereIn('uuid', [...new Set(uuids)])
    .where({ tenant_id: ctx.tenantId })
    .select('id')) as { id: number }[];
  return rows.map((r) => r.id);
}

type ParticipantFields = Pick<
  GiftOrderInput,
  'giver_uuids' | 'recipient_uuids' | 'giver_company_uuids' | 'recipient_company_uuids'
>;

type ParticipantRow = { contact_id: number | null; company_id: number | null; role: 'giver' | 'recipient' };

/** The participant rows for a gift: people and groups who give and get it. */
async function participantRows(ctx: MemberCtx, p: ParticipantFields): Promise<ParticipantRow[]> {
  const [givers, recipients, giverGroups, recipientGroups] = await Promise.all([
    contactIds(ctx, p.giver_uuids),
    contactIds(ctx, p.recipient_uuids),
    groupIds(ctx, p.giver_company_uuids),
    groupIds(ctx, p.recipient_company_uuids)
  ]);
  return [
    ...givers.map((id) => ({ contact_id: id, company_id: null, role: 'giver' as const })),
    ...recipients.map((id) => ({ contact_id: id, company_id: null, role: 'recipient' as const })),
    ...giverGroups.map((id) => ({ contact_id: null, company_id: id, role: 'giver' as const })),
    ...recipientGroups.map((id) => ({ contact_id: null, company_id: id, role: 'recipient' as const }))
  ];
}

/** The people on these gifts, for the event (the pages to refresh). */
export async function peopleOn(tx: Tx, orderIds: readonly number[]): Promise<string[]> {
  if (!orderIds.length) return [];
  const rows = (await tx('gift_order_participants')
    .join('contacts', 'gift_order_participants.contact_id', 'contacts.id')
    .whereIn('gift_order_participants.order_id', orderIds)
    .distinct('contacts.uuid')) as { uuid: string }[];
  return rows.map((r) => r.uuid);
}

export const union = (...lists: (readonly string[])[]) => [...new Set(lists.flat())];

/** The plan's recipient row in the tenant, or null when none is asked for; 404 when unknown. */
async function planRecipientId(ctx: MemberCtx, uuid: string | null | undefined): Promise<number | null> {
  if (!uuid) return null;
  const row = (await db('gift_event_recipients').where({ uuid, tenant_id: ctx.tenantId }).first('id')) as
    | { id: number }
    | undefined;
  if (!row) throw new NotFoundError('Recipient not found');
  return row.id;
}

/** The id of a product or an occasion in the tenant; null when it is not there (as in v1). */
async function idOf(ctx: MemberCtx, table: 'gift_products' | 'gift_events', uuid: string | null | undefined) {
  if (!uuid) return null;
  const row = (await db(table).where({ uuid, tenant_id: ctx.tenantId }).first('id', 'name')) as
    | { id: number; name: string }
    | undefined;
  return row ?? null;
}

type OrderRow = { id: number; uuid: string; visibility: string; status: GiftStatus; created_by: number | null };

/** A gift the caller can see, or 404: a private idea or a surprise cannot be changed by others. */
export async function findVisibleOrder(ctx: MemberCtx, uuid: string): Promise<OrderRow> {
  const selfId = await selfContactId(ctx);
  const row = (await db('gift_orders')
    .modify(visibleOrders(ctx, selfId))
    .where('gift_orders.uuid', uuid)
    .first('gift_orders.id', 'gift_orders.uuid', 'gift_orders.visibility', 'gift_orders.status', 'gift_orders.created_by')) as
    | OrderRow
    | undefined;
  if (!row) throw new NotFoundError('Gift not found');
  return row;
}

// ── Products ────────────────────────────────────────────────────────────────

/**
 * The product named `title` that the caller can see (the same name, any case), or a new one.
 * Inside the gift's or the wish's transaction; says whether it was made.
 *
 * For a gift (`amounts`), «Penger 1000» is the amount product Penger with 1000 as the gift's
 * price and «Penger» as its title (`splitAmount`); «Gavekort 500 kr» makes Gavekort an amount
 * product if there is none.
 */
export async function productForTitle(
  ctx: MemberCtx,
  tx: Tx,
  title: string,
  { amounts = false } = {}
): Promise<{ id: number; uuid: string; made: boolean; amount?: { title: string; price: number } }> {
  const selfId = await selfContactId(ctx);
  const named = (name: string) =>
    tx('gift_products')
      .modify(visibleProducts(ctx, selfId))
      .whereRaw('LOWER(gift_products.name) = ?', [name.trim().toLowerCase()])
      .orderBy('gift_products.id');
  const split = amounts ? splitAmount(title) : null;
  if (split) {
    const money = (await named(split.name)
      .where('gift_products.is_amount', true)
      .first('gift_products.id', 'gift_products.uuid', 'gift_products.name')) as
      | { id: number; uuid: string; name: string }
      | undefined;
    // The gift is called what the product is («penger 500» → Penger).
    if (money) return { id: money.id, uuid: money.uuid, made: false, amount: { title: money.name, price: split.price } };
    if (split.kr) {
      const amount = { title: split.name, price: split.price };
      return { ...(await newProduct(ctx, tx, split.name, true)), made: true, amount };
    }
  }
  const found = (await named(title).first('gift_products.id', 'gift_products.uuid')) as
    | { id: number; uuid: string }
    | undefined;
  if (found) return { ...found, made: false };
  return { ...(await newProduct(ctx, tx, title, false)), made: true };
}

async function newProduct(ctx: MemberCtx, tx: Tx, name: string, isAmount: boolean) {
  const uuid = uuidv4();
  const [id] = (await tx('gift_products').insert({
    uuid,
    tenant_id: ctx.tenantId,
    name: name.trim(),
    currency_code: 'NOK',
    is_amount: isAmount,
    created_by: ctx.userId
  })) as [number];
  return { id, uuid };
}

/** POST /api/gifts/products */
export async function createProduct(anyCtx: Ctx, input: GiftProductInput) {
  const ctx = requireMember(anyCtx);
  const uuid = uuidv4();
  const row = {
    uuid,
    tenant_id: ctx.tenantId,
    name: input.name,
    description: input.description ?? null,
    url: input.url ?? null,
    image_url: input.image_url ?? null,
    default_price: input.default_price ?? null,
    currency_code: input.currency_code ?? 'NOK',
    is_amount: input.is_amount ?? false,
    created_by: ctx.userId
  };
  return withTx(ctx, async (tx, emit) => {
    await tx('gift_products').insert(row);
    const saved = (await tx('gift_products')
      .where({ uuid })
      .first('uuid', 'name', 'default_price', 'url', 'image_url')) as {
      uuid: string;
      name: string;
      default_price: string | null;
      url: string | null;
      image_url: string | null;
    };
    emit('gift.product.changed', { uuid });
    return { product: saved };
  });
}

/** PUT /api/gifts/products/:uuid */
export async function updateProduct(anyCtx: Ctx, uuid: string, patch: GiftProductPatch): Promise<void> {
  const ctx = requireMember(anyCtx);
  const product = await findProduct(ctx, uuid);
  const changes: Record<string, unknown> = {};
  for (const key of ['name', 'description', 'url', 'image_url', 'default_price', 'currency_code', 'is_amount'] as const) {
    if (patch[key] !== undefined) changes[key] = patch[key];
  }
  if (!Object.keys(changes).length) return;
  await withTx(ctx, async (tx, emit) => {
    await tx('gift_products').where({ id: product.id }).update(changes);
    // A wish or gift that was named after the product follows a new name («… | Kids Brand
    // Store» put right, the owner's note, 9 Dec); one with a name of its own keeps it.
    const name = changes.name;
    if (typeof name === 'string' && name !== product.name) {
      await tx('gift_wishlist_items')
        .where({ product_id: product.id, title: product.name })
        .update({ title: name });
      await tx('gift_orders')
        .where({ tenant_id: ctx.tenantId, product_id: product.id, title: product.name })
        .update({ title: name });
    }
    emit('gift.product.changed', { uuid });
  });
}

/** DELETE /api/gifts/products/:uuid. Gifts keep their title; wishes keep theirs. */
export async function deleteProduct(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  const product = await findProduct(ctx, uuid);
  await requirePermission(ctx, 'gifts.delete', { created_by: product.created_by as number | null });
  await withTx(ctx, async (tx, emit) => {
    const n = await tx('gift_products').where({ uuid, tenant_id: ctx.tenantId }).del();
    if (!n) throw new NotFoundError('Product not found');
    emit('gift.product.changed', { uuid });
  });
}

/** POST /api/gifts/products/:uuid/image: an uploaded picture becomes the product's image. */
export async function saveProductImage(anyCtx: Ctx, uuid: string, file: { path: string }) {
  const ctx = requireMember(anyCtx);
  const product = await findProduct(ctx, uuid);
  const subDir = `products/${product.uuid}`;
  const { filePath } = (await processImage(file.path, subDir, `product_${Date.now()}`)) as { filePath: string };
  const imageUrl = `/uploads/${subDir}/${path.basename(filePath)}`;
  await withTx(ctx, async (tx, emit) => {
    await tx('gift_products').where({ id: product.id }).update({ image_url: imageUrl });
    emit('gift.product.changed', { uuid });
  });
  return { image_url: imageUrl };
}

/** POST /api/gifts/products/:uuid/links: where to buy it. */
export async function addProductLink(anyCtx: Ctx, uuid: string, input: GiftProductLinkInput) {
  const ctx = requireMember(anyCtx);
  const product = await findProduct(ctx, uuid);
  return withTx(ctx, async (tx, emit) => {
    // A new shop goes last.
    const last = (await tx('gift_product_links').where({ product_id: product.id }).max('position as at').first()) as
      | { at: number | null }
      | undefined;
    const [id] = (await tx('gift_product_links').insert({
      product_id: product.id,
      position: (last?.at ?? -1) + 1,
      store_name: input.store_name ?? null,
      url: input.url,
      price: input.price ?? null,
      created_by: ctx.userId
    })) as [number];
    emit('gift.product.changed', { uuid });
    return { id };
  });
}

/** PUT /api/gifts/products/links/:id: the address, shop name and price; on the family's own products. */
export async function updateProductLink(anyCtx: Ctx, id: number, input: GiftProductLinkInput): Promise<void> {
  const ctx = requireMember(anyCtx);
  const link = (await db('gift_product_links')
    .join('gift_products', 'gift_product_links.product_id', 'gift_products.id')
    .where({ 'gift_product_links.id': id, 'gift_products.tenant_id': ctx.tenantId })
    .first('gift_product_links.id', 'gift_products.uuid')) as { id: number; uuid: string } | undefined;
  if (!link) throw new AppError('Link not found', 404);
  await withTx(ctx, async (tx, emit) => {
    await tx('gift_product_links')
      .where({ id: link.id })
      .update({ url: input.url, store_name: input.store_name ?? null, price: input.price ?? null });
    emit('gift.product.changed', { uuid: link.uuid });
  });
}

/**
 * PUT /api/gifts/products/:uuid/shops: the shops in a new order. The first becomes the product's
 * own link and price (the shop the shopping list puts it under): when a link moves up there, it
 * swaps address and price with the product's own link, or replaces it when there was none.
 * `order` must name every shop once.
 */
export async function orderShops(anyCtx: Ctx, uuid: string, input: ShopOrderInput): Promise<void> {
  const ctx = requireMember(anyCtx);
  const product = await findProduct(ctx, uuid);
  const own = typeof product.url === 'string' && product.url !== '';
  const links = (await db('gift_product_links').where({ product_id: product.id }).select('id', 'url', 'price')) as {
    id: number;
    url: string;
    price: string | null;
  }[];
  const keys = [...(own ? ['own'] : []), ...links.map((l) => String(l.id))];
  const wanted = input.order.map(String);
  if (wanted.length !== keys.length || new Set(wanted).size !== wanted.length || !wanted.every((k) => keys.includes(k)))
    throw new AppError('The order must name every shop once', 400);

  await withTx(ctx, async (tx, emit) => {
    const [first, ...rest] = wanted;
    let order = rest;
    const top = links.find((l) => String(l.id) === first);
    if (top) {
      await tx('gift_products').where({ id: product.id }).update({ url: top.url, default_price: top.price });
      if (own) {
        // The old own link takes the moved link's row, at the place «own» has in the order.
        await tx('gift_product_links')
          .where({ id: top.id })
          .update({ url: product.url, price: product.default_price ?? null, store_name: null });
        order = rest.map((k) => (k === 'own' ? String(top.id) : k));
      } else {
        await tx('gift_product_links').where({ id: top.id }).del();
      }
    }
    for (const [position, key] of order.entries())
      await tx('gift_product_links').where({ id: Number(key), product_id: product.id }).update({ position });
    emit('gift.product.changed', { uuid });
  });
}

/**
 * DELETE /api/gifts/products/links/:id. Only links on the family's own products, and only
 * with «slette gaver» («egne»: links the caller added).
 */
export async function deleteProductLink(anyCtx: Ctx, id: number): Promise<void> {
  const ctx = requireMember(anyCtx);
  const link = (await db('gift_product_links')
    .join('gift_products', 'gift_product_links.product_id', 'gift_products.id')
    .where({ 'gift_product_links.id': id, 'gift_products.tenant_id': ctx.tenantId })
    .first('gift_product_links.id', 'gift_products.uuid', 'gift_product_links.created_by')) as
    | { id: number; uuid: string; created_by: number | null }
    | undefined;
  // v1 answered 200 for a link that was not there; it still does.
  if (!link) return;
  await requirePermission(ctx, 'gifts.delete', link);
  await withTx(ctx, async (tx, emit) => {
    await tx('gift_product_links').where({ id: link.id }).del();
    emit('gift.product.changed', { uuid: link.uuid });
  });
}

// ── Occasions ───────────────────────────────────────────────────────────────

/** Replace who an occasion is about; keeps v1's single honoree column in step. */
async function setHonorees(tx: Knex.Transaction, eventId: number, ids: readonly number[]) {
  await tx('gift_event_honorees').where({ event_id: eventId }).del();
  if (ids.length) {
    await tx('gift_event_honorees').insert(ids.map((contact_id, position) => ({ event_id: eventId, contact_id, position })));
  }
  await tx('gift_events')
    .where({ id: eventId })
    .update({ honoree_contact_id: ids[0] ?? null });
}

/** The honorees asked for: the list, or v1's single field. null when neither was sent. */
function honoreeUuids(input: Pick<GiftEventInput, 'honoree_contact_uuid' | 'honoree_contact_uuids'>) {
  if (input.honoree_contact_uuids !== undefined) return input.honoree_contact_uuids ?? [];
  if (input.honoree_contact_uuid !== undefined) return input.honoree_contact_uuid ? [input.honoree_contact_uuid] : [];
  return null;
}

/** POST /api/gifts/events. A birthday or wedding is about gifts received unless told otherwise. */
export async function createEvent(anyCtx: Ctx, input: GiftEventInput) {
  const ctx = requireMember(anyCtx);
  const type = input.event_type ?? 'other';
  const honorees = await contactIds(ctx, honoreeUuids(input) ?? []);
  const uuid = uuidv4();
  return withTx(ctx, async (tx, emit) => {
    const [id] = (await tx('gift_events').insert({
      uuid,
      tenant_id: ctx.tenantId,
      name: input.name,
      event_type: type,
      event_date: input.event_date ?? null,
      directions: input.directions ?? (type === 'wedding' || type === 'birthday' ? 'incoming' : 'both'),
      notes: input.notes ?? null,
      budget: input.budget ?? null,
      created_by: ctx.userId
    })) as [number];
    await setHonorees(tx, id, honorees);
    emit('gift.event.changed', { uuid });
    return { uuid };
  });
}

/** PUT /api/gifts/events/:uuid */
export async function updateEvent(anyCtx: Ctx, uuid: string, patch: GiftEventPatch): Promise<void> {
  const ctx = requireMember(anyCtx);
  const event = await findEvent(ctx, uuid);
  const changes: Record<string, unknown> = {};
  for (const key of ['name', 'event_type', 'event_date', 'notes', 'directions', 'budget'] as const) {
    if (patch[key] !== undefined) changes[key] = patch[key];
  }
  const asked = honoreeUuids(patch);
  const honorees = asked === null ? null : await contactIds(ctx, asked);
  if (!Object.keys(changes).length && honorees === null) return;
  await withTx(ctx, async (tx, emit) => {
    if (Object.keys(changes).length) await tx('gift_events').where({ id: event.id }).update(changes);
    if (honorees !== null) await setHonorees(tx, event.id, honorees);
    emit('gift.event.changed', { uuid });
  });
}

/** DELETE /api/gifts/events/:uuid. Its gifts stay, without an occasion. */
export async function deleteEvent(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  const event = await findEvent(ctx, uuid);
  await requirePermission(ctx, 'gifts.delete', { created_by: event.created_by as number | null });
  await withTx(ctx, async (tx, emit) => {
    const n = await tx('gift_events').where({ uuid, tenant_id: ctx.tenantId }).del();
    if (!n) throw new NotFoundError('Event not found');
    emit('gift.event.changed', { uuid });
  });
}

// ── Gifts ───────────────────────────────────────────────────────────────────

/** POST /api/gifts/orders. The title comes from the product when left out. */
export async function createOrder(anyCtx: Ctx, input: GiftOrderInput) {
  const ctx = requireMember(anyCtx);
  const [product, event, people, recipientId] = await Promise.all([
    idOf(ctx, 'gift_products', input.product_uuid),
    idOf(ctx, 'gift_events', input.event_uuid),
    participantRows(ctx, input),
    planRecipientId(ctx, input.plan_recipient_uuid)
  ]);
  const title = input.title || product?.name;
  if (!title) throw new AppError('Gift title is required', 400);
  let wish = input.wishlist_item_id ? await findWish(ctx, input.wishlist_item_id) : null;
  // Your own wish that is chosen for a surprise keeps pointing at the surprise.
  if (wish && (await secretWishIds(ctx, await selfContactId(ctx))).has(wish.id)) wish = null;

  const status = input.status ?? 'idea';
  const uuid = uuidv4();
  return withTx(ctx, async (tx, emit) => {
    const typed = product ? null : await productForTitle(ctx, tx, title, { amounts: true });
    if (typed?.made) emit('gift.product.changed', { uuid: typed.uuid });
    const [id] = (await tx('gift_orders').insert({
      uuid,
      tenant_id: ctx.tenantId,
      event_id: event?.id ?? null,
      product_id: product?.id ?? typed?.id ?? null,
      title: typed?.amount?.title ?? title,
      status,
      order_type: input.order_type ?? 'outgoing',
      price: input.price ?? typed?.amount?.price ?? null,
      currency_code: input.currency_code ?? 'NOK',
      notes: input.notes ?? null,
      // A given gift is history the family shares.
      visibility: status === 'given' ? 'shared' : (input.visibility ?? 'private'),
      is_chosen: Boolean(input.is_chosen) || isPastIdea(status),
      recipient_id: recipientId,
      giver_name: input.giver_name ?? null,
      created_by: ctx.userId
    })) as [number];
    if (people.length) await tx('gift_order_participants').insert(people.map((p) => ({ ...p, order_id: id })));
    if (wish) await tx('gift_wishlist_items').where({ id: wish.id }).update({ fulfilled_by_order_id: id });
    emit('gift.order.changed', { uuids: [uuid], contacts: await peopleOn(tx, [id]) });
    return { uuid };
  });
}

/** A wish on one of the family's wishlists, or 404. */
async function findWish(ctx: MemberCtx, id: number) {
  const wish = (await db('gift_wishlist_items')
    .join('gift_wishlists', 'gift_wishlist_items.wishlist_id', 'gift_wishlists.id')
    .where({ 'gift_wishlist_items.id': id, 'gift_wishlists.tenant_id': ctx.tenantId })
    .first('gift_wishlist_items.id')) as { id: number } | undefined;
  if (!wish) throw new NotFoundError('Wish not found');
  return wish;
}

/** PUT /api/gifts/orders/:uuid. Sending any participant list replaces them all. */
export async function updateOrder(anyCtx: Ctx, uuid: string, patch: GiftOrderPatch): Promise<void> {
  const ctx = requireMember(anyCtx);
  const order = await findVisibleOrder(ctx, uuid);
  const changes: Record<string, unknown> = {};
  for (const key of ['title', 'status', 'order_type', 'price', 'notes', 'is_chosen', 'giver_name'] as const) {
    if (patch[key] !== undefined) changes[key] = patch[key];
  }
  if (isPastIdea(patch.status)) changes.is_chosen = true;
  if (patch.plan_recipient_uuid !== undefined) changes.recipient_id = await planRecipientId(ctx, patch.plan_recipient_uuid);
  if (patch.status === 'given' && order.visibility === 'private') changes.visibility = 'shared';
  if (patch.visibility !== undefined) changes.visibility = patch.visibility;
  if (patch.event_uuid !== undefined) changes.event_id = (await idOf(ctx, 'gift_events', patch.event_uuid))?.id ?? null;
  // No product (a typed title): the product of that name. The title is needed for it.
  const typedTitle =
    patch.product_uuid === null
      ? (patch.title ?? ((await db('gift_orders').where({ id: order.id }).first('title')) as { title: string }).title)
      : null;
  if (patch.product_uuid) {
    changes.product_id = (await idOf(ctx, 'gift_products', patch.product_uuid))?.id ?? null;
  }
  const replacePeople =
    patch.giver_uuids !== undefined ||
    patch.recipient_uuids !== undefined ||
    patch.giver_company_uuids !== undefined ||
    patch.recipient_company_uuids !== undefined;
  const people = replacePeople ? await participantRows(ctx, patch) : null;
  if (!Object.keys(changes).length && !people && !typedTitle) return;

  await withTx(ctx, async (tx, emit) => {
    if (typedTitle) {
      const typed = await productForTitle(ctx, tx, typedTitle);
      if (typed.made) emit('gift.product.changed', { uuid: typed.uuid });
      changes.product_id = typed.id;
    }
    const before = await peopleOn(tx, [order.id]);
    if (Object.keys(changes).length) await tx('gift_orders').where({ id: order.id }).update(changes);
    if (people) {
      await tx('gift_order_participants').where({ order_id: order.id }).del();
      if (people.length) {
        await tx('gift_order_participants').insert(people.map((p) => ({ ...p, order_id: order.id })));
      }
    }
    emit('gift.order.changed', { uuids: [uuid], contacts: union(before, await peopleOn(tx, [order.id])) });
  });
}

/** PATCH /api/gifts/orders/:uuid/status. Answers with the visibility, which «given» may change. */
export async function setOrderStatus(anyCtx: Ctx, uuid: string, status: GiftStatus) {
  const ctx = requireMember(anyCtx);
  const order = await findVisibleOrder(ctx, uuid);
  const visibility = status === 'given' && order.visibility === 'private' ? 'shared' : order.visibility;
  await withTx(ctx, async (tx, emit) => {
    await tx('gift_orders')
      .where({ id: order.id })
      .update({ status, visibility, ...(isPastIdea(status) ? { is_chosen: true } : {}) });
    emit('gift.order.changed', { uuids: [uuid], contacts: await peopleOn(tx, [order.id]) });
  });
  return { visibility };
}

/** DELETE /api/gifts/orders/:uuid */
export async function deleteOrder(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  const order = await findVisibleOrder(ctx, uuid);
  await requirePermission(ctx, 'gifts.delete', order);
  await withTx(ctx, async (tx, emit) => {
    const contacts = await peopleOn(tx, [order.id]);
    await tx('gift_orders').where({ id: order.id }).del();
    emit('gift.order.changed', { uuids: [uuid], contacts });
  });
}

// ── Wishlists ───────────────────────────────────────────────────────────────

async function contactUuidOf(id: number): Promise<string> {
  return ((await db('contacts').where({ id }).first('uuid')) as { uuid: string }).uuid;
}

/** POST /api/gifts/wishlists: a list for someone in the family's contacts. */
export async function createWishlist(anyCtx: Ctx, input: WishlistInput) {
  const ctx = requireMember(anyCtx);
  const contact = (await db('contacts').where({ uuid: input.contact_uuid, tenant_id: ctx.tenantId }).first('id')) as
    | { id: number }
    | undefined;
  if (!contact) throw new NotFoundError('Contact not found');
  const uuid = uuidv4();
  return withTx(ctx, async (tx, emit) => {
    await tx('gift_wishlists').insert({
      uuid,
      tenant_id: ctx.tenantId,
      contact_id: contact.id,
      name: input.name,
      created_by: ctx.userId
    });
    emit('gift.wishlist.changed', { uuid, contact: input.contact_uuid });
    return { uuid };
  });
}

/** POST /api/gifts/wishlists/:uuid/items */
export async function addWish(anyCtx: Ctx, wishlistUuid: string, input: WishlistItemInput) {
  const ctx = requireMember(anyCtx);
  const list = await findWishlist(ctx, wishlistUuid);
  const product = await idOf(ctx, 'gift_products', input.product_uuid);
  const contact = await contactUuidOf(list.contact_id);
  return withTx(ctx, async (tx, emit) => {
    const typed = product || !input.title ? null : await productForTitle(ctx, tx, input.title);
    if (typed?.made) emit('gift.product.changed', { uuid: typed.uuid });
    const [id] = (await tx('gift_wishlist_items').insert({
      wishlist_id: list.id,
      product_id: product?.id ?? typed?.id ?? null,
      title: input.title,
      priority: input.priority ?? 0,
      notes: input.notes ?? null,
      on_shared_links: input.on_shared_links ?? true,
      created_by: ctx.userId
    })) as [number];
    emit('gift.wishlist.changed', { uuid: wishlistUuid, contact });
    return { id };
  });
}

/** PUT /api/gifts/wishlists/:uuid/items/:id */
export async function updateWish(anyCtx: Ctx, wishlistUuid: string, id: number, patch: WishlistItemPatch) {
  const ctx = requireMember(anyCtx);
  const list = await findWishlist(ctx, wishlistUuid);
  const changes: Record<string, unknown> = {};
  for (const key of ['title', 'priority', 'notes', 'on_shared_links'] as const) {
    if (patch[key] !== undefined) changes[key] = patch[key];
  }
  // Who marks it as got is kept: the one whose wish it is sees only their own marks until
  // the gift is no longer a surprise, and cannot undo a mark they are not shown. Marking it
  // as got themselves makes the mark theirs (it was shown to them as open, so the switch
  // would otherwise do nothing).
  if (
    patch.is_fulfilled !== undefined &&
    (patch.is_fulfilled || !(await secretWishIds(ctx, await selfContactId(ctx))).has(id))
  ) {
    changes.is_fulfilled = patch.is_fulfilled;
    changes.fulfilled_by = patch.is_fulfilled ? ctx.userId : null;
  }
  if (patch.product_uuid) {
    const product = await idOf(ctx, 'gift_products', patch.product_uuid);
    if (product) changes.product_id = product.id;
  }
  // No product (a typed title): the product of that name.
  const typedTitle =
    patch.product_uuid === null
      ? (patch.title ??
        ((await db('gift_wishlist_items').where({ id, wishlist_id: list.id }).first('title')) as
          | { title: string }
          | undefined)?.title ??
        null)
      : null;
  if (!Object.keys(changes).length && !typedTitle) return;
  const contact = await contactUuidOf(list.contact_id);
  await withTx(ctx, async (tx, emit) => {
    if (typedTitle) {
      const typed = await productForTitle(ctx, tx, typedTitle);
      if (typed.made) emit('gift.product.changed', { uuid: typed.uuid });
      changes.product_id = typed.id;
    }
    await tx('gift_wishlist_items').where({ id, wishlist_id: list.id }).update(changes);
    emit('gift.wishlist.changed', { uuid: wishlistUuid, contact });
  });
}

/** DELETE /api/gifts/wishlists/:uuid/items/:id, with «slette gaver» («egne»: wishes the caller added). */
export async function deleteWish(anyCtx: Ctx, wishlistUuid: string, id: number): Promise<void> {
  const ctx = requireMember(anyCtx);
  const list = await findWishlist(ctx, wishlistUuid);
  const wish = (await db('gift_wishlist_items').where({ id, wishlist_id: list.id }).first('created_by')) as
    | { created_by: number | null }
    | undefined;
  // v1 answered 200 for a wish that was not there; it still does.
  if (wish) await requirePermission(ctx, 'gifts.delete', wish);
  const contact = await contactUuidOf(list.contact_id);
  await withTx(ctx, async (tx, emit) => {
    await tx('gift_wishlist_items').where({ id, wishlist_id: list.id }).del();
    emit('gift.wishlist.changed', { uuid: wishlistUuid, contact });
  });
}

// ── A portal guest's own wishes (edit_own_wishes) ───────────────────────────
// The guest keeps the list of the person they are linked to, and no other (docs/portal.md
// «Ønskelister»). They change only the wishes they see there (guestWishes), and only title,
// note and link. A wish they add gets a product of its own, never one the family has by that
// name: that one could be a surprise for them. A link changes the wish's product only while
// nothing else uses it; otherwise the wish gets a new product, so a guest never changes a
// product the family uses.

type GuestList = { id: number | null; uuid: string | null; contactId: number; contact: string };

/** The guest's own list (no id while they have none); 403 without the right. */
async function guestOwnList(anyCtx: Ctx): Promise<GuestList> {
  const scope = await guestLists(anyCtx);
  if (!scope.rights.edit_own_wishes || scope.own === null) throw new ForbiddenError('Not allowed for this guest');
  const contact = await contactUuidOf(scope.own);
  const list = scope.ownList
    ? ((await db('gift_wishlists').where({ id: scope.ownList }).first('id', 'uuid')) as { id: number; uuid: string })
    : null;
  return { id: list?.id ?? null, uuid: list?.uuid ?? null, contactId: scope.own, contact };
}

type GuestWish = { id: number; title: string; product_id: number | null };

/** A wish the guest sees on their own list, and the list; 404 when it is not there. */
async function guestOwnWish(anyCtx: Ctx, id: number): Promise<{ list: { uuid: string; contact: string }; wish: GuestWish }> {
  const list = await guestOwnList(anyCtx);
  const wish =
    list.id === null
      ? undefined
      : ((await db('gift_wishlist_items')
          .where('gift_wishlist_items.id', id)
          .modify(guestWishes(anyCtx.tenantId, [], list.id))
          .first('gift_wishlist_items.id', 'gift_wishlist_items.title', 'gift_wishlist_items.product_id')) as
          | GuestWish
          | undefined);
  if (!wish || list.uuid === null) throw new NotFoundError('Wish not found');
  return { list: { uuid: list.uuid, contact: list.contact }, wish };
}

/** A product used by this wish and nothing else (no other wish, no gift). */
async function onlyThisWish(tx: Tx, wish: GuestWish): Promise<boolean> {
  if (wish.product_id === null) return false;
  const [otherWish, gift] = await Promise.all([
    tx('gift_wishlist_items').where('product_id', wish.product_id).whereNot('id', wish.id).first('id'),
    tx('gift_orders').where('product_id', wish.product_id).first('id')
  ]);
  return !otherWish && !gift;
}

async function guestProduct(ctx: Ctx, tx: Tx, name: string, url: string | null): Promise<number> {
  const [id] = (await tx('gift_products').insert({
    uuid: uuidv4(),
    tenant_id: ctx.tenantId,
    name,
    url,
    currency_code: 'NOK',
    is_amount: false,
    created_by: null
  })) as [number];
  return id;
}

/** POST /api/portal/wishes: a wish on the guest's own list, shown on share links too. */
export async function addGuestWish(anyCtx: Ctx, input: PortalWishNew): Promise<{ id: number }> {
  const list = await guestOwnList(anyCtx);
  return withTx(anyCtx, async (tx, emit) => {
    // The first wish makes the list, as «Legg til ønske» does in the app
    let listId = list.id;
    let listUuid = list.uuid;
    if (listId === null || listUuid === null) {
      listUuid = uuidv4();
      [listId] = (await tx('gift_wishlists').insert({
        uuid: listUuid,
        tenant_id: anyCtx.tenantId,
        contact_id: list.contactId,
        name: input.list_name ?? 'Ønskeliste',
        is_default: true,
        created_by: null
      })) as [number];
    }
    const productId = await guestProduct(anyCtx, tx, input.title, input.url ?? null);
    const [id] = (await tx('gift_wishlist_items').insert({
      wishlist_id: listId,
      product_id: productId,
      title: input.title,
      priority: 0,
      notes: input.notes ?? null,
      on_shared_links: true,
      created_by: null
    })) as [number];
    emit('gift.wishlist.changed', { uuid: listUuid, contact: list.contact });
    return { id };
  });
}

/** PUT /api/portal/wishes/:id: title, note and link of a wish on the guest's own list. */
export async function updateGuestWish(anyCtx: Ctx, id: number, patch: PortalWishChanges): Promise<void> {
  const { list, wish } = await guestOwnWish(anyCtx, id);
  const changes: Record<string, unknown> = {};
  if (patch.title !== undefined) changes.title = patch.title;
  if (patch.notes !== undefined) changes.notes = patch.notes;
  await withTx(anyCtx, async (tx, emit) => {
    if (patch.url !== undefined || patch.title !== undefined) {
      const product = wish.product_id
        ? ((await tx('gift_products').where({ id: wish.product_id }).first('name', 'url')) as
            | { name: string; url: string | null }
            | undefined)
        : undefined;
      const name = patch.title ?? product?.name ?? wish.title;
      const url = patch.url !== undefined ? patch.url : (product?.url ?? null);
      if (product && (await onlyThisWish(tx, wish))) {
        await tx('gift_products').where({ id: wish.product_id }).update({ name, url });
      } else if (patch.url !== undefined) {
        changes.product_id = await guestProduct(anyCtx, tx, name, url);
      }
    }
    if (Object.keys(changes).length) await tx('gift_wishlist_items').where({ id: wish.id }).update(changes);
    emit('gift.wishlist.changed', { uuid: list.uuid, contact: list.contact });
  });
}

/** DELETE /api/portal/wishes/:id, with its product when nothing else uses it. */
export async function deleteGuestWish(anyCtx: Ctx, id: number): Promise<void> {
  const { list, wish } = await guestOwnWish(anyCtx, id);
  await withTx(anyCtx, async (tx, emit) => {
    // A product a guest made for this wish alone goes with it; the family's stay.
    const guestMade =
      wish.product_id !== null &&
      (await onlyThisWish(tx, wish)) &&
      Boolean(await tx('gift_products').where({ id: wish.product_id }).whereNull('created_by').first('id'));
    await tx('gift_wishlist_items').where({ id: wish.id }).del();
    if (guestMade) {
      await tx('gift_product_links').where({ product_id: wish.product_id }).del();
      await tx('gift_products').where({ id: wish.product_id }).del();
    }
    emit('gift.wishlist.changed', { uuid: list.uuid, contact: list.contact });
  });
}

// ── Public wishlist links ───────────────────────────────────────────────────
// A link covers one person or several (the whole family); the public side is
// routes/public-wishlists.js.

/** Contact uuids → ids; every one must be a person in the family's contacts. */
async function shareContacts(ctx: MemberCtx, input: WishlistShareInput): Promise<number[]> {
  const uuids = [...new Set(input.contact_uuids)];
  const rows = (await db('contacts')
    .where({ tenant_id: ctx.tenantId })
    .whereNull('deleted_at')
    .whereIn('uuid', uuids)
    .select('id')) as { id: number }[];
  if (rows.length !== uuids.length) throw new NotFoundError('Contact not found');
  return rows.map((r) => r.id);
}

/** POST /api/gifts/wishlist-shares: a new link, answered with its token. */
export async function createShare(anyCtx: Ctx, input: WishlistShareInput) {
  const ctx = requireMember(anyCtx);
  const ids = await shareContacts(ctx, input);
  const token = crypto.randomBytes(24).toString('base64url');
  const uuid = uuidv4();
  return withTx(ctx, async (tx, emit) => {
    const [shareId] = (await tx('wishlist_shares').insert({
      uuid,
      tenant_id: ctx.tenantId,
      token,
      token_hash: hashShareToken(token),
      note: input.note ?? null,
      created_by: ctx.userId
    })) as [number];
    await tx('wishlist_share_contacts').insert(ids.map((contact_id) => ({ share_id: shareId, contact_id })));
    emit('gift.share.changed', { uuid });
    return { uuid, token };
  });
}

async function findShare(ctx: MemberCtx, uuid: string) {
  const share = (await db('wishlist_shares').where({ uuid, tenant_id: ctx.tenantId }).first('id')) as
    | { id: number }
    | undefined;
  if (!share) throw new NotFoundError('Share not found');
  return share;
}

/** PUT /api/gifts/wishlist-shares/:uuid: who the link covers and its note; the URL stays. */
export async function updateShare(anyCtx: Ctx, uuid: string, input: WishlistShareInput): Promise<void> {
  const ctx = requireMember(anyCtx);
  const share = await findShare(ctx, uuid);
  const ids = await shareContacts(ctx, input);
  await withTx(ctx, async (tx, emit) => {
    await tx('wishlist_share_contacts').where({ share_id: share.id }).del();
    await tx('wishlist_share_contacts').insert(ids.map((contact_id) => ({ share_id: share.id, contact_id })));
    await tx('wishlist_shares')
      .where({ id: share.id })
      .update({ updated_at: tx.fn.now(), ...(input.note !== undefined && { note: input.note }) });
    emit('gift.share.changed', { uuid });
  });
}

/** DELETE /api/gifts/wishlist-shares/:uuid: the link stops working. */
export async function deleteShare(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  await withTx(ctx, async (tx, emit) => {
    const n = await tx('wishlist_shares').where({ uuid, tenant_id: ctx.tenantId }).del();
    if (!n) throw new NotFoundError('Share not found');
    emit('gift.share.changed', { uuid });
  });
}
