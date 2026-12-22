// API tokens for AI agents and scripts: the only code that writes api_tokens
// (domain/ownership.ts). A token acts as the user who made it, limited by
// utils/api-token-policy.js; the token itself is shown once and only its hash
// is kept. Only admins with a normal session manage them (routes/api-tokens.js
// checks that before calling here). Changes reach the user's other screens
// through 'account.changed'.
import { v4 as uuidv4 } from 'uuid';
import { db } from '../../db.js';
import type { ApiToken, ApiTokenInput } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import {
  API_TOKEN_LIFETIMES,
  API_TOKEN_PREFIX,
  API_TOKEN_SCOPES,
  generateApiToken,
  hashApiToken
} from '../../utils/api-token-policy.js';
import { requireUser } from './account.ts';
import { checkTrustedRanges } from './household.ts';

type Row = {
  id: number;
  uuid: string;
  name: string;
  scope: ApiToken['scope'];
  token_prefix: string;
  expires_at: Date | string;
  revoked_at: Date | string | null;
  last_used_at: Date | string | null;
  last_used_ip: string | null;
  request_count: number;
  allowed_ips: string | null;
  created_at: Date | string;
};

const iso = (d: Date | string) => new Date(d).toISOString();
const isoOrNull = (d: Date | string | null) => (d === null ? null : iso(d));

/** What the app sees of a token: never the hash. */
function serialize(row: Row, now = new Date()): ApiToken {
  const status = row.revoked_at ? 'revoked' : new Date(row.expires_at) <= now ? 'expired' : 'active';
  return {
    uuid: row.uuid,
    name: row.name,
    scope: row.scope,
    token_prefix: row.token_prefix,
    status,
    expires_at: iso(row.expires_at),
    revoked_at: isoOrNull(row.revoked_at),
    last_used_at: isoOrNull(row.last_used_at),
    last_used_ip: row.last_used_ip,
    request_count: row.request_count,
    allowed_ips: row.allowed_ips || null,
    created_at: iso(row.created_at)
  };
}

function mine(ctx: { tenantId: number; userId: number }) {
  return db('api_tokens').where({ tenant_id: ctx.tenantId, user_id: ctx.userId });
}

/**
 * GET /api/api-tokens: the user's 50 newest in this tenant, what a new one may be, and the
 * request's own address (`clientIp`), as a hint for locking a key to addresses.
 */
export async function listApiTokens(anyCtx: Ctx, clientIp: string) {
  const ctx = requireUser(anyCtx);
  const rows: Row[] = await mine(ctx).orderBy('created_at', 'desc').limit(50);
  return {
    tokens: rows.map((r) => serialize(r)),
    lifetimes: API_TOKEN_LIFETIMES,
    scopes: API_TOKEN_SCOPES,
    client_ip: clientIp
  };
}

/** POST /api/api-tokens: a new token, returned with its id (for the audit log) and the token once. */
export async function createApiToken(anyCtx: Ctx, input: ApiTokenInput) {
  const ctx = requireUser(anyCtx);
  if (!API_TOKEN_SCOPES.includes(input.scope)) throw new AppError('Invalid scope', 400);
  if (!API_TOKEN_LIFETIMES.includes(input.hours)) throw new AppError('Invalid lifetime', 400);
  // The same addresses and ranges trusted networks take, matched by the same code
  // (utils/ip.js, in middleware/auth.js). Empty: the key works from anywhere.
  const allowedIps = input.allowed_ips ? checkTrustedRanges(input.allowed_ips, 'allowed_ips') || null : null;

  const token = generateApiToken();
  const row = await withTx(ctx, async (tx, emit) => {
    const [id] = await tx('api_tokens').insert({
      uuid: uuidv4(),
      tenant_id: ctx.tenantId,
      user_id: ctx.userId,
      name: input.name,
      token_hash: hashApiToken(token),
      token_prefix: token.slice(0, API_TOKEN_PREFIX.length + 6),
      scope: input.scope,
      allowed_ips: allowedIps,
      expires_at: new Date(Date.now() + input.hours * 3600 * 1000)
    });
    emit('account.changed', { userId: ctx.userId });
    return (await tx('api_tokens').where({ id }).first()) as Row;
  });
  return { id: row.id, created: { ...serialize(row), token } };
}

/**
 * POST /api/api-tokens/:uuid/revoke: the token stops working at once. Returns
 * the row when this call revoked it (for the audit log), null if it already was.
 */
export async function revokeApiToken(anyCtx: Ctx, uuid: string) {
  const ctx = requireUser(anyCtx);
  const row: Row | undefined = await mine(ctx).where({ uuid }).first();
  if (!row) throw new NotFoundError('Token not found');
  if (row.revoked_at) return null;
  await withTx(ctx, async (tx, emit) => {
    await tx('api_tokens').where({ id: row.id }).update({ revoked_at: tx.fn.now() });
    emit('account.changed', { userId: ctx.userId });
  });
  return { id: row.id, name: row.name };
}

/** GET /api/api-tokens/:uuid/activity: what the token did, from the audit log (500 newest). */
export async function apiTokenActivity(anyCtx: Ctx, uuid: string) {
  const ctx = requireUser(anyCtx);
  const row: Row | undefined = await mine(ctx).where({ uuid }).first();
  if (!row) throw new NotFoundError('Token not found');
  const entries: { action: string; details: unknown; ip_address: string | null; created_at: Date }[] = await db(
    'audit_log'
  )
    .where({ tenant_id: ctx.tenantId, entity_type: 'api_token', entity_id: row.id })
    .orderBy('created_at', 'desc')
    .limit(500)
    .select('action', 'details', 'ip_address', 'created_at');
  return {
    activity: entries.map((e) => ({
      ...e,
      details: typeof e.details === 'string' ? (JSON.parse(e.details) as unknown) : e.details
    }))
  };
}
