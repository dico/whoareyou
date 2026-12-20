// Gifts in words: statuses, occasions, who a gift is from, the hints on the plan and the
// history's insight. The rules (who is on the plan, what is similar) are the backend's
// (domain/gifts/insight.ts); this only phrases them, so it can be unit tested.
import type {
  GiftCard,
  GiftEventType,
  GiftInsight,
  GiftOccasion,
  GiftParticipant,
  GiftProductDetail,
  GiftStatus,
  HistoryGroup,
  NearOccasion,
  PlanPerson,
  PlanState,
  WishlistItem
} from '#contracts';
import type { Component } from 'svelte';
import CalendarDays from '@lucide/svelte/icons/calendar-days';
import Cake from '@lucide/svelte/icons/cake';
import Heart from '@lucide/svelte/icons/heart';
import Snowflake from '@lucide/svelte/icons/snowflake';
import { t, tHtml } from '#lib/i18n/i18n.svelte.ts';
import {
  daysBetween,
  formatDayMonth,
  formatList,
  formatLongDate,
  parseDay
} from '#lib/ui/format.ts';

export const STATUSES: readonly GiftStatus[] = [
  'idea',
  'planned',
  'reserved',
  'purchased',
  'wrapped',
  'given',
  'cancelled'
];

export function statusLabel(status: GiftStatus): string {
  return t(`gifts.statuses.${status}`);
}

/** Ideas look like ideas, anything bought looks done. */
export function statusTone(status: GiftStatus): 'idea' | 'ok' | 'none' {
  if (status === 'idea' || status === 'planned' || status === 'reserved') return 'idea';
  if (status === 'cancelled') return 'none';
  return 'ok';
}

/** The first name of a person, or a group's name. */
export function participantName(p: GiftParticipant): string {
  return p.type === 'contact' ? p.first_name : p.name;
}

/** «Aud og Leif» */
export function namesOf(list: readonly GiftParticipant[]): string {
  return formatList(list.map(participantName));
}

/**
 * A gift the family gives to someone in the household, not given yet, is a surprise: whom it
 * is for («Ailo»), so it is blurred until «Vis» (Secret); null for any other gift.
 */
export function surpriseFor(
  g: Pick<GiftCard, 'order_type' | 'status' | 'recipients'>,
  household: ReadonlySet<string>
): string | null {
  if (g.order_type !== 'outgoing' || g.status === 'given') return null;
  const theirs = g.recipients.filter((p) => household.has(p.uuid));
  return theirs.length ? namesOf(theirs) : null;
}

/**
 * A suggestion («Forslag»): a gift we give with no recipient, person or group, yet. It is not a
 * gift (the owner's note, 12 Dec): a product's «Brukt i …» and history leave it out.
 */
export function isSuggestion(o: Pick<GiftCard, 'order_type' | 'recipients'>): boolean {
  return o.order_type === 'outgoing' && o.recipients.length === 0;
}

/**
 * A product's suggestions as one quiet line, by occasion («Forslag til Jul 2026»), as on the
 * product's page; null when none has an occasion.
 */
export function suggestionLine(list: readonly { event_name: string | null }[]): string | null {
  const names = [...new Set(list.flatMap((o) => (o.event_name ? [o.event_name] : [])))];
  return names.length ? t('gifts.productPage.suggestedIn', { names: names.join(', ') }) : null;
}

/** A gift in a product's history (its detail's `orders`) as a gift card, for the gift's panel. */
export function orderGift(
  o: GiftProductDetail['orders'][number],
  product: Pick<GiftProductDetail['product'], 'uuid' | 'image_url' | 'is_amount'>
): GiftCard {
  return {
    uuid: o.uuid,
    title: o.title,
    status: o.status,
    order_type: o.order_type,
    price: o.price,
    image: product.image_url,
    product_uuid: product.uuid,
    amount: product.is_amount,
    event_uuid: o.event_uuid,
    from_wishlist: false,
    ours: o.order_type === 'outgoing',
    notes: o.notes,
    visibility: o.visibility,
    giver_name: o.giver_name,
    shop: null,
    givers: o.givers,
    recipients: o.recipients
  };
}

/** Who a gift is from, for «fra …»: the family is «dere». */
export function fromText(gift: GiftCard): string {
  if (gift.ours) return t('gifts.hist.us');
  return gift.givers.length ? namesOf(gift.givers) : t('gifts.hist.unknown');
}

/** «om 21 dager», «i morgen», «i dag», or the date when it has been. */
export function whenText(day: string, now: Date = new Date()): string {
  const date = parseDay(day);
  const days = daysBetween(now, date);
  if (days === 0) return t('gifts.when.today');
  if (days === 1) return t('gifts.when.tomorrow');
  if (days > 1) return t('gifts.when.inDays', { days });
  return formatLongDate(date);
}

/** «24. desember · om 21 dager» */
export function occasionLine(o: GiftOccasion, now: Date = new Date()): string {
  if (!o.date) return t(`gifts.types.${o.event_type}`);
  const date = parseDay(o.date);
  const days = daysBetween(now, date);
  if (days < 0) return formatLongDate(date);
  return `${formatLongDate(date, false)} · ${whenText(o.date, now)}`;
}

/** «Jul 2026 · 24. des», for the occasion picker. */
export function occasionLabel(o: GiftOccasion): string {
  return o.date ? `${o.name} · ${formatDayMonth(parseDay(o.date))}` : o.name;
}

/** «Jul om 21 dager», for the gift card on a person page. */
export function nearText(o: NearOccasion): string {
  const what =
    o.kind === 'event'
      ? (o.name ?? '')
      : t(o.kind === 'christmas' ? 'gifts.types.christmas' : 'gifts.types.birthday');
  if (o.days === 0) return t('gifts.card.today', { what });
  if (o.days === 1) return t('gifts.card.tomorrow', { what });
  return t('gifts.card.inDays', { what, days: o.days });
}

/** «I fjor: Kaffekvern fra dere», or the year when it was longer ago. */
export function lastHint(
  last: NonNullable<PlanPerson['last']>,
  occasion: GiftOccasion | null
): string {
  const year = last.date ? Number(last.date.slice(0, 4)) : null;
  const occasionYear = occasion?.date
    ? Number(occasion.date.slice(0, 4))
    : new Date().getFullYear();
  if (year === occasionYear - 1) return t('gifts.plan.lastYear', { title: last.title });
  return year ? t('gifts.plan.lastIn', { year, title: last.title }) : last.title;
}

/** «Lego Minecraft Grotten · fra ønskelisten», plus how many more. */
export function giftHint(gifts: readonly GiftCard[]): string {
  const first = gifts[0];
  if (!first) return '';
  const parts = [first.title];
  if (first.from_wishlist) parts.push(t('gifts.plan.fromWishlist'));
  const more = gifts.length > 1 ? ` +${gifts.length - 1}` : '';
  return parts.join(' · ') + more;
}

/** How many wishes: «1 ønske», «3 ønsker». */
export function wishCount(n: number): string {
  return n === 1 ? t('gifts.plan.wishOne') : t('gifts.plan.wishes', { count: n });
}

/** The plan's people by state, in the order the page shows them. */
export function byState(people: readonly PlanPerson[]): Record<PlanState, PlanPerson[]> {
  const groups: Record<PlanState, PlanPerson[]> = { missing: [], idea: [], ready: [] };
  for (const p of people) groups[p.state].push(p);
  return groups;
}

/** What the history noticed, in words with the repeated word in bold. null when nothing. */
export function insightHtml(insight: GiftInsight): string | null {
  const parts: string[] = [];
  const r = insight.repeated;
  if (r && (r.event_type === 'christmas' || r.event_type === 'birthday')) {
    parts.push(tHtml(`gifts.insight.${r.event_type}`, { word: r.word, times: r.times }));
  }
  if (insight.open_wishes === 1) parts.push(tHtml('gifts.insight.wishOne'));
  else if (insight.open_wishes > 1) {
    parts.push(tHtml('gifts.insight.wishes', { count: insight.open_wishes }));
  }
  return parts.length ? parts.join(' ') : null;
}

/** A history group's heading and date: «Jul 2025» · «24. desember». */
export function groupHeading(group: HistoryGroup): { title: string; date: string } {
  const date = parseDay(group.date);
  const year = group.date.slice(0, 4);
  if (!group.occasion) return { title: formatLongDate(date), date: '' };
  return {
    title: group.occasion.name,
    date: formatLongDate(date, !group.occasion.name.includes(year))
  };
}

/** The Christmas to plan for: this year's until Christmas Eve, then next year's. */
export function nextChristmas(now: Date = new Date()): { name: string; date: string } {
  const year =
    now.getMonth() === 11 && now.getDate() > 24 ? now.getFullYear() + 1 : now.getFullYear();
  return { name: t('gifts.occasions.christmasName', { year }), date: `${year}-12-24` };
}

/** A price as the form has it ('449.00' or 449) into a number, or null. */
export function priceOf(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** A product as pickers and forms keep it. */
export type ProductRef = {
  uuid: string;
  name: string;
  image_url: string | null;
  default_price: string | null;
};

/** What ProductPicker gives back: a product, or just a title (no product). */
export type PickedThing = { product: ProductRef } | { title: string };

/** The wish in its panel (WishPeek): where it is, and how it looked when it was opened. */
export type WishAt = {
  list: string;
  /** The list was read with ?bought=1 (the caller's own, «Vis det som er kjøpt»). */
  bought: boolean;
  person: { uuid: string; first_name: string };
  wish: WishlistItem;
};

/** The title a pick gives a gift or a wish. */
export function thingTitle(thing: PickedThing | null): string {
  if (!thing) return '';
  return 'product' in thing ? thing.product.name : thing.title;
}

/** Whether the text is a web address (pasted from a shop). */
export function isUrl(text: string): boolean {
  return /^https?:\/\/\S+\.\S+/i.test(text.trim());
}

/** A product number in an address: 1109235, p1109235, B0CX12ABCD (not «g316», «98» or «ps5»). */
const PRODUCT_ID = /^(?:[a-z]{0,2}\d{5,}|(?=(?:[a-z]*\d){2})(?=[a-z0-9]*[a-z])[a-z0-9]{8,})$/i;
/** Parts of a shop's path that say where, not what. */
const NOT_A_NAME = /^(products?|produkt(er)?|items?|varer?|shop|butikk|catalog|category)$/i;
/** A model code in a lower-case address: «g316», «ps5», «4k». */
const MODEL = /^(?=.*\d)(?=.*\p{L})[\p{L}\d]+$/u;

/** Model codes in capitals, and a lone letter beside a number or a code («g g316 x 98»). */
function capitals(words: string[]): string[] {
  return words.map((word, i) => {
    if (word !== word.toLowerCase()) return word;
    const letter =
      /^\p{L}$/u.test(word) &&
      !/^[aeioå]$/.test(word) &&
      [words[i - 1], words[i + 1]].some((next) => next && /\d/.test(next));
    return MODEL.test(word) || letter ? word.toUpperCase() : word;
  });
}

/**
 * A name guessed from a shop's address, for when its page cannot be read: the last part of
 * the path with words in it, without product numbers and file endings, dashes as spaces, model
 * codes in capitals and the first letter capital.
 * «…/tastatur/logitech-g-g316-x-98-gamingtastatur-hvit/1109235» is «Logitech G G316 X 98
 * gamingtastatur hvit». The shop's name when the path has none.
 */
export function nameFromUrl(link: string): string {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return link.trim();
  }
  const parts = url.pathname.split('/').map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  for (const part of parts.reverse()) {
    const words = part
      .replace(/\.(html?|aspx?|php)$/i, '')
      .split(/[-_+\s]+/)
      .filter(Boolean);
    // A product number at the end of the name («…-tastatur-p1109235») goes too.
    while (words.length > 1 && PRODUCT_ID.test(words.at(-1) ?? '')) words.pop();
    // A shop's mark for a product page at the start («/p-ledlykt-3-stk-…», Europris) too.
    if (words.length > 2 && /^[bcdfghj-np-tv-z]$/i.test(words[0] ?? '')) words.shift();
    const name = capitals(words).join(' ');
    // A part with a number left in it («1234567_1_style») is the shop's, not a name.
    const id =
      words.some((w) => PRODUCT_ID.test(w)) || (words.length === 1 && NOT_A_NAME.test(name));
    if (name.length < 3 || !/\p{L}/u.test(name) || id) continue;
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  return url.hostname.replace(/^www\./, '');
}

const OCCASION_ICONS: Record<GiftEventType, Component> = {
  christmas: Snowflake,
  birthday: Cake,
  wedding: Heart,
  other: CalendarDays
};

/** The icon for a kind of occasion. */
export function occasionIcon(type: GiftEventType): Component {
  return OCCASION_ICONS[type];
}

/**
 * The address to send for a share link: `/w/<token>` at the site's root, the same as v1's
 * links, so links shared before the switch still work (routes/(public)/w).
 */
export function shareUrl(token: string, origin: string = location.origin): string {
  return `${origin}/w/${encodeURIComponent(token)}`;
}

/** The phone's share sheet's title: «Ønskelisten til Ola og Kari». */
export function shareTitle(names: readonly string[]): string {
  return names.length
    ? t('gifts.sharing.listOf', { names: formatList(names) })
    : t('gifts.public.titleMany');
}

/** The link that shows someone's list: one just for them, or else the first they are on. */
export function shareFor<S extends { contacts: readonly { uuid: string }[] }>(
  uuid: string,
  shares: readonly S[]
): S | undefined {
  const theirs = shares.filter((s) => s.contacts.some((c) => c.uuid === uuid));
  return theirs.find((s) => s.contacts.length === 1) ?? theirs[0];
}
