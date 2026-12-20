// Writes for v2's gift plan (draft 03c): the recipients on an occasion's list, what the
// family got («Fått»), a photo of a gift, linking a typed giver to people, and merging two
// products. Like service.ts, every write is one transaction with its events after commit.
import path from 'node:path';
import type { Knex } from 'knex';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../../db.js';
import type { GiverLinkInput, ReceivedInput, RecipientInput, RecipientPatch } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { ConflictError, NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { processImage } from '../../services/image.js';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember, visibleContacts, type MemberCtx } from '../contacts/access.ts';
import { secretRecipientRows, selfContactId, visibleOrders } from './access.ts';
import { findEvent, findProduct, participantsOf } from './queries.ts';
import { contactKey, groupKey, namesFor, normalName, rowFor, type ListRow } from './recipients.ts';
import { contactIds, findVisibleOrder, groupIds, peopleOn, productForTitle } from './service.ts';

type Tx = Knex.Transaction;

// ── Recipients ──────────────────────────────────────────────────────────────

type MemberIds = { contacts: number[]; groups: number[] };

async function memberIds(ctx: MemberCtx, r: Pick<RecipientInput, 'contact_uuids' | 'company_uuids'>): Promise<MemberIds> {
  const [contacts, groups] = await Promise.all([contactIds(ctx, r.contact_uuids), groupIds(ctx, r.company_uuids)]);
  return { contacts, groups };
}

async function setMembers(tx: Tx, recipientId: number, m: MemberIds) {
  await tx('gift_event_recipient_members').where({ recipient_id: recipientId }).del();
  const rows = [
    ...m.contacts.map((contact_id) => ({ contact_id, company_id: null })),
    ...m.groups.map((company_id) => ({ contact_id: null, company_id }))
  ].map((r, position) => ({ ...r, recipient_id: recipientId, position }));
  if (rows.length) await tx('gift_event_recipient_members').insert(rows);
}

/** POST /api/gifts/events/:uuid/recipients: one or more on the list, after those there. */
export async function addRecipients(anyCtx: Ctx, eventUuid: string, input: readonly RecipientInput[]) {
  const ctx = requireMember(anyCtx);
  const event = await findEvent(ctx, eventUuid);
  const members = await Promise.all(input.map((r) => memberIds(ctx, r)));
  return withTx(ctx, async (tx, emit) => {
    const last = (await tx('gift_event_recipients').where({ event_id: event.id }).max('position as n').first()) as
      | { n: number | null }
      | undefined;
    let position = (last?.n ?? -1) + 1;
    const uuids: string[] = [];
    for (const [i, r] of input.entries()) {
      const uuid = uuidv4();
      const [id] = (await tx('gift_event_recipients').insert({
        uuid,
        tenant_id: ctx.tenantId,
        event_id: event.id,
        label: r.label ?? null,
        budget: r.budget ?? null,
        comment: r.comment ?? null,
        position: position++,
        created_by: ctx.userId
      })) as [number];
      await setMembers(tx, id, members[i] ?? { contacts: [], groups: [] });
      uuids.push(uuid);
    }
    emit('gift.event.changed', { uuid: eventUuid });
    return { uuids };
  });
}

type RecipientRow = { id: number; uuid: string; event_id: number; created_by: number | null; event_uuid: string };

async function findRecipient(ctx: MemberCtx, uuid: string): Promise<RecipientRow> {
  const row = (await db('gift_event_recipients as r')
    .join('gift_events as e', 'r.event_id', 'e.id')
    .where({ 'r.uuid': uuid, 'r.tenant_id': ctx.tenantId })
    .first('r.id', 'r.uuid', 'r.event_id', 'r.created_by', 'e.uuid as event_uuid')) as RecipientRow | undefined;
  // A row with you in it is not there for you until the occasion is over (the surprise rule).
  if (!row || (await secretRecipientRows(ctx, await selfContactId(ctx))).has(row.id)) {
    throw new NotFoundError('Recipient not found');
  }
  return row;
}

/** PUT /api/gifts/recipients/:uuid */
export async function updateRecipient(anyCtx: Ctx, uuid: string, patch: RecipientPatch): Promise<void> {
  const ctx = requireMember(anyCtx);
  const row = await findRecipient(ctx, uuid);
  const changes: Record<string, unknown> = {};
  for (const key of ['label', 'budget', 'comment'] as const) {
    if (patch[key] !== undefined) changes[key] = patch[key];
  }
  const replace = patch.contact_uuids !== undefined || patch.company_uuids !== undefined;
  const members = replace ? await memberIds(ctx, patch) : null;
  if (!Object.keys(changes).length && !members) return;
  await withTx(ctx, async (tx, emit) => {
    if (Object.keys(changes).length) await tx('gift_event_recipients').where({ id: row.id }).update(changes);
    if (members) await setMembers(tx, row.id, members);
    emit('gift.event.changed', { uuid: row.event_uuid });
  });
}

/**
 * The occasion's outgoing gifts that are a recipient's (its own, or matched by their people)
 * and that the caller may see (visibleOrders): someone else's private idea or a surprise for
 * the caller is not theirs to count or delete.
 */
async function giftsOf(ctx: MemberCtx, row: RecipientRow) {
  const rows = (await db('gift_event_recipients').where({ event_id: row.event_id }).select('id')) as { id: number }[];
  const members = (await db('gift_event_recipient_members as m')
    .leftJoin('contacts', 'm.contact_id', 'contacts.id')
    .leftJoin('companies', 'm.company_id', 'companies.id')
    .whereIn('m.recipient_id', rows.map((r) => r.id))
    .select('m.recipient_id', 'contacts.uuid as contact_uuid', 'companies.uuid as company_uuid')) as {
    recipient_id: number;
    contact_uuid: string | null;
    company_uuid: string | null;
  }[];
  const list: ListRow[] = rows.map((r) => ({
    id: r.id,
    members: members
      .filter((m) => m.recipient_id === r.id)
      .flatMap((m) => (m.contact_uuid ? [contactKey(m.contact_uuid)] : m.company_uuid ? [groupKey(m.company_uuid)] : []))
  }));
  const orders = (await db('gift_orders')
    .modify(visibleOrders(ctx, await selfContactId(ctx)))
    .where({ 'gift_orders.event_id': row.event_id, 'gift_orders.order_type': 'outgoing' })
    .select('id', 'uuid', 'status', 'recipient_id', 'created_by')) as {
    id: number;
    uuid: string;
    status: string;
    recipient_id: number | null;
    created_by: number | null;
  }[];
  const people = await participantsOf(orders.map((o) => o.id));
  return orders.filter((o) => {
    const p = people.get(o.id);
    const keys = (p?.recipients ?? []).map((x) => (x.type === 'contact' ? contactKey(x.uuid) : groupKey(x.uuid)));
    return rowFor({ recipient_id: o.recipient_id, recipientKeys: keys }, list) === row.id;
  });
}

/**
 * DELETE /api/gifts/recipients/:uuid: off the list, with their ideas and gifts at the
 * occasion, ordered ones too (plans change; the page says how many go with them first). Only
 * the gifts the caller may see go: the others stay, and lose the row (recipient_id is SET
 * NULL), so the plan shows them under their recipients' people for those who see them.
 */
export async function deleteRecipient(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  const row = await findRecipient(ctx, uuid);
  await requirePermission(ctx, 'gifts.delete', row);
  const gifts = await giftsOf(ctx, row);
  const ids = gifts.map((g) => g.id);
  await withTx(ctx, async (tx, emit) => {
    const contacts = await peopleOn(tx, ids);
    if (ids.length) await tx('gift_orders').whereIn('id', ids).del();
    await tx('gift_event_recipients').where({ id: row.id }).del();
    if (ids.length) emit('gift.order.changed', { uuids: gifts.map((g) => g.uuid), contacts });
    emit('gift.event.changed', { uuid: row.event_uuid });
  });
}

// ── Fått ────────────────────────────────────────────────────────────────────

type Givers = { contacts: number[]; groups: number[] };

/**
 * Who a typed giver is: the people they were linked to the last time the same name was
 * typed («Mormor og morfar»), someone on the occasion's list by name, a group by name, or
 * people by name (each part of «Aud og Leif» one person, only when it is clear who).
 * Nobody when none of that fits; the name is kept and can be linked later.
 */
export async function matchGiver(ctx: MemberCtx, eventId: number, text: string): Promise<Givers | null> {
  const name = normalName(text);
  if (!name) return null;

  // 1. The same name, linked before.
  const typed = (await db('gift_orders')
    .where({ tenant_id: ctx.tenantId, order_type: 'incoming' })
    .whereNotNull('giver_name')
    .select('id', 'giver_name')
    .orderBy('id', 'desc')
    .limit(2000)) as { id: number; giver_name: string }[];
  const before = typed.filter((o) => normalName(o.giver_name) === name).map((o) => o.id);
  if (before.length) {
    const linked = (await db('gift_order_participants')
      .whereIn('order_id', before)
      .where('role', 'giver')
      .select('order_id', 'contact_id', 'company_id')) as { order_id: number; contact_id: number | null; company_id: number | null }[];
    const latest = before.find((id) => linked.some((l) => l.order_id === id));
    if (latest !== undefined) {
      const of = linked.filter((l) => l.order_id === latest);
      return {
        contacts: of.flatMap((l) => (l.contact_id ? [l.contact_id] : [])),
        groups: of.flatMap((l) => (l.company_id ? [l.company_id] : []))
      };
    }
  }

  const people = (await db('contacts')
    .modify(visibleContacts(ctx))
    .select('contacts.id', 'contacts.first_name', 'contacts.last_name', 'contacts.nickname')) as {
    id: number;
    first_name: string;
    last_name: string | null;
    nickname: string | null;
  }[];
  const byId = new Map(people.map((p) => [p.id, p]));

  // 2. Someone on the list, by the names they can be typed as.
  const listed = (await db('gift_event_recipients as r')
    .join('gift_event_recipient_members as m', 'm.recipient_id', 'r.id')
    .where('r.event_id', eventId)
    .select('r.id', 'r.label', 'm.contact_id', 'm.company_id')
    .orderBy(['r.id', 'm.position'])) as { id: number; label: string | null; contact_id: number | null; company_id: number | null }[];
  const rowIds = [...new Set(listed.map((l) => l.id))];
  for (const id of rowIds) {
    const of = listed.filter((l) => l.id === id);
    const persons = of.flatMap((l) => (l.contact_id && byId.get(l.contact_id) ? [byId.get(l.contact_id)!] : []));
    const names = [...namesFor(persons), ...(of[0]?.label ? [normalName(of[0].label)] : [])];
    if (names.includes(name)) {
      return {
        contacts: of.flatMap((l) => (l.contact_id ? [l.contact_id] : [])),
        groups: of.flatMap((l) => (l.company_id ? [l.company_id] : []))
      };
    }
  }

  // 3. A group by its name.
  const group = (await db('companies')
    .where('tenant_id', ctx.tenantId)
    .whereRaw('LOWER(name) = ?', [text.trim().toLocaleLowerCase('nb')])
    .first('id')) as { id: number } | undefined;
  if (group) return { contacts: [], groups: [group.id] };

  // 4. Each part one person: by full name or nickname, or a first name only one has.
  const listedIds = new Set(listed.flatMap((l) => (l.contact_id ? [l.contact_id] : [])));
  const found: number[] = [];
  for (const part of name.split(' & ')) {
    const full = people.filter(
      (p) => normalName(`${p.first_name} ${p.last_name ?? ''}`) === part || (p.nickname && normalName(p.nickname) === part)
    );
    let hits = full.length ? full : people.filter((p) => normalName(p.first_name) === part);
    if (hits.length > 1) hits = hits.filter((p) => listedIds.has(p.id));
    if (hits.length !== 1) return null;
    found.push(hits[0]!.id);
  }
  return { contacts: [...new Set(found)], groups: [] };
}

/**
 * POST /api/gifts/events/:uuid/received: one gift the family got per title, given (shared
 * with the family, as gifts that are history are). Answers with the new gifts and whether
 * the giver was found.
 */
export async function addReceived(anyCtx: Ctx, eventUuid: string, input: ReceivedInput) {
  const ctx = requireMember(anyCtx);
  const event = await findEvent(ctx, eventUuid);
  const [recipients, picked, product] = await Promise.all([
    contactIds(ctx, input.recipient_uuids),
    (async (): Promise<Givers | null> => {
      if (input.giver_uuids?.length || input.giver_company_uuids?.length) {
        const [contacts, groups] = await Promise.all([
          contactIds(ctx, input.giver_uuids),
          groupIds(ctx, input.giver_company_uuids)
        ]);
        return { contacts, groups };
      }
      return input.giver_text ? matchGiver(ctx, event.id, input.giver_text) : null;
    })(),
    input.product_uuid ? findProduct(ctx, input.product_uuid) : null
  ]);
  const giverName = input.giver_text?.trim() || null;
  return withTx(ctx, async (tx, emit) => {
    const uuids: string[] = [];
    const ids: number[] = [];
    for (const title of input.titles) {
      // Everything is a product: a typed title gets the product of that name.
      // «Penger 1000» is the product Penger, with 1000 as the price.
      const typed = product ? null : await productForTitle(ctx, tx, title, { amounts: true });
      if (typed?.made) emit('gift.product.changed', { uuid: typed.uuid });
      const uuid = uuidv4();
      const [id] = (await tx('gift_orders').insert({
        uuid,
        tenant_id: ctx.tenantId,
        event_id: event.id,
        title: typed?.amount?.title ?? title,
        price: typed?.amount?.price ?? null,
        status: 'given',
        order_type: 'incoming',
        visibility: 'shared',
        giver_name: giverName,
        product_id: product ? (product.id as number) : (typed?.id ?? null),
        created_by: ctx.userId
      })) as [number];
      const rows = [
        ...(picked?.contacts ?? []).map((contact_id) => ({ contact_id, company_id: null, role: 'giver' })),
        ...(picked?.groups ?? []).map((company_id) => ({ contact_id: null, company_id, role: 'giver' })),
        ...recipients.map((contact_id) => ({ contact_id, company_id: null, role: 'recipient' }))
      ].map((r) => ({ ...r, order_id: id }));
      if (rows.length) await tx('gift_order_participants').insert(rows);
      uuids.push(uuid);
      ids.push(id);
    }
    emit('gift.order.changed', { uuids, contacts: await peopleOn(tx, ids) });
    return { uuids, linked: Boolean(picked && (picked.contacts.length || picked.groups.length)) };
  });
}

/**
 * PUT /api/gifts/events/:uuid/givers: a giver typed in «Fått» becomes people or groups, on
 * every gift from them at the occasion. The typed name stays (it is what the family calls
 * them) and is remembered: the next time it is typed, it finds the same people.
 */
export async function linkGiver(anyCtx: Ctx, eventUuid: string, input: GiverLinkInput): Promise<void> {
  const ctx = requireMember(anyCtx);
  const event = await findEvent(ctx, eventUuid);
  const [contacts, groups] = await Promise.all([contactIds(ctx, input.giver_uuids), groupIds(ctx, input.giver_company_uuids)]);
  const name = normalName(input.giver_name);
  const orders = (
    (await db('gift_orders')
      .where({ tenant_id: ctx.tenantId, event_id: event.id, order_type: 'incoming' })
      .whereNotNull('giver_name')
      .select('id', 'uuid', 'giver_name')) as { id: number; uuid: string; giver_name: string }[]
  ).filter((o) => normalName(o.giver_name) === name);
  if (!orders.length) throw new NotFoundError('No gifts from that giver');
  const ids = orders.map((o) => o.id);
  await withTx(ctx, async (tx, emit) => {
    const before = await peopleOn(tx, ids);
    await tx('gift_order_participants').whereIn('order_id', ids).where('role', 'giver').del();
    const rows = ids.flatMap((order_id) => [
      ...contacts.map((contact_id) => ({ order_id, contact_id, company_id: null, role: 'giver' })),
      ...groups.map((company_id) => ({ order_id, contact_id: null, company_id, role: 'giver' }))
    ]);
    if (rows.length) await tx('gift_order_participants').insert(rows);
    emit('gift.order.changed', { uuids: orders.map((o) => o.uuid), contacts: [...new Set([...before, ...(await peopleOn(tx, ids))])] });
  });
}

/** POST /api/gifts/orders/:uuid/image: a photo of the gift itself (a received one, say). */
export async function saveOrderImage(anyCtx: Ctx, uuid: string, file: { path: string }) {
  const ctx = requireMember(anyCtx);
  const order = await findVisibleOrder(ctx, uuid);
  const subDir = `gifts/${order.uuid}`;
  const { filePath } = (await processImage(file.path, subDir, `gift_${Date.now()}`)) as { filePath: string };
  const imageUrl = `/uploads/${subDir}/${path.basename(filePath)}`;
  await withTx(ctx, async (tx, emit) => {
    await tx('gift_orders').where({ id: order.id }).update({ image_url: imageUrl });
    emit('gift.order.changed', { uuids: [uuid], contacts: await peopleOn(tx, [order.id]) });
  });
  return { image_url: imageUrl };
}

// ── Products ────────────────────────────────────────────────────────────────

/**
 * POST /api/gifts/products/:uuid/merge: two products that are the same thing become one.
 * The gifts, wishes and shop links of this one move to `into`, which keeps its own name and
 * gets this one's picture, link and price where it has none; this one is deleted («slette
 * gaver», as deleting a product).
 */
export async function mergeProducts(anyCtx: Ctx, uuid: string, intoUuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  const [from, into] = await Promise.all([findProduct(ctx, uuid), findProduct(ctx, intoUuid)]);
  if (from.id === into.id) throw new ConflictError('A product cannot be merged with itself');
  await requirePermission(ctx, 'gifts.delete', { created_by: from.created_by as number | null });
  const fill: Record<string, unknown> = {};
  for (const key of ['image_url', 'url', 'default_price', 'description'] as const) {
    if (into[key] == null && from[key] != null) fill[key] = from[key];
  }
  await withTx(ctx, async (tx, emit) => {
    const orders = (await tx('gift_orders').where({ product_id: from.id }).select('id', 'uuid')) as { id: number; uuid: string }[];
    await tx('gift_orders').where({ product_id: from.id }).update({ product_id: into.id });
    await tx('gift_wishlist_items').where({ product_id: from.id }).update({ product_id: into.id });
    await tx('gift_product_links').where({ product_id: from.id }).update({ product_id: into.id });
    if (Object.keys(fill).length) await tx('gift_products').where({ id: into.id }).update(fill);
    await tx('gift_products').where({ id: from.id }).del();
    emit('gift.product.changed', { uuid });
    emit('gift.product.changed', { uuid: intoUuid });
    if (orders.length) {
      emit('gift.order.changed', { uuids: orders.map((o) => o.uuid), contacts: await peopleOn(tx, orders.map((o) => o.id)) });
    }
  });
}
