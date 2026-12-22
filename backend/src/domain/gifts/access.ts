// Who sees which gift (docs/conventions.md, One place per thing, docs/security-access.md «Gifts are secret from their
// recipients»). Two rules, both here and nowhere else:
//
// 1. A private gift (an idea, by default) is seen only by whoever made it. A shared gift is
//    seen by the family.
// 2. The surprise rule (hideOwnSurprises): a gift for the caller is not there for them until
//    the occasion is over, from the day after its date. A gift without a dated occasion stays
//    hidden until it is given. A gift the family got (order_type incoming, «Fått») is never a
//    surprise: it is written down once it has been received. «For the caller» is their own contact (the user's linked
//    contact in the household) as a recipient on the gift, in a group that is, in the plan's
//    recipient the gift is for (a couple, a household), or as the occasion's honoree. Who
//    made the gift, and a giver on it, know it already. Admins are not exempt: the secret is
//    about the person, not the role.
//
// Every read of gift_orders for a member goes through visibleOrders (or hideOwnSurprises),
// v1's routes too; products, wishes, the plan's recipient rows and the export use the other
// helpers below, so a surprise leaves no title, product, price, count or mark behind.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import { getLinkedContactId } from '../../utils/tenant.js';
import type { MemberCtx } from '../contacts/access.ts';

/** The caller's own contact in the tenant, or null. */
export async function selfContactId(ctx: MemberCtx): Promise<number | null> {
  return (await getLinkedContactId(ctx.userId, ctx.tenantId)) as number | null;
}

/** Gifts the caller may see. `selfId` is the caller's contact (selfContactId). */
export function visibleOrders(ctx: MemberCtx, selfId: number | null, table = 'gift_orders') {
  return (query: Knex.QueryBuilder) => {
    query.where(`${table}.tenant_id`, ctx.tenantId);
    query.where((w) => {
      w.where((own) => own.where(`${table}.visibility`, 'private').where(`${table}.created_by`, ctx.userId));
      w.orWhereIn(`${table}.visibility`, ['shared', 'family']);
    });
    query.modify(hideOwnSurprises(ctx, selfId, table));
  };
}

// ── The surprise rule ───────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Today, as a calendar day (YYYY-MM-DD), for the surprise rule. Households have no time zone
 * of their own, so it is the server's (TZ, Europe/Oslo in docker-compose.yml).
 */
export function surpriseToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The calendar day of a DATE column: the driver reads it as midnight in the server's zone. */
function calendarDay(value: Date | string): string {
  if (typeof value === 'string') return value.slice(0, 10);
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

/** Whether an occasion on this day is over, so its gifts are no longer a secret. */
export function isRevealed(eventDate: Date | string | null | undefined): boolean {
  return eventDate != null && calendarDay(eventDate) < surpriseToday();
}

/** The groups the caller's contact is in now: a gift to one of them is for the caller too. */
function groupsOf(ctx: MemberCtx, selfId: number) {
  return db('contact_companies')
    .select('company_id')
    .where({ contact_id: selfId, tenant_id: ctx.tenantId })
    .where((w) => w.whereNull('end_date').orWhere('end_date', '>=', surpriseToday()));
}

/** The caller's contact and the groups it is in, for rules that run in code. */
export async function surpriseSubject(ctx: MemberCtx): Promise<{ selfId: number | null; groups: Set<number> }> {
  const selfId = await selfContactId(ctx);
  if (selfId === null) return { selfId, groups: new Set() };
  const rows = (await groupsOf(ctx, selfId)) as { company_id: number }[];
  return { selfId, groups: new Set(rows.map((r) => r.company_id)) };
}

/**
 * The condition «this gift is a surprise for the caller», on the gift_orders row `t`: a gift
 * the family gives (not one it got), they did not make it and do not give it, it is for them,
 * and its occasion is not over.
 */
function ownSurprise(ctx: MemberCtx, selfId: number, t: string) {
  const day = surpriseToday();
  const exists = (table: string) => db(table).select(db.raw('1'));
  return (w: Knex.QueryBuilder) => {
    w.where((given) => given.whereNull(`${t}.order_type`).orWhere(`${t}.order_type`, '<>', 'incoming'))
      .where(`${t}.created_by`, '<>', ctx.userId)
      .whereNotExists(
        exists('gift_order_participants as own_giver')
          .whereRaw(`own_giver.order_id = ${t}.id`)
          .where({ 'own_giver.role': 'giver', 'own_giver.contact_id': selfId })
      )
      .where((forMe) =>
        forMe
          .whereExists(
            exists('gift_order_participants as for_me')
              .whereRaw(`for_me.order_id = ${t}.id`)
              .where('for_me.role', 'recipient')
              .where((m) => m.where('for_me.contact_id', selfId).orWhereIn('for_me.company_id', groupsOf(ctx, selfId)))
          )
          .orWhereExists(
            exists('gift_event_recipient_members as on_row')
              .whereRaw(`on_row.recipient_id = ${t}.recipient_id`)
              .where((m) => m.where('on_row.contact_id', selfId).orWhereIn('on_row.company_id', groupsOf(ctx, selfId)))
          )
          .orWhereExists(
            exists('gift_event_honorees as honoured')
              .whereRaw(`honoured.event_id = ${t}.event_id`)
              .where('honoured.contact_id', selfId)
          )
      )
      .whereNot((revealed) =>
        revealed
          .whereExists(
            exists('gift_events as passed')
              .whereRaw(`passed.id = ${t}.event_id`)
              .whereNotNull('passed.event_date')
              .where('passed.event_date', '<', day)
          )
          .orWhere((undated) =>
            undated
              .where(`${t}.status`, 'given')
              .whereNotExists(
                exists('gift_events as dated').whereRaw(`dated.id = ${t}.event_id`).whereNotNull('dated.event_date')
              )
          )
      );
  };
}

/**
 * Leaves out the gifts that are a surprise for the caller (rule 2 above). visibleOrders
 * applies it; use it on its own only where the private rule does not apply.
 */
export function hideOwnSurprises(ctx: MemberCtx, selfId: number | null, table = 'gift_orders') {
  return (query: Knex.QueryBuilder) => {
    if (selfId === null) return;
    query.whereNot(ownSurprise(ctx, selfId, table));
  };
}

/**
 * Products the caller may see: the family's, but not one that a surprise for them uses,
 * unless they made it, a gift they may see uses it, or it is on a wishlist.
 */
export function visibleProducts(ctx: MemberCtx, selfId: number | null, table = 'gift_products') {
  return (query: Knex.QueryBuilder) => {
    query.where(`${table}.tenant_id`, ctx.tenantId);
    if (selfId === null) return;
    query.whereNot((secret) =>
      secret
        .where(`${table}.created_by`, '<>', ctx.userId)
        .whereExists(
          db('gift_orders as surprise_use')
            .select(db.raw('1'))
            .whereRaw(`surprise_use.product_id = ${table}.id`)
            .where('surprise_use.tenant_id', ctx.tenantId)
            .where(ownSurprise(ctx, selfId, 'surprise_use'))
        )
        .whereNotExists(
          db('gift_orders as seen_use')
            .select(db.raw('1'))
            .whereRaw(`seen_use.product_id = ${table}.id`)
            .modify(visibleOrders(ctx, selfId, 'seen_use'))
        )
        .whereNotExists(
          db('gift_wishlist_items as wished').select(db.raw('1')).whereRaw(`wished.product_id = ${table}.id`)
        )
    );
  };
}

/**
 * Wishes on the caller's own lists whose mark would give a surprise away: chosen for a gift
 * they may not see, or marked as got by someone else without one. They are shown to the
 * caller as open wishes (no is_fulfilled, no chosen gift), and the caller cannot undo the
 * mark. When they mark one as got themselves, it is theirs and no longer secret: their own
 * «I have it» gives nothing away (fulfilled_by is them). Their ids. `handMarks: false` leaves out the marks made by hand (no gift, so no day
 * to wait for): the owner may see those on their own list when they ask for them («Vis det
 * som er kjøpt», GET /api/gifts/wishlists/:uuid?bought=1).
 */
export async function secretWishIds(
  ctx: MemberCtx,
  selfId: number | null,
  { handMarks = true }: { handMarks?: boolean } = {}
): Promise<Set<number>> {
  if (selfId === null) return new Set();
  const ids = (await db('gift_wishlist_items as w')
    .join('gift_wishlists as l', 'w.wishlist_id', 'l.id')
    .where({ 'l.tenant_id': ctx.tenantId, 'l.contact_id': selfId })
    .where((secret) =>
      secret
        .where((chosen) =>
          chosen
            .whereNotNull('w.fulfilled_by_order_id')
            .where((by) => by.whereNull('w.fulfilled_by').orWhere('w.fulfilled_by', '<>', ctx.userId))
            .whereNotExists(
              db('gift_orders')
                .select(db.raw('1'))
                .whereRaw('gift_orders.id = w.fulfilled_by_order_id')
                .modify(visibleOrders(ctx, selfId))
            )
        )
        .orWhere((marked) =>
          handMarks
            ? marked
                .where('w.is_fulfilled', true)
                .whereNull('w.fulfilled_by_order_id')
                .where((by) => by.whereNull('w.fulfilled_by').orWhere('w.fulfilled_by', '<>', ctx.userId))
            : marked.whereRaw('1 = 0')
        )
    )
    .pluck('w.id')) as number[];
  return new Set(ids);
}

/**
 * The plan's recipient rows (gift_event_recipients) with the caller in them, on occasions
 * that are not over: their budget and comment are about a surprise. Their ids.
 */
export async function secretRecipientRows(ctx: MemberCtx, selfId: number | null): Promise<Set<number>> {
  if (selfId === null) return new Set();
  const ids = (await db('gift_event_recipients as r')
    .join('gift_events as e', 'r.event_id', 'e.id')
    .where('r.tenant_id', ctx.tenantId)
    .where((open) => open.whereNull('e.event_date').orWhere('e.event_date', '>=', surpriseToday()))
    .whereExists(
      db('gift_event_recipient_members as m')
        .select(db.raw('1'))
        .whereRaw('m.recipient_id = r.id')
        .where((w) => w.where('m.contact_id', selfId).orWhereIn('m.company_id', groupsOf(ctx, selfId)))
    )
    .pluck('r.id')) as number[];
  return new Set(ids);
}

// ── Portal guests ───────────────────────────────────────────────────────────

/**
 * The wishes a portal guest sees (docs/portal.md «Ønskelister»), on gift_wishlist_items `t`.
 * Never one kept for the household («Bare hjemme»). On `lists` (the default lists of the
 * guest's people) only the open ones, as on a share link. On `ownList` (the guest's own) also
 * those whose mark would give a surprise away, shown as open, as on a member's own list: marked
 * by hand, or fulfilled by a gift whose occasion is not over. A gift the family got, one whose
 * dated occasion is over, or an undated one that was given, is known to them, so that wish
 * is gone.
 */
export function guestWishes(tenantId: number, lists: readonly number[], ownList: number | null, t = 'gift_wishlist_items') {
  return (query: Knex.QueryBuilder) => {
    query.where(`${t}.on_shared_links`, true).where((w) => {
      w.where((open) => open.whereIn(`${t}.wishlist_id`, [...lists, ...(ownList === null ? [] : [ownList])]).where(`${t}.is_fulfilled`, false));
      if (ownList === null) return;
      w.orWhere((own) =>
        own.where(`${t}.wishlist_id`, ownList).whereNotExists(
          db('gift_orders as known')
            .select(db.raw('1'))
            .leftJoin('gift_events as known_event', 'known_event.id', 'known.event_id')
            .whereRaw(`known.id = ${t}.fulfilled_by_order_id`)
            .where('known.tenant_id', tenantId)
            .where((revealed) =>
              revealed
                .where('known.order_type', 'incoming')
                .orWhere((passed) =>
                  passed.whereNotNull('known_event.event_date').where('known_event.event_date', '<', surpriseToday())
                )
                .orWhere((given) => given.where('known.status', 'given').whereNull('known_event.event_date'))
            )
        )
      );
    });
  };
}

/**
 * Everything the surprise rule hides from the caller, for the export: gifts, products,
 * wish marks and the plan's rows about them. Empty for someone with no contact.
 */
export async function surpriseSecrets(ctx: MemberCtx) {
  const selfId = await selfContactId(ctx);
  if (selfId === null) {
    return {
      orders: new Set<number>(),
      products: new Set<number>(),
      wishes: new Set<number>(),
      rows: new Set<number>(),
      notes: new Set<number>()
    };
  }
  const [orders, products, wishes, rows, notes] = await Promise.all([
    db('gift_orders as o')
      .where('o.tenant_id', ctx.tenantId)
      .where(ownSurprise(ctx, selfId, 'o'))
      .pluck('o.id') as Promise<number[]>,
    db('gift_products as p')
      .where('p.tenant_id', ctx.tenantId)
      .whereNotIn('p.id', db('gift_products as q').select('q.id').modify(visibleProducts(ctx, selfId, 'q')))
      .pluck('p.id') as Promise<number[]>,
    secretWishIds(ctx, selfId),
    secretRecipientRows(ctx, selfId),
    // The gift note about the caller, or a group they are in, is not theirs to read (domain/gifts/notes.ts).
    db('gift_notes')
      .where('tenant_id', ctx.tenantId)
      .where((w) => w.where('contact_id', selfId).orWhereIn('company_id', groupsOf(ctx, selfId)))
      .pluck('id') as Promise<number[]>
  ]);
  return { orders: new Set(orders), products: new Set(products), wishes, rows, notes: new Set(notes) };
}

/**
 * What a merge report (people or groups) must not count for the caller, though the merge
 * moves it all: gifts they may not see (someone else's private idea, a surprise for them), the
 * plan's rows about a surprise for them, and who they are, for the gift notes about them or
 * a group they are in.
 */
export async function hiddenFromMergeReport(ctx: MemberCtx) {
  const { selfId, groups } = await surpriseSubject(ctx);
  const [orders, rows] = await Promise.all([
    db('gift_orders as o')
      .where('o.tenant_id', ctx.tenantId)
      .whereNotIn('o.id', db('gift_orders').select('gift_orders.id').modify(visibleOrders(ctx, selfId)))
      .pluck('o.id') as Promise<number[]>,
    secretRecipientRows(ctx, selfId)
  ]);
  return { selfId, groups, orders: new Set(orders), rows };
}
export type HiddenFromMergeReport = Awaited<ReturnType<typeof hiddenFromMergeReport>>;

/**
 * The family's own contacts: members with a login and those without (small
 * children), as /api/auth/household lists them. A gift from one of them is
 * «fra dere».
 */
export async function familyContactIds(ctx: MemberCtx): Promise<Set<number>> {
  const rows = (await db('tenant_members')
    .join('users', 'users.id', 'tenant_members.user_id')
    .where('tenant_members.tenant_id', ctx.tenantId)
    .whereNotNull('tenant_members.linked_contact_id')
    .where((q) => q.where('users.is_active', true).orWhereNull('users.email'))
    .select('tenant_members.linked_contact_id as id')) as { id: number }[];
  return new Set(rows.map((r) => r.id));
}
