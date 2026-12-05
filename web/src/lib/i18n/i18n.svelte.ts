// t(): typed keys from v1's translation files (frontend/locales), shared until the switch.
// Norwegian is bundled; English is loaded when someone picks it. The language follows v1:
// localStorage 'locale' first, then the user's setting from /api/auth/me (setLocale).
import nb from '#locales/nb.json';
import { escapeHtml, flatten, interpolate, type Leaves, type Params } from './messages.ts';

export type Locale = 'nb' | 'en';
export type MessageKey = Leaves<typeof nb>;
export type { Params };

const LOADERS: Record<Locale, () => Promise<typeof nb>> = {
  nb: () => Promise.resolve(nb),
  // Fails to type-check if en.json is missing a key that nb.json has.
  en: () => import('#locales/en.json').then((module) => module.default)
};

/** Intl locale for dates and numbers (lib/ui/format.ts). */
const INTL: Record<Locale, string> = { nb: 'nb-NO', en: 'en-GB' };

let current = $state.raw<{ locale: Locale; messages: Map<string, string> }>({
  locale: 'nb',
  messages: flatten(nb)
});

export function isLocale(value: unknown): value is Locale {
  return value === 'nb' || value === 'en';
}

export function locale(): Locale {
  return current.locale;
}

export function intlLocale(): string {
  return INTL[current.locale];
}

/**
 * Translate. The result is plain text: Svelte escapes it when it is shown, so params are safe
 * as long as the result is not passed to {@html}. Use tHtml for the few texts with markup.
 */
export function t(key: MessageKey, params?: Params): string {
  const text = current.messages.get(key) ?? key;
  return params ? interpolate(text, params) : text;
}

/** For keys built from data (a relationship type name): whether there is a text for it. */
export function hasMessage(key: string): key is MessageKey {
  return current.messages.has(key);
}

/** For texts that contain markup, shown with {@html}. Params are escaped; the text itself is ours. */
export function tHtml(key: MessageKey, params: Params = {}): string {
  const escaped = Object.fromEntries(
    Object.entries(params).map(([name, value]) => [name, escapeHtml(String(value))])
  );
  return t(key, escaped);
}

/** Switch language, remembered in the same place as v1 (localStorage 'locale'). */
export async function setLocale(next: Locale): Promise<void> {
  if (next === current.locale) return;
  const messages = flatten(await LOADERS[next]());
  current = { locale: next, messages };
  document.documentElement.lang = next;
  localStorage.setItem('locale', next);
}

/** Language before the user is known: v1's saved choice, else the browser's. */
export function initialLocale(): Locale {
  const saved = localStorage.getItem('locale');
  if (isLocale(saved)) return saved;
  return /^(nb|nn|no)\b/.test(navigator.language) ? 'nb' : 'en';
}
