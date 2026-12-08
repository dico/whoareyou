import { z } from 'zod';

// In the browser, zod checks without code it compiles at run time: the app's
// Content-Security-Policy forbids eval, and zod's first z.object() would try `Function('')` to
// find out (a violation in the console, though zod copes). Here, before any schema is made:
// index.ts exports this file first. The API keeps zod's compiled checks.
if ('document' in globalThis) z.config({ jitless: true });

/**
 * A MySQL TINYINT(1) as the API sends it today: 0/1 from plain selects,
 * true/false where a route converts it. Always a boolean after parsing.
 */
export const Flag = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(Boolean);

/**
 * A DATETIME or TIMESTAMP column, sent as an ISO string in UTC.
 * DATE columns come the same way today (midnight Oslo time in UTC, so the
 * day before at 22:00 or 23:00); read those with the date helpers, not by
 * slicing the string.
 */
export const Timestamp = z.string();

/**
 * A web address someone typed or a page gave us: http:// or https:// and something after it.
 * Anything else (javascript:, data:, a bare word) is not a link to show or open.
 */
export function isWebUrl(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^https?:\/\/\S/i.test(value.trim());
}

export const Pagination = z.object({
  total: z.number().int(),
  page: z.number().int(),
  limit: z.number().int(),
  pages: z.number().int()
});
export type Pagination = z.infer<typeof Pagination>;
