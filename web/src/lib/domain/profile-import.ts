// «Hent fra profil» (/contacts/import#p=…): what the Chrome extension («Legg til i WhoareYou»,
// extension/extract-profile.js) read from a LinkedIn or Facebook profile in the owner's own
// browser. It comes in the address's #fragment as base64url JSON, like a product
// (product-import.ts), so it never reaches a server log and survives the sign-in screen.
// Nothing from it is trusted: every field is checked here, and anything odd is dropped.
//
// The rest are the rules the page follows: which of what the profile says is new, the same
// or different from what WhoareYou has (only what is new and does not clash is ticked), who
// a name matches, and what a family word on Facebook («Datter», «Brother-in-law») is as a
// relationship here, the right way round.
import {
  profileLinkKey,
  type ContactAddress,
  type ContactField,
  type ContactGroupLink
} from '#contracts';
import { fold, fullName } from './people.ts';
import type { RelationChoice } from './relations.ts';

export type ProfileSource = 'linkedin' | 'facebook';

/** A phone directory whose search page the extension read («Finn adresse og telefon»). */
export type DirectorySource = '1881' | 'gulesider' | '180' | '1850';

/** A street address, as a phone directory writes it: «Trongseterveien 29, 7105 Stadsbygd». */
export type ImportedAddress = { street: string; postal_code: string | null; city: string | null };

/** A month in a year; month null when only the year is given. */
export type YearMonth = { year: number; month: number | null };

export type ImportedJob = {
  company: string;
  title: string | null;
  start: YearMonth | null;
  end: YearMonth | null;
  current: boolean;
};

export type ImportedSchool = {
  school: string;
  degree: string | null;
  start_year: number | null;
  end_year: number | null;
};

/** A phone number from LinkedIn's «Kontaktinformasjon», with its word («privat», «Mobile»). */
export type ImportedPhone = { value: string; label: string | null };

/** Someone in the profile's family (Facebook), and what they are to the profile's person. */
export type ImportedRelative = { name: string; relation: string | null; url: string | null };

export type ImportedProfile = {
  source: ProfileSource | DirectorySource;
  /** The profile's address (https); for a phone directory, the hit's page or the search. */
  url: string;
  name: string | null;
  /** LinkedIn's line under the name. */
  headline: string | null;
  photo: string | null;
  /** Where they live: LinkedIn's place, Facebook's «Bor i». */
  location: string | null;
  /** Facebook's «Fra». */
  hometown: string | null;
  birthday: { day: number; month: number; year: number | null } | null;
  jobs: ImportedJob[];
  education: ImportedSchool[];
  /** LinkedIn's «Kontaktinformasjon», when that window was open. */
  phones: ImportedPhone[];
  emails: string[];
  family: ImportedRelative[];
  /** «11 familiemedlemmer»: shown on Facebook, whether or not the names were read. */
  familyCount: number | null;
  /** The street address, from a phone directory. */
  address: ImportedAddress | null;
};

/** One person in a phone directory's search results. */
export type DirectoryHit = {
  name: string;
  address: ImportedAddress | null;
  phones: string[];
  /** The hit's own page on the directory, when it links to one. */
  url: string | null;
};

/** A phone directory's search page as the extension read it: the hits on the screen. */
export type DirectoryResults = {
  source: DirectorySource;
  url: string;
  query: string | null;
  hits: DirectoryHit[];
};

export const DIRECTORY_NAMES: Record<DirectorySource, string> = {
  '1881': '1881',
  gulesider: 'Gule Sider',
  '180': '180.no',
  '1850': '1850'
};

const DIRECTORY_HOSTS: Record<DirectorySource, string[]> = {
  '1881': ['1881.no'],
  gulesider: ['gulesider.no'],
  '180': ['180.no'],
  '1850': ['1850.no']
};

const SOURCE_HOSTS: Record<ProfileSource, string[]> = {
  linkedin: ['linkedin.com'],
  facebook: ['facebook.com', 'fb.com']
};

function webUrl(value: unknown, hosts?: readonly string[]): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (hosts && !hosts.some((h) => host === h || host.endsWith(`.${h}`))) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** One line of text: whitespace closed up, at most `max` characters; null when empty. */
function text(value: unknown, max = 200): string | null {
  if (typeof value !== 'string') return null;
  const line = value.replace(/\s+/g, ' ').trim();
  return line ? line.slice(0, max) : null;
}

const THIS_YEAR = new Date().getFullYear();

function year(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1900 &&
    value <= THIS_YEAR + 10
    ? value
    : null;
}

function month(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 12
    ? value
    : null;
}

function yearMonth(value: unknown): YearMonth | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const y = year(v.year);
  return y === null ? null : { year: y, month: month(v.month) };
}

const list = (value: unknown, max: number): unknown[] =>
  Array.isArray(value) ? (value as unknown[]).slice(0, max) : [];

function fromBase64Url(encoded: string): string {
  const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function hashData(hash: string): unknown {
  const encoded = new URLSearchParams(hash.replace(/^#/, '')).get('p');
  if (!encoded || encoded.length > 200_000) return null;
  try {
    return JSON.parse(fromBase64Url(encoded)) as unknown;
  } catch {
    return null;
  }
}

/** The profile in a #p=… fragment (location.hash), or null when there is none or it is not one. */
export function profileFromHash(hash: string): ImportedProfile | null {
  return profileFromData(hashData(hash));
}

/** A phone directory's hits in a #p=… fragment, or null when it is not that. */
export function directoryFromHash(hash: string): DirectoryResults | null {
  return directoryFromData(hashData(hash));
}

/** «Trongseterveien 29» with «7105» and «Stadsbygd», checked; null without a street. */
function addressFrom(value: unknown): ImportedAddress | null {
  if (!value || typeof value !== 'object') return null;
  const a = value as Record<string, unknown>;
  const street = text(a.street, 255);
  if (!street) return null;
  const code = text(a.postal_code, 20);
  return {
    street,
    postal_code: code && /^\d{4}$/.test(code) ? code : null,
    city: text(a.city, 100)
  };
}

const phoneText = (v: unknown): string | null => {
  const value = text(v, 40);
  return value && /^\+?[\d\s().-]+$/.test(value) && phoneKey(value).length >= 5 ? value : null;
};

/** What the extension read on a phone directory, checked; null when it is not that. */
export function directoryFromData(raw: unknown): DirectoryResults | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (data.v !== 1 || data.kind !== 'directory') return null;
  const source = data.source;
  if (source !== '1881' && source !== 'gulesider' && source !== '180' && source !== '1850') {
    return null;
  }
  const hosts = DIRECTORY_HOSTS[source];
  const url = webUrl(data.url, hosts);
  if (!url) return null;
  const hits: DirectoryHit[] = [];
  for (const item of list(data.hits, 40)) {
    if (!item || typeof item !== 'object') continue;
    const h = item as Record<string, unknown>;
    const name = text(h.name, 150);
    if (!name) continue;
    const phones = [
      ...new Set(
        list(h.phones, 5)
          .map(phoneText)
          .filter((p): p is string => !!p)
      )
    ];
    hits.push({ name, address: addressFrom(h.address), phones, url: webUrl(h.url, hosts) });
  }
  return { source, url, query: text(data.query, 150), hits };
}

/** The hit as a profile for «Hent fra profil»: its name, phone numbers and address. */
export function hitProfile(results: DirectoryResults, hit: DirectoryHit): ImportedProfile {
  return {
    source: results.source,
    url: hit.url ?? results.url,
    name: hit.name,
    headline: null,
    photo: null,
    location: null,
    hometown: null,
    birthday: null,
    jobs: [],
    education: [],
    phones: hit.phones.map((value) => ({ value, label: null })),
    emails: [],
    family: [],
    familyCount: null,
    address: hit.address
  };
}

/** Hits named as searched for first: a directory lists companies and other names too. */
export function hitsFor(results: DirectoryResults): DirectoryHit[] {
  const words = (s: string) =>
    fold(s)
      .split(/[\s-]+/)
      .filter(Boolean);
  const wanted = words(results.query ?? '');
  if (!wanted.length) return results.hits;
  const named = (h: DirectoryHit) => {
    const w = words(h.name);
    return wanted.every((x) => w.includes(x));
  };
  return [...results.hits.filter(named), ...results.hits.filter((h) => !named(h))];
}

/** What the extension read, checked field by field; null when it is not a profile on its site. */
export function profileFromData(raw: unknown): ImportedProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (data.v !== 1 || data.kind !== 'profile') return null;
  if (data.source !== 'linkedin' && data.source !== 'facebook') return null;
  const source: ProfileSource = data.source;
  const url = webUrl(data.url, SOURCE_HOSTS[source]);
  if (!url) return null;

  const jobs: ImportedJob[] = [];
  for (const item of list(data.jobs, 30)) {
    if (!item || typeof item !== 'object') continue;
    const job = item as Record<string, unknown>;
    const company = text(job.company);
    if (!company) continue;
    const end = yearMonth(job.end);
    jobs.push({
      company,
      title: text(job.title),
      start: yearMonth(job.start),
      end,
      current: job.current === true && !end
    });
  }

  const education: ImportedSchool[] = [];
  for (const item of list(data.education, 30)) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const school = text(s.school);
    if (!school) continue;
    let start_year = year(s.start_year);
    let end_year = year(s.end_year);
    if (start_year !== null && end_year !== null && end_year < start_year) {
      [start_year, end_year] = [end_year, start_year];
    }
    education.push({ school, degree: text(s.degree), start_year, end_year });
  }

  const family: ImportedRelative[] = [];
  for (const item of list(data.family, 60)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const name = text(r.name, 150);
    if (!name) continue;
    family.push({
      name,
      relation: text(r.relation, 60),
      url: webUrl(r.url, SOURCE_HOSTS.facebook)
    });
  }

  let birthday: ImportedProfile['birthday'] = null;
  if (data.birthday && typeof data.birthday === 'object') {
    const b = data.birthday as Record<string, unknown>;
    const m = month(b.month);
    const d = typeof b.day === 'number' && Number.isInteger(b.day) ? b.day : null;
    if (m !== null && d !== null && d >= 1 && d <= daysIn(m)) {
      const y = year(b.year);
      birthday = { day: d, month: m, year: y !== null && y <= THIS_YEAR ? y : null };
    }
  }

  const phones: ImportedPhone[] = [];
  for (const item of list(data.phones, 5)) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const value = text(p.value, 40);
    if (!value || !/^\+?[\d\s().-]+$/.test(value) || phoneKey(value).length < 5) continue;
    phones.push({ value, label: text(p.label, 30) });
  }
  const emails = list(data.emails, 5)
    .map((v) => text(v, 200))
    .filter((v): v is string => !!v && EMAIL.test(v));

  const count = data.family_count;
  return {
    address: null,
    source,
    url,
    name: text(data.name, 150),
    headline: text(data.headline, 300),
    photo: webUrl(data.photo_url),
    location: text(data.location, 150),
    hometown: text(data.hometown, 150),
    birthday,
    jobs,
    education,
    phones,
    emails,
    family,
    familyCount:
      typeof count === 'number' && Number.isInteger(count) && count > 0 && count < 10_000
        ? count
        : null
  };
}

function daysIn(m: number): number {
  return [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 31;
}

// ── Who it is ───────────────────────────────────────────────────────────────

type Named = { uuid: string; first_name: string; last_name: string | null };

/**
 * The people whose name is the profile's: the whole name the same (accents and case aside),
 * else the same first and last word («Kari Nordby» is «Kari Marie Nordby»).
 */
export function nameMatches<T extends Named>(name: string | null, people: readonly T[]): T[] {
  if (!name) return [];
  const words = (s: string) =>
    fold(s)
      .split(/[\s-]+/)
      .filter(Boolean);
  const wanted = words(name);
  if (!wanted.length) return [];
  const exact = people.filter((p) => words(fullName(p)).join(' ') === wanted.join(' '));
  if (exact.length || wanted.length < 2) return exact;
  return people.filter((p) => {
    const w = words(fullName(p));
    return w.length >= 2 && w[0] === wanted[0] && w.at(-1) === wanted.at(-1);
  });
}

// ── What is new ─────────────────────────────────────────────────────────────

/** new: WhoareYou has nothing here; same: it has this; differs: it has something else. */
export type RowState = 'new' | 'same' | 'differs';

/** The link to the profile: there already, another link of the kind, or none. */
export function linkState(
  profile: Pick<ImportedProfile, 'source' | 'url'>,
  fields: readonly Pick<ContactField, 'type' | 'value'>[]
): { state: RowState; now: string | null } {
  const key = profileLinkKey(profile.url);
  if (key && fields.some((f) => profileLinkKey(f.value, f.type) === key)) {
    return { state: 'same', now: null };
  }
  const other = fields.find((f) => f.type === profile.source);
  return other ? { state: 'differs', now: other.value } : { state: 'new', now: null };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A phone number's digits, without +47 / 0047 in front: «+47 975 05 537» → «97505537». */
export function phoneKey(value: string): string {
  const digits = value.replace(/\D/g, '');
  return digits.length === 10 && digits.startsWith('47')
    ? digits.slice(2)
    : digits.length === 12 && digits.startsWith('0047')
      ? digits.slice(4)
      : digits;
}

/** A phone number or e-mail from the profile: 'same' when the person has it already. */
export function contactState(
  type: 'phone' | 'email',
  value: string,
  fields: readonly Pick<ContactField, 'type' | 'value'>[]
): RowState {
  const key = (v: string) => (type === 'phone' ? phoneKey(v) : v.trim().toLowerCase());
  return fields.some((f) => f.type === type && key(f.value) === key(value)) ? 'same' : 'new';
}

/** The address as one line: «Fjordgata 14, Trondheim». */
export function addressText(
  a: Pick<ContactAddress, 'street' | 'postal_code' | 'city'> & { country?: string | null }
) {
  const town = [a.postal_code, a.city].filter(Boolean).join(' ');
  return [a.street, town, a.country].filter(Boolean).join(', ');
}

/** Where they live now, compared by its first part («Myking» of «Myking, Hordaland, Norway»). */
export function placeState(
  location: string,
  addresses: readonly Pick<
    ContactAddress,
    'street' | 'postal_code' | 'city' | 'country' | 'moved_out_at'
  >[]
): { state: RowState; now: string | null } {
  const current = addresses.filter((a) => !a.moved_out_at);
  if (!current.length) return { state: 'new', now: null };
  const place = fold(location.split(',')[0] ?? location).trim();
  const same = current.find((a) => place && fold(addressText(a)).includes(place));
  return same
    ? { state: 'same', now: addressText(same) }
    : { state: 'differs', now: addressText(current[0]) };
}

/** A street as it is compared: no case, accents, punctuation or spaces («Myrveien 11 D»). */
const streetKey = (s: string) => fold(s).replace(/[^\p{L}\p{N}]+/gu, '');

/** The same street and number, and the same post code when both have one. */
export function sameAddress(
  a: ImportedAddress,
  b: Pick<ContactAddress, 'street' | 'postal_code'>
): boolean {
  if (!b.street || streetKey(a.street) !== streetKey(b.street)) return false;
  return !a.postal_code || !b.postal_code || a.postal_code === b.postal_code.trim();
}

/** A street address from a phone directory against where they live now. */
export function addressState(
  address: ImportedAddress,
  addresses: readonly Pick<
    ContactAddress,
    'street' | 'postal_code' | 'city' | 'country' | 'moved_out_at'
  >[]
): { state: RowState; now: string | null } {
  if (addresses.some((a) => sameAddress(address, a))) return { state: 'same', now: null };
  const current = addresses.find((a) => !a.moved_out_at);
  return current ? { state: 'differs', now: addressText(current) } : { state: 'new', now: null };
}

/** What a hit has in common with what WhoareYou has about someone: a phone, an address. */
export function hitMatch(
  hit: DirectoryHit,
  have: {
    fields: readonly Pick<ContactField, 'type' | 'value'>[];
    addresses: readonly Pick<ContactAddress, 'street' | 'postal_code'>[];
  }
): 'phone' | 'address' | null {
  if (hit.phones.some((p) => contactState('phone', p, have.fields) === 'same')) return 'phone';
  if (hit.address && have.addresses.some((a) => sameAddress(hit.address!, a))) return 'address';
  return null;
}

type Birthday = { birth_day: number | null; birth_month: number | null; birth_year: number | null };

/** The birthday: the same day and month (a year on either side alone is not a clash). */
export function birthdayState(
  incoming: NonNullable<ImportedProfile['birthday']>,
  person: Birthday | null
): RowState {
  if (!person || person.birth_day === null || person.birth_month === null) return 'new';
  if (person.birth_day !== incoming.day || person.birth_month !== incoming.month) return 'differs';
  if (incoming.year !== null && person.birth_year !== null && incoming.year !== person.birth_year) {
    return 'differs';
  }
  return incoming.year !== null && person.birth_year === null ? 'new' : 'same';
}

/** A group's name to compare by: no case, accents, punctuation or «AS», «ASA», «Ltd» … */
export function groupKey(name: string): string {
  return fold(name)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\b(as|asa|sa|ab|ltd|inc|llc|gmbh|plc|ba|da|ans)$/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const sameTitle = (a: string | null, b: string | null) =>
  fold(a ?? '').trim() === fold(b ?? '').trim();

/**
 * A job or school against the groups they are in. same: in that group with that title (a
 * school: any title when one side has none). differs: still in that group with another title,
 * and the job is current too (only one current membership per group): `link` is that one.
 */
export function membershipState(
  group: string,
  title: string | null,
  current: boolean,
  links: readonly Pick<ContactGroupLink, 'link_id' | 'company_name' | 'title' | 'end_date'>[],
  school = false
): { state: RowState; link: (typeof links)[number] | null } {
  const key = groupKey(group);
  const there = links.filter((l) => groupKey(l.company_name) === key);
  const same = there.find((l) => sameTitle(l.title, title) || (school && (!l.title || !title)));
  if (same) return { state: 'same', link: same };
  const clash = current ? there.find((l) => !l.end_date) : undefined;
  return clash ? { state: 'differs', link: clash } : { state: 'new', link: null };
}

/** The first day of the month (or of the year), YYYY-MM-DD. */
export function startDate(ym: YearMonth | null): string | null {
  if (!ym) return null;
  return `${ym.year}-${String(ym.month ?? 1).padStart(2, '0')}-01`;
}

/** The last day of the month (or of the year), YYYY-MM-DD. */
export function endDate(ym: YearMonth | null): string | null {
  if (!ym) return null;
  const m = ym.month ?? 12;
  const last = new Date(Date.UTC(ym.year, m, 0)).getUTCDate();
  return `${ym.year}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

/** A school year runs from August to June: «2012–2015» is August 2012 to June 2015. */
export function schoolDates(
  s: Pick<ImportedSchool, 'start_year' | 'end_year'>,
  today = new Date()
) {
  const end = s.end_year !== null ? `${s.end_year}-06-30` : null;
  return {
    start_date: s.start_year !== null ? `${s.start_year}-08-01` : null,
    // Not over yet: still a student there
    end_date: end && end <= today.toISOString().slice(0, 10) ? end : null
  };
}

// ── Family words ────────────────────────────────────────────────────────────

const P = (type: string): RelationChoice => ({ type, inverse: false });
const I = (type: string): RelationChoice => ({ type, inverse: true });

/**
 * What a family word on Facebook says the relative is to the profile's person, as a
 * relationship type here (from its other end when `inverse`). Norwegian and English, as
 * Facebook writes them («Datter», «Kusine», «Brother-in-law», «Gift med», «Married to»).
 */
const FAMILY_WORDS: [RegExp, RelationChoice][] = [
  // The partner first: «Gift med», «Married to», «In a relationship with» …
  [/^(gift med|married to|ektemann|ektefelle|kone|hustru|mann|husband|wife|spouse)$/, P('spouse')],
  [/^(samboer|samboer med|in a domestic partnership with|cohabitant)$/, P('cohabitant')],
  [/^(i et registrert partnerskap med|in a civil union with|partner|partner med)$/, P('partner')],
  [
    /^(forlovet med|engaged to|kjaereste|kjaereste med|i et forhold med|in a relationship with|in an open relationship with|i et apent forhold med|boyfriend|girlfriend|fiance|fiancee|forlovede)$/,
    P('boyfriend_girlfriend')
  ],
  [/^(separert fra|skilt fra|separated from|divorced from|ex|eks|tidligere ektefelle)$/, P('ex')],
  // In-laws before the words they end in («svigerfar», «father-in-law»)
  [/^(sviger\w*|svoger|svigerinne|\w+[- ]in[- ]law)$/, P('in-law')],
  [
    /^(stefar|stemor|steforelder|stepfather|stepmother|stepparent|stepdad|stepmom)$/,
    P('stepparent')
  ],
  [/^(stesonn|stedatter|stebarn|stepson|stepdaughter|stepchild)$/, I('stepparent')],
  [
    /^(stebror|stesoster|stepbrother|stepsister|halvbror|halvsoster|half[- ]brother|half[- ]sister)$/,
    P('sibling')
  ],
  [/^(gudfar|gudmor|fadder|godfather|godmother|godparent)$/, P('godparent')],
  [/^(gudsonn|guddatter|gudbarn|godson|goddaughter|godchild)$/, I('godparent')],
  [/^(far|mor|pappa|mamma|forelder|father|mother|parent|dad|mom|mum)$/, P('parent')],
  [/^(sonn|datter|barn|son|daughter|child)$/, I('parent')],
  [/^(bror|soster|sosken|brother|sister|sibling)$/, P('sibling')],
  [
    /^(bestefar|bestemor|besteforelder|farfar|farmor|morfar|mormor|grandfather|grandmother|grandparent|grandpa|grandma)$/,
    P('grandparent')
  ],
  [
    /^(barnebarn|sonnesonn|sonnedatter|dattersonn|datterdatter|grandson|granddaughter|grandchild)$/,
    I('grandparent')
  ],
  [/^(onkel|tante|farbror|morbror|faster|moster|uncle|aunt)$/, P('uncle_aunt')],
  [/^(nevo|niese|brorsonn|brordatter|sostersonn|sosterdatter|nephew|niece)$/, I('uncle_aunt')],
  [/^(fetter|kusine|soskenbarn|cousin)$/, P('cousin')]
];

/** The relationship a family word stands for; null when it is not one we know. */
export function familyChoice(word: string | null): RelationChoice | null {
  if (!word) return null;
  const key = fold(word)
    .replace(/\(.*?\)/g, '') // «Cousin (female)»
    .replace(/[.:]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [pattern, choice] of FAMILY_WORDS) if (pattern.test(key)) return choice;
  return null;
}

/** Any relationship between the two, either way round. */
export function related(
  a: string,
  b: string,
  relationships: readonly { a: string; b: string }[]
): boolean {
  return relationships.some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
}
