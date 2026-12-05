// Dates, numbers, amounts and ages: formatted here only, never with
// toLocale…String in pages (docs/v2-plan.md §5.1). Follows the language from lib/i18n.
import { intlLocale } from '#lib/i18n/i18n.svelte.ts';

const cache = new Map<string, Intl.DateTimeFormat>();

function dateFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = intlLocale() + JSON.stringify(options);
  let format = cache.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(intlLocale(), options);
    cache.set(key, format);
  }
  return format;
}

/** 14:03:27 (from a Date or epoch milliseconds) */
export function formatTime(at: Date | number): string {
  return dateFormat({ timeStyle: 'medium' }).format(at);
}
