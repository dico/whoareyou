// System administration (Innstillinger → Systemadministrasjon): the tabs, and the small
// rules the page needs. Who may reach the app is decided by the server (utils/ip.js); the
// page only helps to write the lists, and shows what the server says.
import type { MessageKey } from '#lib/i18n/i18n.svelte.ts';

export const SYSTEM_TABS = [
  'households',
  'log',
  'signIn',
  'email',
  'access',
  'monitoring'
] as const;
export type SystemTab = (typeof SYSTEM_TABS)[number];

/** ?tab= → a tab; anything else is the first. */
export function systemTabFrom(value: string | null): SystemTab {
  return SYSTEM_TABS.find((tab) => tab === value) ?? 'households';
}

export const SYSTEM_TAB_LABEL: Record<SystemTab, MessageKey> = {
  households: 'system.tabs.households',
  log: 'system.tabs.log',
  signIn: 'system.tabs.signIn',
  email: 'system.tabs.email',
  access: 'system.tabs.access',
  monitoring: 'system.tabs.monitoring'
};

/** Whether the user is a system admin (the server checks again). */
export function isSystemAdmin(user: { is_system_admin?: boolean } | undefined): boolean {
  return user?.is_system_admin === true;
}

/** «a, b ,, c» → ['a', 'b', 'c']. */
export function splitList(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Adds an entry to a comma-separated list, once. */
export function addToList(value: string, entry: string): string {
  const list = splitList(value);
  return (list.includes(entry) ? list : [...list, entry]).join(', ');
}

/** An IPv4 address's /24 network («84.212.10.4» → «84.212.10.0/24»); null for IPv6. */
export function networkOf(ip: string): string | null {
  const parts = ip.split('.');
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p))) return null;
  return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
}

/**
 * The countries offered for the country whitelist (ISO codes, as v1 had them). Names come
 * from the browser, in the user's language (countryName).
 */
export const COUNTRY_CODES: readonly string[] = (
  'AF AL DZ AD AO AR AM AU AT AZ BS BH BD BY BE BO BA BR BG CA CL CN CO HR CU CY CZ DK ' +
  'DO EC EG EE ET FI FR GE DE GH GR GL GT HK HU IS IN ID IR IQ IE IL IT JP JO KZ KE KR ' +
  'KW LV LB LT LU MY MT MX MD MC MA NL NZ NG NO PK PA PE PH PL PT QA RO RU SA RS SG SK ' +
  'SI ZA ES SE CH TW TH TR UA AE GB US UY VN FO AX SJ'
).split(' ');

/** A country to pick: its code and its name in the reader's language. */
export type Country = { code: string; name: string };

/** «NO» → «Norge» in the given locale; the code when the browser does not know it. */
export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The countries that match what was typed (name or code), not those already chosen. */
export function matchCountries(
  query: string,
  chosen: readonly string[],
  locale: string
): Country[] {
  const q = query.trim().toLowerCase();
  return COUNTRY_CODES.filter((code) => !chosen.includes(code))
    .map((code) => ({ code, name: countryName(code, locale) }))
    .filter(({ code, name }) => !q || name.toLowerCase().includes(q) || code.toLowerCase() === q)
    .sort((a, b) => a.name.localeCompare(b.name, locale))
    .slice(0, 12);
}
