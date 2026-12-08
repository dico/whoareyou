// A signed-in browser's session, as the refresh cookie sees it (http/refresh-cookie.ts,
// docs/security.md «Session cookie»). The routes in routes/auth.js call these for
// POST /refresh, /logout and /switch-tenant; signing in makes the row (utils/session.js).
//
// Every refresh swaps the refresh token. The one before stays good until the new one has been
// used once, so an answer lost on the way (a phone going under a bridge) does not sign anybody
// out: the old token gets a new one again. Two refreshes at the same moment (two tabs) do not
// either: the second gets an access token and no new cookie, since the first one's answer
// carries it.
import crypto from 'node:crypto';
import type { Knex } from 'knex';
import { db } from '../../db.js';
import { hashToken } from '../../utils/session.js';

/** After a swap, the token before it is answered without a new cookie for this long. */
export const ROTATION_GRACE_MS = 60_000;

export type SessionRow = {
  id: number;
  uuid: string;
  user_id: number;
  refresh_token_hash: string;
  previous_refresh_token_hash: string | null;
  refresh_rotated_at: Date | string | null;
  is_trusted_ip: number | boolean;
  expires_at: Date | string;
  active_tenant_id: number | null;
};

export type Found = { session: SessionRow; matched: 'current' | 'previous' };

/** The live session the refresh token belongs to: its current token or the one before. */
export async function sessionOfRefreshToken(token: string): Promise<Found | null> {
  const hash = hashToken(token);
  const session = (await db('sessions')
    .where({ is_active: true })
    .where('expires_at', '>', db.fn.now())
    .where((q) => q.where('refresh_token_hash', hash).orWhere('previous_refresh_token_hash', hash))
    .first()) as SessionRow | undefined;
  if (!session) return null;
  return { session, matched: session.refresh_token_hash === hash ? 'current' : 'previous' };
}

/**
 * Swaps the refresh token and notes the activity. Returns the new token for the cookie, or
 * null when this answer should not set one (another refresh just did).
 */
export async function rotateRefreshToken({ session, matched }: Found, now = new Date()): Promise<string | null> {
  const rotatedAt = session.refresh_rotated_at ? new Date(session.refresh_rotated_at).getTime() : 0;
  const justRotated = now.getTime() - rotatedAt < ROTATION_GRACE_MS;
  if (matched === 'previous' && justRotated) {
    await db('sessions').where({ id: session.id }).update({ last_activity_at: db.fn.now() });
    return null;
  }
  const token = crypto.randomBytes(48).toString('base64url');
  // The current hash in the WHERE: of two refreshes at once, only one swaps.
  const changed = await db('sessions')
    .where({ id: session.id, refresh_token_hash: session.refresh_token_hash })
    .update({
      refresh_token_hash: hashToken(token),
      // The client proved it holds the current token, so the one before it is done with.
      // Presented the one before (the last answer never arrived): it stays good until the
      // new token is used.
      ...(matched === 'current' ? { previous_refresh_token_hash: session.refresh_token_hash } : {}),
      refresh_rotated_at: now,
      last_activity_at: db.fn.now(),
    });
  return changed ? token : null;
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

/** POST /logout without the cookie, with the access token: ends that session. */
export function endSessionById(sessionUuid: string, userId: number): Promise<Ended | null> {
  return end((q) => {
    void q.where({ 'sessions.uuid': sessionUuid, 'sessions.user_id': userId });
  });
}
