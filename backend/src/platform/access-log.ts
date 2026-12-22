// The access log (S-10): what was read, and by whom. One row per call with a login, an AI
// token or a portal guest (http/access-log.ts decides what to record). docs/security.md
// «Access log».
//
// - Never slows a request: rows wait in memory and go to the database in batches, when
//   BATCH rows have gathered or WAIT_MS after the first, fire and forget like utils/audit.js.
//   A failed insert loses that batch and says so on stderr. A restart loses at most the
//   last few seconds.
// - The country is looked up when the batch is written (platform/geoip.ts, a local file), so
//   it is where the address was at the time.
// - Kept for 12 months: cleanAccessLog runs every hour (jobs.ts).
// - readsSince / readersSince are for the alerts («unusually many reads by one account or
//   token»).
import type { Knex } from 'knex';
import { db } from '../db.js';
import { countryOf } from './geoip.ts';

export type AccessEntry = {
  at: Date;
  tenantId: number | null;
  userId: number | null;
  tokenId: number | null;
  guestId: number | null;
  method: string;
  route: string;
  params: Record<string, unknown> | null;
  status: number;
  rows: number | null;
  ip: string | null;
  device: string | null;
};

const BATCH = 200;
const WAIT_MS = 5_000;
export const KEEP_MONTHS = 12;

let buffer: AccessEntry[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

/** Queue one row. Returns at once; the row is written with the next batch. */
export function recordAccess(entry: AccessEntry): void {
  buffer.push(entry);
  if (buffer.length >= BATCH) {
    void flushAccessLog();
  } else if (!timer) {
    timer = setTimeout(() => void flushAccessLog(), WAIT_MS);
    timer.unref?.();
  }
}

const toRow = (e: AccessEntry) => ({
  created_at: e.at,
  tenant_id: e.tenantId,
  user_id: e.userId,
  api_token_id: e.tokenId,
  portal_guest_id: e.guestId,
  method: e.method.slice(0, 7),
  route: e.route.slice(0, 200),
  params: e.params && Object.keys(e.params).length ? JSON.stringify(e.params) : null,
  status: e.status,
  row_count: e.rows,
  ip_address: e.ip ? e.ip.slice(0, 45) : null,
  country: countryOf(e.ip),
  device: e.device ? e.device.slice(0, 100) : null
});

/** Write what is waiting now. Never throws. The API tests call it before they look. */
export async function flushAccessLog(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!buffer.length) return;
  const batch = buffer;
  buffer = [];
  try {
    await db('access_log').insert(batch.map(toRow));
  } catch (err) {
    console.error(`[access-log] ${batch.length} rows lost:`, err instanceof Error ? err.message : err);
  }
}

/** Deletes rows older than KEEP_MONTHS, a few thousand at a time. Returns how many. */
export async function cleanAccessLog(now = new Date()): Promise<number> {
  const before = new Date(now);
  before.setMonth(before.getMonth() - KEEP_MONTHS);
  let removed = 0;
  for (;;) {
    const n = (await db('access_log').where('created_at', '<', before).limit(5000).del()) as number;
    removed += n;
    if (n < 5000) return removed;
  }
}

/** Who did the reading: an account (its own calls and its AI tokens'), one AI token, or a portal guest. */
export type Reader = { userId: number } | { tokenId: number } | { guestId: number };

export type Reads = {
  /** Successful reads (GET, status below 400). */
  requests: number;
  /** What they returned: a list counts its rows, anything else counts one. */
  objects: number;
};

const READ = (q: Knex.QueryBuilder) => q.where('method', 'GET').where('status', '<', 400);

const countsOf = (row: { requests?: unknown; objects?: unknown } | undefined): Reads => ({
  requests: Number(row?.requests ?? 0),
  objects: Number(row?.objects ?? 0)
});

const COUNTS = ['COUNT(*) AS requests', 'COALESCE(SUM(COALESCE(row_count, 1)), 0) AS objects'];

/** How much one reader has read since `since` (written rows and those still waiting). */
export async function readsSince(reader: Reader, since: Date): Promise<Reads> {
  await flushAccessLog();
  const q = READ(db('access_log')).where('created_at', '>=', since);
  if ('userId' in reader) q.where('user_id', reader.userId);
  else if ('tokenId' in reader) q.where('api_token_id', reader.tokenId);
  else q.where('portal_guest_id', reader.guestId);
  const row = (await q.select(db.raw(COUNTS.join(', '))).first()) as { requests?: unknown; objects?: unknown };
  return countsOf(row);
}

/**
 * Every reader since `since` with at least `minObjects` read: sessions per account, and
 * each AI token on its own (a token's calls are not counted again under its account here).
 */
export async function readersSince(
  since: Date,
  minObjects = 1
): Promise<(Reads & { tenantId: number | null; reader: Reader })[]> {
  await flushAccessLog();
  const rows = (await READ(db('access_log'))
    .where('created_at', '>=', since)
    .groupBy('tenant_id', 'user_id', 'api_token_id', 'portal_guest_id')
    .havingRaw('objects >= ?', [minObjects])
    .select(
      'tenant_id',
      'user_id',
      'api_token_id',
      'portal_guest_id',
      db.raw(COUNTS.join(', '))
    )) as {
    tenant_id: number | null;
    user_id: number | null;
    api_token_id: number | null;
    portal_guest_id: number | null;
    requests: unknown;
    objects: unknown;
  }[];
  return rows.flatMap((r) => {
    const reader: Reader | null = r.api_token_id
      ? { tokenId: r.api_token_id }
      : r.user_id
        ? { userId: r.user_id }
        : r.portal_guest_id
          ? { guestId: r.portal_guest_id }
          : null;
    return reader ? [{ tenantId: r.tenant_id, reader, ...countsOf(r) }] : [];
  });
}
