// «Snart» on the home page: birthdays of people close to you, yearly life
// events, and gift occasions in the next weeks. Read only; birthdays and life
// events are written by contacts, gift events by gifts (plan phase 5), which
// may later give a richer gift status than the minimal one here. A person set to «Aldri»
// for birthday or anniversary notifications is left out of those here too.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type { BirthdayGift, Upcoming, UpcomingItem, UpcomingQuery } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError } from '../../platform/errors.ts';
import { requireMember, type MemberCtx } from '../contacts/access.ts';
import { loadCircle } from '../contacts/queries.ts';
import { selfContactId, visibleOrders } from '../gifts/access.ts';
import { mutedContacts } from '../notifications/queries.ts';
import { addDays, formatDay, parseDay } from '../posts/memories.ts';
import { ancestorIds, loadGroupTree } from '../../utils/group-tree.js';

/**
 * The first day on or after `from` with this month and day, if it falls
 * before `from + days`. 29 February is the 28th in other years.
 */
export function nextOccurrence(month: number, day: number, from: Date, days: number): Date | null {
  for (const year of [from.getFullYear(), from.getFullYear() + 1]) {
    const leap = new Date(year, 1, 29).getMonth() === 1;
    const date = new Date(year, month - 1, month === 2 && day === 29 && !leap ? 28 : day);
    if (date >= from && date < addDays(from, days)) return date;
  }
  return null;
}

/**
 * Orders that count: not cancelled, and ones the caller may see by the gifts
 * rule (domain/gifts/access.ts), so a surprise for you is not counted for you.
 */
function countedOrders(ctx: MemberCtx, selfId: number | null) {
  return (q: Knex.QueryBuilder) => {
    q.modify(visibleOrders(ctx, selfId)).whereNot('gift_orders.status', 'cancelled');
  };
}

const BOUGHT = new Set(['purchased', 'wrapped', 'given']);

/** Birthday gift events in the window: honoree, day and what is on them. */
async function birthdayGifts(ctx: MemberCtx, selfId: number | null, from: Date, to: Date) {
  const events = (await db('gift_events')
    .where({ tenant_id: ctx.tenantId, event_type: 'birthday' })
    .where('event_date', '>=', addDays(from, -7))
    .where('event_date', '<', addDays(to, 7))
    .select('id', 'event_date', 'honoree_contact_id')) as {
    id: number;
    event_date: Date;
    honoree_contact_id: number | null;
  }[];
  if (!events.length) return [];
  const ids = events.map((e) => e.id);
  const [honorees, orders] = await Promise.all([
    db('gift_event_honorees').whereIn('event_id', ids).select('event_id', 'contact_id') as Promise<
      { event_id: number; contact_id: number }[]
    >,
    db('gift_orders')
      .whereIn('event_id', ids)
      .modify(countedOrders(ctx, selfId))
      .select('event_id', 'status') as Promise<{ event_id: number; status: string }[]>
  ]);
  return events.map((e) => {
    const on = orders.filter((o) => o.event_id === e.id);
    const gift: BirthdayGift = on.some((o) => BOUGHT.has(o.status)) ? 'bought' : on.length ? 'idea' : 'none';
    const people = new Set(honorees.filter((h) => h.event_id === e.id).map((h) => h.contact_id));
    if (e.honoree_contact_id !== null) people.add(e.honoree_contact_id);
    return { date: e.event_date, people, gift };
  });
}

const DAY = 86_400_000;

type Circle = Awaited<ReturnType<typeof loadCircle>>;

type GroupDateRow = {
  id: number;
  title: string;
  date: string;
  time: string | null;
  note: string | null;
  company_id: number;
  uuid: string;
  name: string;
  type: string;
};

/**
 * Dates of the groups you or your family are in (a subgroup counts: Ella in 3B gets Lilleby
 * skole's dates) and the groups you follow, with the dates of the groups above them. Each
 * says who of your family is in the group, for «Ellas klasse, 3B».
 */
async function groupDates(ctx: MemberCtx, circle: Circle, from: Date, to: Date): Promise<UpcomingItem[]> {
  const rows = (await db('group_dates')
    .join('companies', 'group_dates.company_id', 'companies.id')
    .where('group_dates.tenant_id', ctx.tenantId)
    .where('group_dates.date', '>=', formatDay(from))
    .where('group_dates.date', '<', formatDay(to))
    .select(
      'group_dates.id',
      'group_dates.title',
      db.raw("DATE_FORMAT(group_dates.`date`, '%Y-%m-%d') as `date`"),
      db.raw("TIME_FORMAT(group_dates.`time`, '%H:%i') as `time`"),
      'group_dates.note',
      'group_dates.company_id',
      'companies.uuid',
      'companies.name',
      'companies.type'
    )
    .orderBy([{ column: 'group_dates.time' }, { column: 'group_dates.id' }])) as GroupDateRow[];
  if (!rows.length) return [];

  const tree = await loadGroupTree(ctx.tenantId);
  const upFrom = (id: number) => [id, ...(ancestorIds(tree, id) as number[])];
  const shown = new Set<number>();
  const familyIn = new Map<number, Set<number>>();
  for (const m of circle.memberships) {
    if (!circle.closeness.family.has(m.contactId) || !circle.people.has(m.contactId)) continue;
    for (const id of upFrom(m.groupId)) {
      shown.add(id);
      if (m.contactId === circle.selfId) continue;
      const set = familyIn.get(id) ?? new Set<number>();
      set.add(m.contactId);
      familyIn.set(id, set);
    }
  }
  for (const g of circle.groups) if (g.is_followed) for (const id of upFrom(g.id)) shown.add(id);

  const rank = (id: number) => circle.closeness.family.get(id) ?? 0;
  return rows
    .filter((r) => shown.has(r.company_id))
    .map((r) => ({
      kind: 'group_date' as const,
      date: r.date,
      event: { id: r.id, title: r.title, time: r.time, note: r.note },
      group: { uuid: r.uuid, name: r.name, type: r.type },
      family: [...(familyIn.get(r.company_id) ?? [])]
        .sort((a, b) => rank(a) - rank(b))
        .flatMap((id) => {
          const p = circle.people.get(id);
          return p ? [{ uuid: p.uuid, first_name: p.first_name, last_name: p.last_name }] : [];
        })
    }));
}

/** GET /api/calendar/upcoming */
export async function upcoming(anyCtx: Ctx, query: UpcomingQuery): Promise<Upcoming> {
  const ctx = requireMember(anyCtx);
  const now = new Date();
  const from = query.from ? parseDay(query.from) : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!from) throw new AppError('Invalid from', 400);
  const { days } = query;
  const to = addDays(from, days);
  const selfId = await selfContactId(ctx);

  const [circle, muted, lifeEvents, giftEvents, gifts] = await Promise.all([
    loadCircle(ctx),
    mutedContacts(ctx.userId, ctx.tenantId, ['birthday', 'anniversary']),
    db('life_events')
      .join('life_event_types', 'life_events.event_type_id', 'life_event_types.id')
      .where('life_events.tenant_id', ctx.tenantId)
      .where('life_events.remind_annually', true)
      .select(
        'life_events.id',
        'life_events.contact_id',
        'life_events.event_date',
        'life_event_types.name as event_type'
      ) as Promise<{ id: number; contact_id: number; event_date: Date; event_type: string }[]>,
    db('gift_events')
      .where('tenant_id', ctx.tenantId)
      .whereNot('event_type', 'birthday')
      .where('event_date', '>=', from)
      .where('event_date', '<', to)
      .select('id', 'uuid', 'name', 'event_type', 'event_date') as Promise<
      { id: number; uuid: string; name: string; event_type: string; event_date: Date }[]
    >,
    birthdayGifts(ctx, selfId, from, to)
  ]);

  const person = (id: number) => {
    const c = circle.people.get(id);
    return c ? { uuid: c.uuid, first_name: c.first_name, last_name: c.last_name, avatar: c.avatar } : null;
  };
  const items: UpcomingItem[] = [];

  // Birthdays: close people only (most people are acquaintances), not yourself or the dead.
  // Not those you never want a birthday notification about, under «Alle» either.
  const mutedBirthdays = muted.get('birthday');
  const mutedYearly = muted.get('anniversary');
  for (const c of circle.contacts) {
    if (c.id === circle.selfId || c.deceased_date || !c.birth_day || !c.birth_month) continue;
    if (mutedBirthdays?.has(c.id)) continue;
    if (query.scope !== 'all' && !circle.closeness.isClose(c.id)) continue;
    const date = nextOccurrence(c.birth_month, c.birth_day, from, days);
    const who = person(c.id);
    if (!date || !who) continue;
    // A gift event for them within a week of the day (a party on the weekend)
    const event = gifts.find((g) => g.people.has(c.id) && Math.abs(g.date.getTime() - date.getTime()) <= 7 * DAY);
    items.push({
      kind: 'birthday',
      date: formatDay(date),
      person: who,
      age: c.birth_year ? date.getFullYear() - c.birth_year : null,
      context: circle.contextOf(c.id),
      gift: event?.gift ?? null
    });
  }

  // Yearly life events (married, engaged …) for people you can see, not those you never want
  // an anniversary notification about (it is about the event's own person, as there)
  const shared = lifeEvents.length
    ? ((await db('life_event_contacts')
        .whereIn(
          'life_event_id',
          lifeEvents.map((e) => e.id)
        )
        .select('life_event_id', 'contact_id')) as { life_event_id: number; contact_id: number }[])
    : [];
  for (const e of lifeEvents) {
    if (mutedYearly?.has(e.contact_id)) continue;
    const who = person(e.contact_id);
    const start = new Date(e.event_date);
    const date = nextOccurrence(start.getMonth() + 1, start.getDate(), from, days);
    if (!who || !date) continue;
    const years = date.getFullYear() - start.getFullYear();
    if (years < 1) continue;
    const other = shared
      .filter((l) => l.life_event_id === e.id && l.contact_id !== e.contact_id)
      .map((l) => person(l.contact_id))
      .find((p) => p !== null);
    items.push({
      kind: 'anniversary',
      date: formatDay(date),
      person: who,
      with: other ? { uuid: other.uuid, first_name: other.first_name, last_name: other.last_name } : null,
      years,
      event_type: e.event_type
    });
  }

  // Gift occasions (Christmas …): how many outgoing presents are bought
  if (giftEvents.length) {
    const orders = (await db('gift_orders')
      .where('order_type', 'outgoing')
      .whereIn(
        'event_id',
        giftEvents.map((e) => e.id)
      )
      .modify(countedOrders(ctx, selfId))
      .select('event_id', 'status')) as { event_id: number; status: string }[];
    for (const e of giftEvents) {
      const on = orders.filter((o) => o.event_id === e.id);
      items.push({
        kind: 'gift_event',
        date: formatDay(new Date(e.event_date)),
        event: { uuid: e.uuid, name: e.name, event_type: e.event_type },
        gifts: { ready: on.filter((o) => BOUGHT.has(o.status)).length, total: on.length }
      });
    }
  }

  items.push(...(await groupDates(ctx, circle, from, to)));

  // On the same day: birthdays, anniversaries, group dates (by time), then gift occasions
  const ORDER: Record<UpcomingItem['kind'], number> = { birthday: 0, anniversary: 1, group_date: 2, gift_event: 3 };
  items.sort((a, b) => a.date.localeCompare(b.date) || ORDER[a.kind] - ORDER[b.kind]);
  return { from: formatDay(from), days, items };
}
