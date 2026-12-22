// «Hva ble lest» (S-10, AccessLogExport.svelte): who can be picked, the period as times the
// server takes, and the rows as CSV (toCsv in lib/ui/data-table.ts, which escapes formulas).
import type { AccessLogActor, AccessLogQuery, AccessLogRow } from '#contracts';
import { intlLocale, t } from '#lib/i18n/i18n.svelte.ts';
import { toCsv } from '#lib/ui/data-table.ts';
import { formatStamp, parseDay } from '#lib/ui/format.ts';
import { countryName } from './system.ts';

/** «Mor Test», «Agent (AI-nøkkel) · Mor Test», with the household in the system view. */
export function actorLabel(actor: AccessLogActor): string {
  const name =
    actor.kind === 'token'
      ? t('accessLog.token', { name: actor.name })
      : actor.kind === 'guest'
        ? t('accessLog.guest', { name: actor.name })
        : actor.name;
  return actor.detail ? `${name} · ${actor.detail}` : name;
}

/** The value of an actor in the picker, and back. */
export const actorValue = (actor: AccessLogActor) => `${actor.kind}:${actor.id}`;

/**
 * The query for an actor and two calendar days (YYYY-MM-DD, both included, local time),
 * or null when the period runs backwards or a field is empty.
 */
export function periodQuery(value: string, from: string, to: string): AccessLogQuery | null {
  const [kind, id] = value.split(':');
  if ((kind !== 'user' && kind !== 'token' && kind !== 'guest') || !id || !from || !to) return null;
  const start = parseDay(from);
  const end = parseDay(to);
  end.setDate(end.getDate() + 1);
  if (end <= start) return null;
  return { kind, id, from: start.toISOString(), to: end.toISOString() };
}

const place = (country: string | null) =>
  !country ? '' : country === 'LOCAL' ? t('accessLog.local') : countryName(country, intlLocale());

/** The rows as CSV with a header in the user's language. */
export function accessLogCsv(rows: readonly AccessLogRow[]): string {
  return toCsv(
    [
      t('accessLog.columns.at'),
      t('accessLog.columns.user'),
      t('accessLog.columns.token'),
      t('accessLog.columns.guest'),
      t('accessLog.columns.household'),
      t('accessLog.columns.method'),
      t('accessLog.columns.route'),
      t('accessLog.columns.ids'),
      t('accessLog.columns.status'),
      t('accessLog.columns.rows'),
      t('accessLog.columns.ip'),
      t('accessLog.columns.country'),
      t('accessLog.columns.device')
    ],
    rows.map((r) => [
      formatStamp(r.at),
      r.user ?? '',
      r.token ?? '',
      r.guest ?? '',
      r.household ?? '',
      r.method,
      r.route,
      r.ids,
      String(r.status),
      r.rows === null ? '' : String(r.rows),
      r.ip ?? '',
      place(r.country),
      r.device ?? ''
    ])
  );
}
