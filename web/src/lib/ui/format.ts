// Dates, numbers, amounts and ages: formatted here only, never with
// toLocale…String in pages (docs/v2-plan.md §5.1). Norwegian until lib/i18n
// picks the language (phase 2).

const LOCALE = 'nb-NO';

const time = new Intl.DateTimeFormat(LOCALE, { timeStyle: 'medium' });

/** 14:03:27 (from a Date or epoch milliseconds) */
export function formatTime(at: Date | number): string {
  return time.format(at);
}
