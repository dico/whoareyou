import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { db } from '../db.js';
import { AppError } from '../utils/errors.js';
import { isApiToken, hashApiToken, checkApiTokenAccess } from '../utils/api-token-policy.js';
import { logAuditFromReq } from '../utils/audit.js';
import { getClientIp, ipInRanges, networkIp } from '../utils/ip.js';
import { readMediaCookie } from '../http/refresh-cookie.ts';
import { householdOf } from '../domain/auth/sessions.ts';

/**
 * API tokens (way_…) for AI agents and scripts. Acts as the creating user,
 * limited by utils/api-token-policy.js. Sensitive content is always hidden.
 * Every request is written to audit_log as api_token.read / api_token.write.
 */
async function authenticateApiToken(req, res, next, raw) {
  try {
    const row = await db('api_tokens')
      .where({ token_hash: hashApiToken(raw) })
      .first();
    if (!row || row.revoked_at || new Date(row.expires_at) <= new Date()) {
      return next(new AppError('Invalid or expired API token', 401));
    }

    const user = await db('users').where({ id: row.user_id, is_active: true }).first();
    if (!user) return next(new AppError('User not found or inactive', 401));

    // Token is bound to the tenant it was created in. The role is the one there: each
    // household has its own (domain/auth/household.ts, roleIn).
    let role = user.role;
    if (row.tenant_id !== user.tenant_id) {
      const membership = await db('tenant_members')
        .where({ user_id: user.id, tenant_id: row.tenant_id }).first();
      if (!membership) return next(new AppError('Tenant membership revoked', 403));
      role = membership.role || 'member';
    }

    // A key locked to addresses works only from them (same matching as trusted networks).
    const denied = row.allowed_ips && !ipInRanges(networkIp(req), row.allowed_ips)
      ? 'Address not allowed for this API token'
      : checkApiTokenAccess(req.method, req.originalUrl, row.scope);
    if (denied) {
      logAuditFromReq(req, {
        tenantId: row.tenant_id, userId: user.id,
        action: 'api_token.denied', entityType: 'api_token', entityId: row.id,
        details: { token: row.name, method: req.method, path: req.originalUrl.split('?')[0], reason: denied },
      });
      return next(new AppError(denied, 403));
    }

    req.user = {
      id: user.id,
      uuid: user.uuid,
      homeTenantId: user.tenant_id,
      tenantId: row.tenant_id,
      email: user.email,
      role,
      isSystemAdmin: false,
      sessionId: null,
    };
    req.showSensitive = false;
    req.apiToken = { id: row.id, name: row.name, scope: row.scope };

    db('api_tokens').where({ id: row.id })
      .update({ last_used_at: db.fn.now(), last_used_ip: getClientIp(req), request_count: db.raw('request_count + 1') })
      .catch(err => console.error('[api-token] usage update failed:', err.message));

    res.on('finish', () => {
      const isRead = req.method === 'GET' || req.method === 'HEAD';
      logAuditFromReq(req, {
        tenantId: row.tenant_id, userId: user.id,
        action: isRead ? 'api_token.read' : 'api_token.write',
        entityType: 'api_token', entityId: row.id,
        details: { token: row.name, method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode },
      });
    });

    next();
  } catch (err) {
    next(err);
  }
}

export async function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError('Authentication required', 401));
  }

  if (isApiToken(header.slice(7))) {
    return authenticateApiToken(req, res, next, header.slice(7));
  }

  try {
    const token = header.slice(7);
    const payload = jwt.verify(token, config.jwt.secret);

    // Only a session's access token gets in. The same secret also signs the login
    // challenges (`purpose`: '2fa', '2fa_setup_required', the e-mail code) and portal
    // tokens (`type`), which have no `sid`: without this check, the challenge you get
    // after the password alone worked as a full login and skipped 2FA.
    if (payload.purpose || payload.type || !payload.sid) {
      return next(new AppError('Authentication required', 401));
    }
    next(await signInSession(req, payload));
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError('Token expired', 401));
    }
    next(new AppError('Invalid token', 401));
  }
}

/**
 * /uploads with the media cookie (http/refresh-cookie.ts): a token with `purpose: 'media'`,
 * which authenticate refuses, so it opens files and nothing else. Its session must be live,
 * as for an access token, and the household is the one the session is in now.
 */
export async function authenticateMedia(req, res, next) {
  const raw = readMediaCookie(req);
  if (!raw) return next(new AppError('Authentication required', 401));
  let payload;
  try {
    payload = jwt.verify(raw, config.jwt.secret);
  } catch {
    return next(new AppError('Invalid token', 401));
  }
  if (payload.purpose !== 'media' || payload.type || !payload.sid) {
    return next(new AppError('Authentication required', 401));
  }
  try {
    next(await signInSession(req, { userId: payload.userId, sid: payload.sid, tenantId: 'session' }));
  } catch (err) {
    next(err);
  }
}

/**
 * Sets req.user and req.showSensitive for a live session of an active user, in `tenantId`
 * (null: their own household; 'session': the one the session is in). Returns the error to
 * pass on, or undefined.
 */
async function signInSession(req, { userId, sid, tenantId }) {
  // A revoked or expired session stops at once, not when the access token runs out.
  const session = await db('sessions')
    .where({ uuid: sid, user_id: userId, is_active: true })
    .where('expires_at', '>', new Date())
    .select('show_sensitive_until', 'active_tenant_id', 'user_id')
    .first();
  if (!session) {
    return new AppError('Session expired', 401);
  }

  const user = await db('users')
    .where({ id: userId, is_active: true })
    .first();

  if (!user) {
    return new AppError('User not found or inactive', 401);
  }

  const activeTenantId = tenantId === 'session'
    ? await householdOf(session, user.tenant_id)
    : tenantId || user.tenant_id;

  // Verify user is a member of the active tenant. The role is the one there: each
  // household has its own, users.role at home and the membership's elsewhere
  // (domain/auth/household.ts, roleIn).
  let role = user.role;
  if (activeTenantId !== user.tenant_id) {
    const membership = await db('tenant_members')
      .where({ user_id: user.id, tenant_id: activeTenantId })
      .first();
    if (!membership) {
      return new AppError('Tenant membership revoked', 403);
    }
    role = membership.role || 'member';
  }

  // Read sensitive-mode state from the session row. The toggle lives on
  // the session, not the user, so each device has its own state. A NULL
  // or past timestamp means sensitive content is hidden (the default).
  let showSensitive = false;
  if (session.show_sensitive_until) {
    showSensitive = new Date(session.show_sensitive_until) > new Date();
  }

  req.user = {
    id: user.id,
    uuid: user.uuid,
    homeTenantId: user.tenant_id,
    tenantId: activeTenantId,
    email: user.email,
    role,
    isSystemAdmin: !!user.is_system_admin,
    sessionId: sid,
  };
  req.showSensitive = showSensitive;
  return undefined;
}

// Middleware: require system admin
export function requireSystemAdmin(req, res, next) {
  if (!req.user.isSystemAdmin) {
    return next(new AppError('System admin access required', 403));
  }
  next();
}
