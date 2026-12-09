// Enhetsregisteret (Brønnøysundregistrene) for a company's group: «Hent fra Brønnøysund» on
// its page searches by name or looks up the org number, and the owner picks what to keep.
// The register is open (no key, JSON, data.brreg.no). Only the name or the org number
// searched for leaves the server, with a plain User-Agent: no one's data. The host is fixed,
// so there is nothing to guard against beyond a time limit; answers are kept for a while
// (the register changes slowly, and the sheet asks again as the owner goes back and forth).
import type { BrregUnit } from '../../contracts.ts';
import { AppError, NotFoundError, ValidationError } from '../../platform/errors.ts';

const BASE = 'https://data.brreg.no/enhetsregisteret/api';
const TIMEOUT_MS = 8_000;
const CACHE_MS = 10 * 60_000;
const CACHE_MAX = 300;
/** Hits per kind (main units and sub-units each). */
const PAGE = 10;

// ── The org number ──────────────────────────────────────────────────────────────────────

const WEIGHTS = [3, 2, 7, 6, 5, 4, 3, 2] as const;

/** Nine digits whose last is the mod 11 check digit of the rest, as every org number's is. */
export function isOrgNumber(nr: string): boolean {
  if (!/^\d{9}$/.test(nr)) return false;
  const sum = WEIGHTS.reduce((s, w, i) => s + w * Number(nr[i]), 0);
  const check = 11 - (sum % 11);
  if (check === 10) return false;
  return (check === 11 ? 0 : check) === Number(nr[8]);
}

/** The org number without spaces, or 400 (nothing is sent to the register for a bad one). */
export function checkOrgNumber(input: string): string {
  const nr = input.replace(/\s/g, '');
  // v1's words for this, which its test and form know
  if (!/^\d{9}$/.test(nr)) {
    throw new ValidationError('Invalid org number (must be 9 digits)', { org_number: 'Must be 9 digits' });
  }
  if (!isOrgNumber(nr)) {
    throw new ValidationError('Invalid org number (check digit)', { org_number: 'Not a valid org number' });
  }
  return nr;
}

// ── Words as words ───────────────────────────────────────────────────────────────────────

/** Organisational forms and the like that stay in capitals in a name. */
const KEEP_UPPER = new Set([
  'AS', 'ASA', 'ANS', 'DA', 'SA', 'BA', 'NUF', 'KF', 'IKS', 'SF', 'BL', 'ENK', 'FLI', 'STI', 'HF',
  'KS', 'IL', 'IF', 'FK', 'BIL', 'BBL', 'BRL', 'NAV', 'NRK', 'NTNU', 'NHO', 'LO', 'SFO', 'AKS',
  'II', 'III', 'IV', 'AB', 'ABA', 'MVA', 'KO', 'TV', 'IT', 'HMS', 'UK', 'USA', 'EU', 'NSB', 'DNB'
]);
/** Small words, lower-case inside a name. */
const KEEP_LOWER = new Set(['og', 'i', 'på', 'av', 'for', 'til', 'med', 'ved', 'fra', 'eller', 'som', 'in', 'of', 'and', 'the']);

/**
 * The register writes names and places in capitals («AKROBATEN - BARNEHAGE AS», «INDRE
 * FOSEN»): as words («Akrobaten - Barnehage AS», «Indre Fosen»). A text that already has
 * small letters is left as it is.
 */
export function asWords(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (/\p{Ll}/u.test(clean)) return clean;
  return clean
    .split(' ')
    .map((word, i) => {
      const letters = word.replace(/[^\p{L}]/gu, '');
      if (KEEP_UPPER.has(letters)) return word;
      const lower = word.toLocaleLowerCase('nb');
      if (i > 0 && KEEP_LOWER.has(letters.toLocaleLowerCase('nb'))) return lower;
      // Each part of «MO-I-RANA» or «(NORGE)» gets its capital
      return lower.replace(/(^|[-/(.&])(\p{L})/gu, (_, before: string, c: string) => before + c.toLocaleUpperCase('nb'));
    })
    .join(' ');
}

// ── A unit as the group's fields ─────────────────────────────────────────────────────────

type Raw = Record<string, unknown>;

const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const day = (v: unknown): string | null => {
  const s = text(v);
  return s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

/** «Handelsbakken 11, 7105 Stadsbygd»; another country is named at the end. */
function addressLine(v: unknown): { line: string | null; place: string | null } {
  if (!isRaw(v)) return { line: null, place: null };
  const lines = Array.isArray(v.adresse)
    ? v.adresse.map(text).filter((s): s is string => Boolean(s)).map(asWords)
    : [];
  const place = text(v.poststed) ? asWords(text(v.poststed) as string) : null;
  const post = [text(v.postnummer), place].filter(Boolean).join(' ');
  const country = text(v.landkode) && text(v.landkode) !== 'NO' ? text(v.land) : null;
  const parts = [...lines, post, country].filter((s): s is string => Boolean(s));
  return { line: parts.length ? parts.join(', ') : null, place: place ?? (text(v.kommune) ? asWords(text(v.kommune) as string) : null) };
}

/** «akrobat1.barnehage.no/» as a link: https://akrobat1.barnehage.no. */
function website(v: unknown): string | null {
  const site = text(v);
  if (!site) return null;
  const bare = site.replace(/\/+$/, '');
  return /^https?:\/\//i.test(bare) ? bare : `https://${bare}`;
}

/**
 * A unit from the register (a main unit from /enheter, a sub-unit from /underenheter) as the
 * group's fields. A main unit's address is its business address, a sub-unit's where it is;
 * the postal address when that is all there is.
 */
export function toBrregUnit(raw: unknown, kind: 'main' | 'sub'): BrregUnit {
  const r = isRaw(raw) ? raw : {};
  const form = isRaw(r.organisasjonsform) ? r.organisasjonsform : {};
  const industry = isRaw(r.naeringskode1) ? text(r.naeringskode1.beskrivelse) : null;
  const where = addressLine(kind === 'sub' ? (r.beliggenhetsadresse ?? r.postadresse) : (r.forretningsadresse ?? r.postadresse));
  const parentNr = text(r.overordnetEnhet);
  const employees = typeof r.antallAnsatte === 'number' && Number.isInteger(r.antallAnsatte) ? r.antallAnsatte : null;
  return {
    org_number: String(r.organisasjonsnummer ?? ''),
    name: asWords(text(r.navn) ?? ''),
    kind,
    form: text(form.beskrivelse),
    form_code: text(form.kode),
    industry,
    address: where.line,
    place: where.place,
    website: website(r.hjemmeside),
    email: text(r.epostadresse)?.toLowerCase() ?? null,
    phone: text(r.telefon) ?? text(r.mobil),
    employees,
    founded: day(r.stiftelsesdato) ?? day(r.oppstartsdato),
    parent: kind === 'sub' && parentNr ? { org_number: parentNr, name: null } : null,
    deleted: day(r.slettedato) ?? day(r.nedleggelsesdato),
    bankrupt: r.konkurs === true,
    winding_up: r.underAvvikling === true || r.underTvangsavviklingEllerTvangsopplosning === true
  };
}

// ── The register ─────────────────────────────────────────────────────────────────────────

const cache = new Map<string, { at: number; value: unknown }>();

/** Forget what the register said (the tests). */
export function clearBrregCache(): void {
  cache.clear();
}

function upstream(cause?: unknown): AppError {
  return new AppError('Brønnøysundregistrene did not answer', 502, { code: 'upstream', cause });
}

/** The register's JSON for a path, null when it has no such unit (404, or 410: removed). */
async function brregGet(path: string): Promise<unknown> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  let value: unknown;
  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'WhoareYou' },
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (res.status === 404 || res.status === 410) value = null;
    else if (!res.ok) throw upstream(new Error(`brreg ${res.status}`));
    else value = await res.json();
  } catch (err) {
    throw err instanceof AppError ? err : upstream(err);
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(path, { at: Date.now(), value });
  return value;
}

function embedded(page: unknown, key: 'enheter' | 'underenheter'): unknown[] {
  if (!isRaw(page) || !isRaw(page._embedded)) return [];
  const list = page._embedded[key];
  return Array.isArray(list) ? list : [];
}

/** The names of main units by org number, in one request; none when that fails. */
async function namesOf(orgNumbers: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const wanted = orgNumbers.filter(isOrgNumber);
  if (!wanted.length) return names;
  try {
    const page = await brregGet(`/enheter?organisasjonsnummer=${wanted.join(',')}&size=${wanted.length}`);
    for (const raw of embedded(page, 'enheter')) {
      const unit = toBrregUnit(raw, 'main');
      names.set(unit.org_number, unit.name);
    }
  } catch {
    // The parent's name is a help in the list, not needed to pick
  }
  return names;
}

/**
 * Main units and sub-units whose name matches, each sub-unit after its main unit when both
 * are hits (Akrobaten - Barnehage AS, then the kindergarten itself), the rest after.
 */
export async function searchBrreg(name: string): Promise<BrregUnit[]> {
  const q = encodeURIComponent(name.trim());
  const [mainPage, subPage] = await Promise.all([
    brregGet(`/enheter?navn=${q}&size=${PAGE}`),
    brregGet(`/underenheter?navn=${q}&size=${PAGE}`)
  ]);
  const mains = embedded(mainPage, 'enheter').map((r) => toBrregUnit(r, 'main'));
  const subs = embedded(subPage, 'underenheter').map((r) => toBrregUnit(r, 'sub'));

  const names = new Map(mains.map((u) => [u.org_number, u.name]));
  const missing = [...new Set(subs.map((s) => s.parent?.org_number).filter((nr): nr is string => !!nr && !names.has(nr)))];
  for (const [nr, n] of await namesOf(missing)) names.set(nr, n);
  for (const s of subs) if (s.parent) s.parent.name = names.get(s.parent.org_number) ?? null;

  const out: BrregUnit[] = [];
  const placed = new Set<string>();
  for (const main of mains) {
    out.push(main);
    for (const sub of subs) {
      if (sub.parent?.org_number === main.org_number && !placed.has(sub.org_number)) {
        out.push(sub);
        placed.add(sub.org_number);
      }
    }
  }
  for (const sub of subs) if (!placed.has(sub.org_number)) out.push(sub);
  return out;
}

/**
 * The unit with this org number: a main unit, or else a sub-unit (with its main unit's
 * name). 404 when the register has neither; a deleted unit comes back with `deleted`.
 */
export async function lookUpBrregUnit(orgNumber: string): Promise<BrregUnit> {
  const nr = checkOrgNumber(orgNumber);
  const main = await brregGet(`/enheter/${nr}`);
  if (main) return toBrregUnit(main, 'main');
  const sub = await brregGet(`/underenheter/${nr}`);
  if (!sub) throw new NotFoundError('Organization not found');
  const unit = toBrregUnit(sub, 'sub');
  if (unit.parent) {
    const names = await namesOf([unit.parent.org_number]);
    unit.parent.name = names.get(unit.parent.org_number) ?? null;
  }
  return unit;
}
