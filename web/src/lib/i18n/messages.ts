// Pure helpers behind t(): no state, so they can be tested without Svelte.

/** Every dot path to a string in a nested message object: 'common.save' | 'nav.map' | … */
export type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

export type Params = Record<string, string | number>;

type Tree = { [key: string]: string | Tree };

/** { common: { save: 'Lagre' } } → Map { 'common.save' → 'Lagre' }, so lookups are one step. */
export function flatten(tree: Tree, prefix = '', out = new Map<string, string>()) {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else flatten(value, path, out);
  }
  return out;
}

/** 'Hei, {name}' + { name: 'Ola' } → 'Hei, Ola'. Unknown placeholders are left as they are. */
export function interpolate(text: string, params: Params): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match
  );
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);
}

/** The {placeholders} in a text, sorted: used to check that every language has the same ones. */
export function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? '').sort();
}
