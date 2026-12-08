// A signed-in browser's session, as the refresh cookie sees it (http/refresh-cookie.ts,
// docs/security.md «Session cookie»). The routes in routes/auth.js call these for
// POST /refresh, /logout and /switch-tenant; signing in makes the row (utils/session.js).
//
// Every refresh swaps the refresh token. Two refreshes at the same moment (two tabs) sign
// nobody out: within a minute of a swap the token before it gets an access token and no new
// cookie, since the first answer carries it. An answer lost on the way (a phone going under a
// bridge) does not either: for ten minutes after the swap, while the new token has never been
// used, the token before gets a new one again.
//
// Any other token that was swapped out and comes back is a copy (someone took the cookie, or
// the browser lost track): the whole session is ended (reuse detection), for the thief and the
// owner alike, and the route writes `session.refresh_reuse` to the audit log. Every token a
// session swaps out for good is kept (as a hash) so that it is recognised.
import crypto from 'node:crypto';
import type { Knex } from 'knex';
import { db } from '../../db.js';
import { hashToken, parseDevice } from '../../utils/session.js';

/** After a swap, the token before it is answered without a new cookie for this long. */
export const ROTATION_GRACE_MS = 60_000;
/** After a swap, the token before it may get a new cookie for this long (the answer was lost). */
export const LOST_ANSWER_MS = 10 * 60_000;

export type SessionRow = {
  id: number;
  uuid: string;
  user_id: number;
  refresh_token_hash: string;
  previous_refresh_token_hash: string | null;
  /** When the current token was given out. */
  refresh_rotated_at: Date | string | null;
  /** When the token before the current one was swapped out (its ten minutes start). */
  refresh_previous_at: Date | string | null;
  is_trusted_ip: number | boolean;
  expires_at: Date | string;
  active_tenant_id: number | null;
};

export type Found = { session: SessionRow; matched: 'current' | 'previous' };
/** A token that was swapped out and should not have come back: end the session. */
export type Reused = { reused: true; session: SessionRow; token: 'previous' | 'retired' };

const ms = (value: Date | string | null | undefined) => (value ? new Date(value).getTime() : 0);

/**
 * The live session the refresh token belongs to (its current token, or the one before while
 * that may still be used), a session whose old token came back (Reused), or null.
 */
export async function sessionOfRefreshToken(token: string, now = new Date()): Promise<Found | Reused | null> {
  const hash = hashToken(token);
  const session = (await db('sessions')
    .where({ is_active: true })
    .where('expires_at', '>', db.fn.now())
    .where((q) => q.where('refresh_token_hash', hash).orWhere('previous_refresh_token_hash', hash))
    .first()) as SessionRow | undefined;
  if (session) {
    if (session.refresh_token_hash === hash) return { session, matched: 'current' };
    // The token before the current one. Using the current one swaps this one out for good,
    // so the current one has never been used: this is another tab, or the browser whose
    // answer was lost, if it comes soon enough.
    const sinceSwap = now.getTime() - ms(session.refresh_rotated_at);
    const sinceSwappedOut = now.getTime() - ms(session.refresh_previous_at ?? session.refresh_rotated_at);
    if (sinceSwap < ROTATION_GRACE_MS || sinceSwappedOut < LOST_ANSWER_MS) return { session, matched: 'previous' };
    return { reused: true, session, token: 'previous' };
  }
  const retired = (await db('retired_refresh_tokens')
    .join('sessions', 'sessions.id', 'retired_refresh_tokens.session_id')
    .where('retired_refresh_tokens.token_hash', hash)
    .where('sessions.is_active', true)
    .first('sessions.*')) as SessionRow | undefined;
  return retired ? { reused: true, session: retired, token: 'retired' } : null;
}

async function retire(sessionId: number, hash: string): Promise<void> {
  await db('retired_refresh_tokens').insert({ token_hash: hash, session_id: sessionId }).onConflict('token_hash').ignore();
}

/**
 * Swaps the refresh token. Returns the new token for the cookie, or null when this answer
 * should not set one (another refresh just did).
 */
export async function rotateRefreshToken({ session, matched }: Found, now = new Date()): Promise<string | null> {
  if (matched === 'previous' && now.getTime() - ms(session.refresh_rotated_at) < ROTATION_GRACE_MS) return null;
  const token = crypto.randomBytes(48).toString('base64url');
  if (matched === 'current') {
    // The current hash in the WHERE: of two refreshes at once, only one swaps.
    const changed = await db('sessions')
      .where({ id: session.id, refresh_token_hash: session.refresh_token_hash })
      .update({
        refresh_token_hash: hashToken(token),
        previous_refresh_token_hash: session.refresh_token_hash,
        refresh_rotated_at: now,
        refresh_previous_at: now,
      });
    if (!changed) return null;
    // The client proved it holds the current token, so the one before it is done with.
    if (session.previous_refresh_token_hash) await retire(session.id, session.previous_refresh_token_hash);
    return token;
  }
  // The token before, after its minute: the answer with the current one was lost. A new
  // current one; the one that never arrived is retired. The token before keeps its ten
  // minutes from when it was swapped out, not from now.
  const changed = await db('sessions')
    .where({
      id: session.id,
      refresh_token_hash: session.refresh_token_hash,
      previous_refresh_token_hash: session.previous_refresh_token_hash,
    })
    .update({
      refresh_token_hash: hashToken(token),
      refresh_rotated_at: now,
      refresh_previous_at: session.refresh_previous_at ?? session.refresh_rotated_at ?? now,
    });
  if (!changed) return null;
  await retire(session.id, session.refresh_token_hash);
  return token;
}

/**
 * A refresh: when, from where and with what. The sessions list shows where the session is
 * used now, not only where it signed in.
 */
export async function noteActivity(sessionId: number, { ip, userAgent }: { ip: string; userAgent: string }): Promise<void> {
  await db('sessions').where({ id: sessionId }).update({
    last_activity_at: db.fn.now(),
    ip_address: ip.slice(0, 45),
    user_agent: userAgent.slice(0, 500),
    device_label: parseDevice(userAgent),
  });
}

/**
 * A session made on the trusted network leaves it: no longer trusted, and at most the
 * ordinary lifetime left (docs/security.md, Session Management).
 */
export async function leaveTrustedNetwork(sessionId: number, expiresAt: Date): Promise<void> {
  await db('sessions').where({ id: sessionId }).update({ is_trusted_ip: false, expires_at: expiresAt });
}

/**
 * The household a refresh gives a token for: the one the session switched to, while the
 * user is still a member there; otherwise their own.
 */
export async function householdOf(session: SessionRow, homeTenantId: number): Promise<number> {
  const active = session.active_tenant_id;
  if (!active || active === homeTenantId) return homeTenantId;
  const member = await db('tenant_members').where({ user_id: session.user_id, tenant_id: active }).first('user_id');
  return member ? active : homeTenantId;
}

/** POST /switch-tenant: the session is in this household now (null for one's own). */
export async function setSessionHousehold(sessionUuid: string, userId: number, tenantId: number | null): Promise<void> {
  await db('sessions').where({ uuid: sessionUuid, user_id: userId }).update({ active_tenant_id: tenantId });
}

export type Ended = { uuid: string; userId: number; tenantId: number };

async function end(match: (q: Knex.QueryBuilder) => void): Promise<Ended | null> {
  const row = (await db('sessions')
    .join('users', 'users.id', 'sessions.user_id')
    .where('sessions.is_active', true)
    .where(match)
    .first('sessions.id', 'sessions.uuid', 'sessions.user_id', 'users.tenant_id')) as
    | { id: number; uuid: string; user_id: number; tenant_id: number }
    | undefined;
  if (!row) return null;
  await db('sessions').where({ id: row.id }).update({ is_active: false });
  return { uuid: row.uuid, userId: row.user_id, tenantId: row.tenant_id };
}

/** POST /logout with the cookie: ends the session it belongs to, if it is still live. */
export function endSessionOfRefreshToken(token: string): Promise<Ended | null> {
  const hash = hashToken(token);
  return end((q) => {
    void q.where('sessions.refresh_token_hash', hash).orWhere('sessions.previous_refresh_token_hash', hash);
  });
}

/** A token of this session that was swapped out came back (Reused): the session ends. */
export function endReusedSession(session: SessionRow): Promise<Ended | null> {
  return end((q) => {
    void q.where('sessions.id', session.id);
  });
}

/** POST /logout without the cookie, with the access token: ends that session. */
export function endSessionById(sessionUuid: string, userId: number): Promise<Ended | null> {
  return end((q) => {
    void q.where({ 'sessions.uuid': sessionUuid, 'sessions.user_id': userId });
  });
}
