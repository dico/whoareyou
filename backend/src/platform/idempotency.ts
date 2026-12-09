// A write sent again with the same Idempotency-Key gets the first answer back instead of being
// done twice. The composer gives a post and each of its photos a key (a random UUID), and
// sends them again when the network fails: the first request may have reached the server
// even though its answer never came back (an iPhone on a weak connection: «Load failed»).
//
// Keys are per household and user, and are kept for a day (idempotency_keys, migration 121).
// The first request holds its key while it runs; a repeat that comes meanwhile waits for its
// answer. Only a 2xx answer is kept: after an error the key is let go, so a retry runs again.
// Used on POST /api/posts and POST /api/posts/:uuid/media (routes/posts.js, routes/uploads.js).
import type { RequestHandler, Response } from 'express';
import { db } from '../db.js';
import { ctxFromRequest } from './ctx.ts';
import { AppError, ConflictError } from './errors.ts';

const TABLE = 'idempotency_keys';
const KEY = /^[\w.:-]{16,100}$/;
/** How long an answer is kept. */
const KEEP_MS = 24 * 60 * 60 * 1000;
/** How long a repeat waits for the first request to answer. */
const WAIT_MS = 20_000;
/** A key held longer than this without an answer was left by a crash, and is let go. */
const STALE_MS = 5 * 60 * 1000;

type Row = {
  id: number;
  route: string;
  status: number | null;
  body: string | null;
  created_at: Date | string;
};

const age = (row: Row) => Date.now() - new Date(row.created_at).getTime();
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

function isDuplicate(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === 'ER_DUP_ENTRY';
}

/** Keeps the answer once the route gives it (only a 2xx; otherwise the key is let go). */
function keepAnswer(res: Response, id: number) {
  const send = res.json.bind(res);
  res.json = (body: unknown) => {
    const status = res.statusCode;
    const saved =
      status >= 200 && status < 300
        ? db(TABLE).where({ id }).update({ status, body: JSON.stringify(body ?? null) })
        : db(TABLE).where({ id }).del();
    // The answer goes out once it is kept, so a repeat right after finds it
    void saved
      .catch(() => undefined)
      .then(() => send(body));
    return res;
  };
}

export const idempotent: RequestHandler = async (req, res, next) => {
  const key = req.get('Idempotency-Key');
  if (!key) return next();
  try {
    if (!KEY.test(key)) throw new AppError('Invalid Idempotency-Key', 400);
    const ctx = ctxFromRequest(req);
    // Portal guests and the system have no user to keep keys for
    if (ctx.userId === null) return next();
    const owner = { tenant_id: ctx.tenantId, user_id: ctx.userId, idem_key: key };
    const route = `${req.method} ${req.originalUrl.split('?')[0] ?? ''}`.slice(0, 200);
    const waitUntil = Date.now() + WAIT_MS;

    for (;;) {
      const row = (await db(TABLE).where(owner).first()) as Row | undefined;
      if (!row || age(row) > KEEP_MS || (row.status === null && age(row) > STALE_MS)) {
        if (row) await db(TABLE).where({ id: row.id }).del();
        try {
          // The time from here, not the database's now(): read back through the same driver,
          // so the age is right whatever time zone either side runs in
          const [id] = await db(TABLE).insert({ ...owner, route, created_at: new Date() });
          // Answers older than a day go now and then, with the user's next key
          await db(TABLE)
            .where({ tenant_id: ctx.tenantId, user_id: ctx.userId })
            .where('created_at', '<', new Date(Date.now() - KEEP_MS))
            .del();
          keepAnswer(res, Number(id));
          return next();
        } catch (err) {
          if (isDuplicate(err)) continue; // a repeat got there first: wait for its answer
          throw err;
        }
      }
      if (row.route !== route) {
        throw new AppError('This Idempotency-Key was used for another request', 422);
      }
      if (row.status !== null) {
        res.status(row.status).set('Idempotent-Replayed', 'true');
        res.json(row.body === null ? null : (JSON.parse(row.body) as unknown));
        return;
      }
      if (Date.now() > waitUntil) throw new ConflictError('The first try is still running');
      await pause(250);
    }
  } catch (err) {
    // Before migration 121 has run (the dev server runs migrations when it starts), writes
    // go through as before, without the check
    if ((err as { code?: string } | null)?.code === 'ER_NO_SUCH_TABLE') return next();
    next(err);
  }
};
