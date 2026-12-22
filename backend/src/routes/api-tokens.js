import { Router } from 'express';
import { ApiTokenInput } from '../contracts.ts';
import { apiTokenActivity, createApiToken, listApiTokens, revokeApiToken } from '../domain/auth/api-tokens.ts';
import { parse } from '../http/parse.ts';
import { ctxFromRequest } from '../platform/ctx.ts';
import { AppError } from '../utils/errors.js';
import { logAuditFromReq } from '../utils/audit.js';
import { getClientIp } from '../utils/ip.js';

/**
 * Manage API tokens for AI agents / scripts. Admin only, and only from a
 * normal login session — an API token can never reach these routes (the
 * policy in utils/api-token-policy.js doesn't list them).
 */
const router = Router();

router.use((req, res, next) => {
  if (req.apiToken) return next(new AppError('Not available to API tokens', 403));
  if (req.user.role !== 'admin') {
    return next(new AppError('Admin access required', 403));
  }
  next();
});

// GET /api/api-tokens — the user's tokens in this tenant (newest first)
router.get('/', async (req, res, next) => {
  try {
    res.json(await listApiTokens(ctxFromRequest(req), getClientIp(req)));
  } catch (err) { next(err); }
});

// POST /api/api-tokens { name, scope, hours } → { token (shown once), ...meta }
router.post('/', async (req, res, next) => {
  try {
    const input = parse(ApiTokenInput, req.body ?? {});
    const { id, created } = await createApiToken(ctxFromRequest(req), input);
    logAuditFromReq(req, {
      tenantId: req.tenantId, userId: req.user.id,
      action: 'api_token.create', entityType: 'api_token', entityId: id,
      details: { name: input.name, scope: input.scope, hours: input.hours, allowed_ips: created.allowed_ips },
    });
    res.status(201).json(created);
  } catch (err) { next(err); }
});

// POST /api/api-tokens/:uuid/revoke
router.post('/:uuid/revoke', async (req, res, next) => {
  try {
    const revoked = await revokeApiToken(ctxFromRequest(req), req.params.uuid);
    if (revoked) {
      logAuditFromReq(req, {
        tenantId: req.tenantId, userId: req.user.id,
        action: 'api_token.revoke', entityType: 'api_token', entityId: revoked.id,
        details: { name: revoked.name },
      });
    }
    res.json({ success: true });
  } catch (err) { next(err); }
});

// GET /api/api-tokens/:uuid/activity — what the token did (from audit_log)
router.get('/:uuid/activity', async (req, res, next) => {
  try {
    res.json(await apiTokenActivity(ctxFromRequest(req), req.params.uuid));
  } catch (err) { next(err); }
});

export default router;
