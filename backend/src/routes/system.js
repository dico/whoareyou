import { Router } from 'express';
import { getSetting } from '../utils/settings.js';
import { getClientIp } from '../utils/ip.js';
import { logAuditFromReq } from '../utils/audit.js';
import { registrationOpen } from '../domain/auth/registration.ts';
import {
  createHousehold,
  deleteHousehold,
  householdAccounts,
  resetHouseholdPassword,
} from '../domain/auth/system.ts';
import {
  accessSettings,
  mailSettings,
  pulseSettings,
  saveAccessSettings,
  saveMailSettings,
  savePulseSettings,
  saveSystemSettings,
  systemSettings,
  testGeo,
  testMail,
  testPulse,
} from '../domain/auth/system-settings.ts';
import { auditLog } from '../domain/auth/audit-log.ts';
import { endAllSessions } from '../domain/auth/sessions.ts';
import { parse } from '../http/parse.ts';
import { ctxFromRequest } from '../platform/ctx.ts';
import {
  AccessSettingsPatch,
  AuditQuery,
  GeoTestInput,
  MailSettingsInput,
  PulseSettingsInput,
  SystemHouseholdCreate,
  SystemHouseholdDelete,
  SystemPasswordReset,
  SystemSettingsPatch,
} from '../contracts.ts';

// System administration (system admins only): domain/auth/system.ts (households) and
// system-settings.ts (settings, e-mail, who may reach the app). v1 and v2 call the same
// services; the services check that the caller is a system admin. Changes are audited here,
// where the request is.
const router = Router();

// These routes run without tenantScope; the services take a Ctx like everywhere else.
function ctxOf(req) {
  req.tenantId ??= req.user.tenantId;
  return ctxFromRequest(req);
}

function audit(req, action, details) {
  logAuditFromReq(req, { action, userId: req.user.id, tenantId: req.user.tenantId, details });
}

// Public endpoint — before auth middleware
// enabled: whether the login page offers registration (the first user of a fresh
// install, or when a system admin has turned it on; domain/auth/registration.ts).
router.get('/registration-status', async (req, res) => {
  try {
    res.json({
      enabled: await registrationOpen(),
      password_reset: (await getSetting('password_reset_enabled', 'false')) === 'true',
    });
  } catch {
    res.json({ enabled: false, password_reset: false });
  }
});

// The rest is for system admins (the services check it again, from the database).
router.use((req, res, next) => {
  if (!req.user?.isSystemAdmin) {
    return res.status(403).json({ error: 'System admin access required', code: 'forbidden' });
  }
  next();
});

// ── E-mail ──

router.get('/smtp', async (req, res, next) => {
  try {
    res.json(await mailSettings(ctxOf(req)));
  } catch (err) { next(err); }
});

router.put('/smtp', async (req, res, next) => {
  try {
    const input = parse(MailSettingsInput, req.body);
    const result = await saveMailSettings(ctxOf(req), input);
    audit(req, 'system.smtp.update', { configured: result.configured, login_notify: input.login_notify });
    res.json(result);
  } catch (err) { next(err); }
});

router.post('/smtp/test', async (req, res, next) => {
  try {
    res.json(await testMail(ctxOf(req)));
  } catch (err) { next(err); }
});

// ── «Logg ut alle» in the installation, except this session (domain/auth/sessions.ts) ──

router.delete('/sessions', async (req, res, next) => {
  try {
    const ended = await endAllSessions(ctxOf(req), req.user.sessionId ?? null);
    audit(req, 'session.revoke_all', { scope: 'system', count: ended.sessions, guests: ended.guests });
    res.json(ended);
  } catch (err) { next(err); }
});

// ── Logg (who signed in, from where, what they did: domain/auth/audit-log.ts) ──

router.get('/audit', async (req, res, next) => {
  try {
    res.json(await auditLog(ctxOf(req), parse(AuditQuery, req.query)));
  } catch (err) { next(err); }
});

// ── Pulse (what the app reports about itself: platform/pulse.ts) ──

router.get('/pulse', async (req, res, next) => {
  try {
    res.json(await pulseSettings(ctxOf(req)));
  } catch (err) { next(err); }
});

router.put('/pulse', async (req, res, next) => {
  try {
    const input = parse(PulseSettingsInput, req.body);
    const result = await savePulseSettings(ctxOf(req), input);
    audit(req, 'system.pulse.update', { configured: result.configured });
    res.json(result);
  } catch (err) { next(err); }
});

router.post('/pulse/test', async (req, res, next) => {
  try {
    res.json(await testPulse(ctxOf(req)));
  } catch (err) { next(err); }
});

// ── System settings ──

router.get('/settings', async (req, res, next) => {
  try {
    res.json(await systemSettings(ctxOf(req)));
  } catch (err) { next(err); }
});

router.put('/settings', async (req, res, next) => {
  try {
    const patch = parse(SystemSettingsPatch, req.body);
    await saveSystemSettings(ctxOf(req), patch);
    audit(req, 'system.settings.update', patch);
    res.json({ message: 'Settings updated' });
  } catch (err) { next(err); }
});

// ── Households (the list is GET /api/auth/tenants) ──

router.post('/tenants', async (req, res, next) => {
  try {
    const created = await createHousehold(ctxOf(req), parse(SystemHouseholdCreate, req.body));
    audit(req, 'system.tenant.create', { tenant_uuid: created.tenant.uuid, name: created.tenant.name });
    res.status(201).json(created);
  } catch (err) { next(err); }
});

router.get('/tenants/:uuid/members', async (req, res, next) => {
  try {
    res.json(await householdAccounts(ctxOf(req), req.params.uuid));
  } catch (err) { next(err); }
});

router.post('/tenants/:uuid/reset-password', async (req, res, next) => {
  try {
    const input = parse(SystemPasswordReset, req.body);
    const result = await resetHouseholdPassword(ctxOf(req), req.params.uuid, input);
    audit(req, 'system.password.reset', { tenant_uuid: req.params.uuid, user_uuid: input.user_uuid ?? null });
    res.json(result);
  } catch (err) { next(err); }
});

router.post('/tenants/:uuid/delete', async (req, res, next) => {
  try {
    await deleteHousehold(ctxOf(req), req.params.uuid, parse(SystemHouseholdDelete, req.body));
    audit(req, 'system.tenant.delete', { tenant_uuid: req.params.uuid });
    res.json({ message: 'Tenant deleted' });
  } catch (err) { next(err); }
});

// ── Who may reach the app (IP and country whitelists) ──

router.get('/ip-security', async (req, res, next) => {
  try {
    res.json(await accessSettings(ctxOf(req), getClientIp(req)));
  } catch (err) { next(err); }
});

router.put('/ip-security', async (req, res, next) => {
  try {
    const patch = parse(AccessSettingsPatch, req.body);
    await saveAccessSettings(ctxOf(req), patch, getClientIp(req));
    audit(req, 'system.access.update', {
      login_ip_whitelist: patch.login_ip_whitelist,
      login_country_whitelist: patch.login_country_whitelist,
      api_key_changed: patch.ipgeo_api_key !== undefined,
    });
    res.json({ message: 'IP security settings updated' });
  } catch (err) { next(err); }
});

router.post('/ip-security/test', async (req, res, next) => {
  try {
    res.json(await testGeo(ctxOf(req), parse(GeoTestInput, req.body), getClientIp(req)));
  } catch (err) { next(err); }
});

export default router;
