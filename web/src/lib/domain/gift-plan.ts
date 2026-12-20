// The gift plan (draft 03c, C) in words and lists: the five steps, a recipient's name, and
// «Fått» as a note: «Mormor og morfar: ullgenser, bok» parsed, and the gifts grouped per
// family member or per giver. The rules (who is on the list, what counts in «Brukt») are the
// backend's (domain/gifts/planning.ts); this only reads and phrases them, so it is unit tested.
import type {
  GiftCard,
  GiftFamilyPerson,
  GiftParticipant,
  PlanRecipient,
  PlanStep,
  RecipientMember
} from '#contracts';
import { intlLocale, t } from '#lib/i18n/i18n.svelte.ts';
import { formatKroner, formatList } from '#lib/ui/format.ts';
import { isUrl, nameFromUrl } from './gifts.ts';
import { fold, fullName } from './people.ts';

/**
 * The steps of a gift on the plan: Idé → Skal kjøpes → Bestilt → Kjøpt → Pakket → Gitt. «Idé»
 * is only the first step: every gift on a recipient's row is for them (the owner's decision,
 * 12 Dec). An idea costs nothing yet; «Skal kjøpes» is decided, and counts as planned.
 */
export const STEPS = ['idea', 'planned', 'reserved', 'purchased', 'wrapped', 'given'] as const;
export type Step = (typeof STEPS)[number];

export function stepLabel(step: PlanStep): string {
  return t(`gifts.planner.steps.${step}`);
}

/** Where the step is: not started, under way (to buy, ordered), or done. */
export function stepTone(step: PlanStep): 'none' | 'idea' | 'warn' | 'ok' {
  if (step === 'none') return 'none';
  if (step === 'idea') return 'idea';
  return step === 'planned' || step === 'reserved' ? 'warn' : 'ok';
}

/** The step one click moves to, or null at the end (or when there is no gift yet). */
export function nextStep(step: PlanStep): Step | null {
  const i = (STEPS as readonly string[]).indexOf(step);
  return i >= 0 && i < STEPS.length - 1 ? (STEPS[i + 1] ?? null) : null;
}

const memberFirst = (m: RecipientMember | GiftParticipant) =>
  m.type === 'contact' ? m.first_name : m.name;

/** «Aud og Leif Nordby», «Mats Berg og Sara Holm», a group's name, or a mix. */
export function membersName(members: readonly (RecipientMember | GiftParticipant)[]): string {
  const people = members.filter((m) => m.type === 'contact');
  const groups = members.filter((m) => m.type === 'company').map((m) => m.name);
  let names: string[] = [];
  if (people.length === 1 && people[0]) names = [fullName(people[0])];
  else if (people.length > 1) {
    const last = people[0]?.last_name;
    names =
      last && people.every((p) => p.last_name === last)
        ? [`${formatList(people.map((p) => p.first_name))} ${last}`]
        : people.map(fullName);
  }
  return formatList([...names, ...groups]);
}

/** The name on the row: the label, or the members' names. */
export function recipientName(r: Pick<PlanRecipient, 'label' | 'members'>): string {
  return r.label || membersName(r.members) || t('gifts.planner.nobody');
}

/** The name on a row: one person in full, several by first name («Anne og Arne»). */
export function shortName(r: Pick<PlanRecipient, 'label' | 'members'>): string {
  if (r.label || r.members.length < 2) return recipientName(r);
  return formatList(r.members.map(memberFirst));
}

/** «Randi og Tor», for «Notat om …». */
export function firstNames(r: Pick<PlanRecipient, 'label' | 'members'>): string {
  return r.members.length ? formatList(r.members.map(memberFirst)) : (r.label ?? '');
}

/**
 * What a recipient's line shows: the gift's name, or «2 gaver: Bok, Sokker». `first` is the
 * gift whose picture is shown.
 */
export function giftSummary(r: Pick<PlanRecipient, 'gifts'>): {
  first: GiftCard | null;
  text: string;
} {
  const first = r.gifts[0] ?? null;
  if (!first) return { first: null, text: '' };
  if (r.gifts.length === 1) return { first, text: giftTitle(first) };
  return {
    first,
    text: t('gifts.planner.giftCount', {
      count: r.gifts.length,
      titles: r.gifts.map(giftTitle).join(', ')
    })
  };
}

/**
 * The row's steps when it has more than one gift: each gift has its own status, so the
 * row shows the lowest and does not change them all at once (`several`). When they differ,
 * `label` says how far they are: «1 av 2 bestilt» (how many have reached the step after
 * the lowest).
 */
export function stepSummary(r: Pick<PlanRecipient, 'gifts' | 'status'>): {
  several: boolean;
  label: string | null;
} {
  const chosen = r.gifts.filter((g) => g.status !== 'cancelled');
  if (chosen.length < 2) return { several: false, label: null };
  const at = (s: string) => (STEPS as readonly string[]).indexOf(s);
  if (new Set(chosen.map((g) => g.status)).size === 1) return { several: true, label: null };
  const next = nextStep(r.status);
  if (!next) return { several: true, label: null };
  const count = chosen.filter((g) => at(g.status) >= at(next)).length;
  return {
    several: true,
    label: t('gifts.planner.stepsOf', {
      count,
      total: chosen.length,
      step: stepLabel(next).toLocaleLowerCase(intlLocale())
    })
  };
}

/** «1 990», without «kr»: the plan's numbers sit under a heading that says kroner. */
export function formatNumber(n: number): string {
  return new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 0 }).format(n);
}

/** A price as a number, or null. */
export const kroner = (value: string | null | undefined): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

/** Who a recipient is, for saving it as a row (a recipient without a row gets one so). */
export function membersOf(r: Pick<PlanRecipient, 'label' | 'members'>) {
  return {
    contact_uuids: r.members.filter((m) => m.type === 'contact').map((m) => m.uuid),
    company_uuids: r.members.filter((m) => m.type === 'company').map((m) => m.uuid),
    label: r.label
  };
}

/**
 * «Fra» for a gift the family gives: the whole household, except those it is for. Taking one
 * away is easier than adding them (the owner's note, 9 Dec: «Fra» was left empty, so the
 * history of who gave what was wrong).
 */
export function householdGivers<P extends { uuid: string }>(
  family: readonly P[],
  recipients: readonly string[]
): P[] {
  return family.filter((p) => !recipients.includes(p.uuid));
}

/**
 * A new gift for a recipient at the occasion: for its members, from the household (`family`,
 * the plan's), shared with the family.
 */
export function giftValuesFor(
  r: Pick<PlanRecipient, 'uuid' | 'members'>,
  event: string,
  family: readonly { uuid: string }[] = []
) {
  const recipients = r.members.filter((m) => m.type === 'contact').map((m) => m.uuid);
  return {
    event_uuid: event,
    plan_recipient_uuid: r.uuid,
    recipient_uuids: recipients,
    recipient_company_uuids: r.members.filter((m) => m.type === 'company').map((m) => m.uuid),
    giver_uuids: householdGivers(family, recipients).map((p) => p.uuid),
    visibility: 'shared' as const
  };
}

/** Nobody is written down as its giver: no person, no group, no name. */
export function noGiver(g: Pick<GiftCard, 'givers' | 'giver_name'>): boolean {
  return !g.givers.length && !g.giver_name;
}

/** A recipient's gifts at the occasion that say nobody gave them. */
export function giverless(r: Pick<PlanRecipient, 'gifts'>, event: string): GiftCard[] {
  return r.gifts.filter((g) => g.event_uuid === event && noGiver(g));
}

/**
 * Moving a recipient's gifts to a step: with `onlyBehind` (the word, one step on) only those
 * behind it move up; a dot sets every gift. What to save for each. A loose gift (no occasion
 * yet, shown on every coming occasion) joins this occasion and row, so it stays on the plan
 * once it is ordered.
 */
export function stepSaves(
  r: Pick<PlanRecipient, 'gifts' | 'uuid'>,
  event: string,
  step: Step,
  onlyBehind = false
): { uuid: string; values: { status: Step; event_uuid?: string; plan_recipient_uuid?: string } }[] {
  const at = (s: string) => (STEPS as readonly string[]).indexOf(s);
  return r.gifts
    .filter((g) => g.status !== step && !(onlyBehind && at(g.status) >= at(step)))
    .map((g) => ({ uuid: g.uuid, values: stepValues(g, r, event, step) }));
}

/** What moving one gift on the plan to a step saves (stepSaves). */
export function stepValues(
  g: Pick<GiftCard, 'event_uuid'>,
  r: Pick<PlanRecipient, 'uuid'>,
  event: string,
  step: Step
): { status: Step; event_uuid?: string; plan_recipient_uuid?: string } {
  if (g.event_uuid === event) return { status: step };
  return { status: step, event_uuid: event, ...(r.uuid ? { plan_recipient_uuid: r.uuid } : {}) };
}

/**
 * «+ Legg til produkt»: the cursor in the open row's field (PlanDetail), once it is drawn, in
 * the row or in the phone's sheet.
 */
export function focusAddField(key: string): void {
  let tries = 0;
  const go = () => {
    const field = document.querySelector<HTMLInputElement>(`[id="add-gift-${key}"] input`);
    if (field) field.focus();
    else if (++tries < 30) requestAnimationFrame(go);
  };
  requestAnimationFrame(go);
}

/** Ready: the gifts are wrapped or given. */
export const isReady = (r: Pick<PlanRecipient, 'status'>) =>
  r.status === 'wrapped' || r.status === 'given';

// ── Fått ────────────────────────────────────────────────────────────────────

/** «Mormor og morfar: ullgenser, bok» → who and the gifts; null without a colon or gifts. */
export function parseLine(text: string): { who: string; items: string[] } | null {
  const at = text.indexOf(':');
  if (at < 0) return null;
  const who = text.slice(0, at).trim();
  const items = text
    .slice(at + 1)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return who && items.length ? { who, items } : null;
}

/** «Mormor og morfar», «mormor & morfar»: the same name. */
export function normalName(text: string): string {
  return fold(text)
    .replace(/\s+(og|and|\+)\s+|\s*[&+]\s*/g, ' & ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * «Ella og Emil», «Ella, Emil», «oss», «begge», «alle» → family members' uuids. «Oss» and
 * «begge» are the grown-ups (with a login). null when a name is not in the family.
 */
export function familyFromText(text: string, family: readonly GiftFamilyPerson[]): string[] | null {
  const words = normalName(text)
    .split(/\s*(?:&|,)\s*/)
    .filter(Boolean);
  if (!words.length) return null;
  const out = new Set<string>();
  for (const w of words) {
    if (['oss', 'begge', 'vi', 'us', 'both'].includes(w)) {
      for (const p of family.filter((f) => f.adult)) out.add(p.uuid);
    } else if (w === 'alle' || w === 'all') {
      for (const p of family) out.add(p.uuid);
    } else {
      const hit = family.filter((p) => fold(p.first_name) === w || fold(fullName(p)) === w);
      if (hit.length !== 1 || !hit[0]) return null;
      out.add(hit[0].uuid);
    }
  }
  return [...out];
}

/** Who gave it, as one key: the same people, or the same typed name. */
export function giverKey(g: GiftCard): string {
  if (g.givers.length) {
    const uuids = g.givers.map((p) => p.uuid).sort();
    return `p:${uuids.join(',')}`;
  }
  if (g.giver_name) return `n:${normalName(g.giver_name)}`;
  return 'none';
}

/**
 * The giver as the note shows them: the people's names, or the name as typed when it is
 * nobody yet. A typed name that was linked to people is not shown as an alias for them.
 */
export function giverLabel(g: GiftCard): string {
  return membersName(g.givers) || g.giver_name || t('gifts.planner.got.unknownGiver');
}

/** Which family members got it, as one key (someone else, «+ Mottaker»: those people). */
export function toKey(g: GiftCard, family: readonly GiftFamilyPerson[]): string {
  return setKey(
    g.recipients.filter((p) => p.type === 'contact').map((p) => p.uuid),
    family
  );
}

/** The key of some people who got something together: the family members among them, if any. */
export function setKey(uuids: readonly string[], family: readonly GiftFamilyPerson[]): string {
  const ours = new Set(family.map((p) => p.uuid));
  const mine = uuids.filter((u) => ours.has(u));
  return `r:${[...(mine.length ? mine : uuids)].sort().join(',')}`;
}

/** Someone who got something here, added by hand («Legg til mottaker»): uuid and name. */
export type OtherRecipient = { uuid: string; name: string };

/** Someone picked in WhoPicker: a person, a group, or a name that is nobody yet. */
export type Who = {
  type: 'contact' | 'company' | 'name';
  uuid: string;
  name: string;
  avatar: string | null;
  sub?: string;
};

/** The names of those outside the family, from the gifts and the sections added by hand. */
function othersOf(received: readonly GiftCard[], extra: readonly OtherRecipient[]) {
  const names = new Map<string, string>();
  for (const g of received)
    for (const p of g.recipients) if (p.type === 'contact') names.set(p.uuid, fullName(p));
  for (const o of extra) names.set(o.uuid, o.name);
  return names;
}

export type NoteLine = { key: string; label: string; gifts: GiftCard[]; linked: boolean };
export type NoteSection = {
  key: string;
  title: string;
  /** Per mottaker: who the field's gifts are for. Per giver: the giver's first gift. */
  to: string[];
  from: GiftCard | null;
  /** Per giver: the one giver the card is about (a gift from two is on both their cards). */
  giver?: GiftParticipant;
  lines: NoteLine[];
};

function linesBy(
  gifts: readonly GiftCard[],
  key: (g: GiftCard) => string,
  label: (g: GiftCard) => string,
  linked: (g: GiftCard) => boolean
) {
  const lines = new Map<string, NoteLine>();
  for (const g of gifts) {
    const k = key(g);
    let line = lines.get(k);
    if (!line) lines.set(k, (line = { key: k, label: label(g), gifts: [], linked: linked(g) }));
    line.gifts.push(g);
  }
  return [...lines.values()];
}

/** The family members a key stands for, as names: «Kari og Ola». */
function namesFor(
  key: string,
  family: readonly GiftFamilyPerson[],
  others: ReadonlyMap<string, string> = new Map()
): string {
  const uuids = key.slice(2).split(',').filter(Boolean);
  const names = uuids.flatMap(
    (u) => family.find((p) => p.uuid === u)?.first_name ?? others.get(u) ?? []
  );
  return names.length ? formatList(names) : t('gifts.planner.got.nobody');
}

/**
 * «Per mottaker»: a heading per family member (and one for the grown-ups together), then a
 * line per giver. Oldest first, so a new gift lands at the bottom, by the field. Someone
 * outside the family who got something (or was added with «+ Mottaker») comes last.
 */
export function byRecipient(
  received: readonly GiftCard[],
  family: readonly GiftFamilyPerson[],
  /** Added by hand: one or several people who got something together. */
  extra: readonly (readonly OtherRecipient[])[] = []
): NoteSection[] {
  const oldest = [...received].reverse();
  const others = othersOf(received, extra.flat());
  const adults = family
    .filter((p) => p.adult)
    .map((p) => p.uuid)
    .sort();
  const keys = [
    ...(adults.length > 1 ? [`r:${adults.join(',')}`] : []),
    ...family.map((p) => `r:${p.uuid}`)
  ];
  for (const g of oldest) {
    const k = toKey(g, family);
    if (!keys.includes(k)) keys.push(k);
  }
  for (const set of extra) {
    const k = setKey(
      set.map((o) => o.uuid),
      family
    );
    if (!keys.includes(k)) keys.push(k);
  }
  return keys.map((key) => {
    const gifts = oldest.filter((g) => toKey(g, family) === key);
    return {
      key,
      title: namesFor(key, family, others),
      to: key.slice(2).split(',').filter(Boolean),
      from: null,
      lines: linesBy(gifts, giverKey, giverLabel, (g) => g.givers.length > 0)
    };
  });
}

/** «Per giver»: a heading per giver, then a line per family member (or members) who got something. */
export function byGiver(
  received: readonly GiftCard[],
  family: readonly GiftFamilyPerson[]
): NoteSection[] {
  const oldest = [...received].reverse();
  const others = othersOf(received, []);
  const sections = new Map<string, NoteSection>();
  const gifts = new Map<string, GiftCard[]>();
  for (const g of oldest) {
    // A gift from two («Ailo og Teo») is on each giver's card.
    const keys: [string, GiftParticipant | undefined][] = g.givers.length
      ? g.givers.map((p) => [`p:${p.uuid}`, p])
      : [[giverKey(g), undefined]];
    for (const [k, giver] of keys) {
      if (!sections.has(k)) {
        const title = giver ? participantName(giver) : giverLabel(g);
        sections.set(k, { key: k, title, to: [], from: g, giver, lines: [] });
        gifts.set(k, []);
      }
      gifts.get(k)?.push(g);
    }
  }
  for (const section of sections.values()) {
    // The others who gave it with this giver, after who got it: «Ailo (med Teo)».
    const together = (g: GiftCard) =>
      g.givers.filter((p) => p.uuid !== section.giver?.uuid).map(participantFirst);
    section.lines = linesBy(
      gifts.get(section.key) ?? [],
      (g) => `${toKey(g, family)}|${together(g).join(',')}`,
      (g) => {
        const names = namesFor(toKey(g, family), family, others);
        const co = together(g);
        return co.length ? t('gifts.planner.got.with', { names, others: formatList(co) }) : names;
      },
      () => true
    );
  }
  return [...sections.values()];
}

const participantName = (p: GiftParticipant) => (p.type === 'contact' ? fullName(p) : p.name);
const participantFirst = (p: GiftParticipant) => (p.type === 'contact' ? p.first_name : p.name);

/**
 * A gift in a line: its title, or «Bilde» when it is only a photo. A shop's link saved as the
 * title (pasted before the field read links) is shown as the name in its address.
 */
export function giftTitle(g: Pick<GiftCard, 'title' | 'image'>): string {
  if (isUrl(g.title)) return nameFromUrl(g.title);
  return g.title || (g.image ? t('gifts.planner.got.photoOnly') : t('gifts.planner.untitled'));
}

/** An amount (money, a gift card) with what it was: «Penger (1 000 kr)». Others as they are. */
export function withAmount(title: string, g: { amount: boolean; price: string | null }): string {
  return g.amount && g.price ? `${title} (${formatKroner(g.price)})` : title;
}

/** A gift in a list that shows no price beside it: giftTitle, with the amount of an amount. */
export const giftLabel = (g: Pick<GiftCard, 'title' | 'image' | 'amount' | 'price'>) =>
  withAmount(giftTitle(g), g);

/** The shop a gift is from («europris.no»): its product's link, or a link saved as the title. */
export function giftShop(g: Pick<GiftCard, 'title' | 'shop'>): string | null {
  if (g.shop || !isUrl(g.title)) return g.shop;
  try {
    return new URL(g.title.trim()).hostname.replace(/^www./, '');
  } catch {
    return null;
  }
}
