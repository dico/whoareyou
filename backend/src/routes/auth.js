import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import { db } from '../db.js';
import { config } from '../config/index.js';
import { AppError } from '../utils/errors.js';
import { validateEmail, validateRequired, validatePassword } from '../utils/validation.js';
import { authenticate } from '../middleware/auth.js';
import { createSession, generateAccessToken, revokeSession } from '../utils/session.js';
import { sendEmail } from '../services/email.js';
import { isTrustedIp, hasTrustedIpConfig, getClientIp } from '../utils/ip.js';
import { logAuditFromReq } from '../utils/audit.js';
import { canUseEmailCode, startEmailCodeLogin, resendEmailCode, verifyEmailCode } from '../utils/email-login-code.js';
import { totpAccepted, totpBackupUsed, totpLocked, totpWrong } from '../utils/totp-guard.js';
import { loginAccepted, loginKey, loginTry } from '../utils/login-guard.js';
import { countryCodeOf } from '../platform/geoip.ts';
import {
  HouseholdInvite, HouseholdMemberPatch, HouseholdRename, HouseholdSecurityPatch, InvitationAccept, InvitationLookup,
  InvitationResend, LanguageInput, PasswordResetInput, PasswordResetRequest, PermissionChange, ProfilePatch,
  SensitiveModeInput,
} from '../contracts.ts';
import { setLanguage, setSensitiveMode, updateProfile } from '../domain/auth/account.ts';
import { isFreshInstall, registrationOpen } from '../domain/auth/registration.ts';
import {
  endHouseholdSession, householdSecurity, householdSessions, renameHousehold, requireAdmin, saveHouseholdSecurity,
} from '../domain/auth/household.ts';
import { inviteMember, listMembers, updateMember } from '../domain/auth/members.ts';
import { listHouseholds } from '../domain/auth/system.ts';
import { requestPasswordReset, resetPassword } from '../domain/auth/password-reset.ts';
import {
  householdPermissions, permissionsOf, resetPermissions, setPermission,
} from '../domain/auth/permissions.ts';
import {
  acceptInvitation, lookupInvitation, resendInvitation, revokeInvitation,
} from '../domain/auth/invitations.ts';
import { parse } from '../http/parse.ts';
import {
  clearRefreshCookie, cookieRequest, readRefreshCookie, sameSite, setMediaCookie, setRefreshCookie,
} from '../http/refresh-cookie.ts';
import {
  endHouseholdSessions, endReusedSession, endSessionById, endSessionOfRefreshToken, householdOf, leaveTrustedNetwork,
  noteActivity, rotateRefreshToken, sessionOfRefreshToken, setSessionHousehold,
} from '../domain/auth/sessions.ts';
import { loginHistory } from '../domain/auth/audit-log.ts';
import { ctxFromRequest } from '../platform/ctx.ts';
import { ChallengeStore } from '../http/challenge-store.ts';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';

const router = Router();
const SALT_ROUNDS = 12;
// A hash of nothing anyone knows, with the same cost as real ones: /login compares against
// it when there is no such account, so the time taken does not tell who has one.
const DUMMY_HASH = bcrypt.hash(crypto.randomBytes(16).toString('hex'), SALT_ROUNDS);

// These routes run without tenantScope; the services take a Ctx like everywhere else.
function ctxOf(req) {
  req.tenantId ??= req.user.tenantId;
  return ctxFromRequest(req);
}

/**
 * Signed in: the refresh token in the httpOnly cookie, the access token and who it is in the
 * body (the contract SignedIn), and the media cookie for /uploads. The refresh token is never
 * in a body.
 */
function signedIn(req, res, user, { sessionUuid, accessToken, refreshToken, expiresAt }, status = 200) {
  setRefreshCookie(req, res, refreshToken, expiresAt);
  setMediaCookie(req, res, { userId: user.id, sid: sessionUuid });
  res.status(status).json({
    token: accessToken,
    must_change_password: !!user.must_change_password,
    user: {
      uuid: user.uuid,
      email: user.email,
      first_name: user.first_name,
      last_name: user.last_name,
      role: user.role,
      is_system_admin: !!user.is_system_admin,
    },
  });
}

// POST /api/auth/register
// Creates a new tenant + admin user (first user in a household)
router.post('/register', sameSite, async (req, res, next) => {
  try {
    // Only the first user of a fresh install, or anyone when a system admin has
    // turned registration on (off by default: the way in is an invitation).
    const isFirstUser = await isFreshInstall();
    if (!(await registrationOpen())) {
      throw new AppError('Registration is disabled. Contact your administrator.', 403);
    }

    validateRequired(['email', 'password', 'first_name', 'last_name'], req.body);
    const email = validateEmail(req.body.email);
    validatePassword(req.body.password);

    const { password, first_name, last_name, tenant_name } = req.body;

    // Check if email already exists
    const existing = await db('users').where({ email }).first();
    if (existing) {
      throw new AppError('Email already registered', 409);
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const tenantUuid = uuidv4();
    const userUuid = uuidv4();

    // Create tenant + user in a transaction
    const user = await db.transaction(async (trx) => {
      const [tenantId] = await trx('tenants').insert({
        uuid: tenantUuid,
        name: tenant_name || `${first_name}'s Family`,
      });

      const [userId] = await trx('users').insert({
        uuid: userUuid,
        tenant_id: tenantId,
        email,
        password_hash: passwordHash,
        first_name: first_name.trim(),
        last_name: last_name.trim(),
        role: 'admin',
        language: req.body.language || 'en',
        is_system_admin: isFirstUser,
      });

      // Auto-create contact for the user
      const contactUuid = uuidv4();
      const [contactId] = await trx('contacts').insert({
        uuid: contactUuid, tenant_id: tenantId, created_by: userId,
        first_name: first_name.trim(), last_name: last_name.trim(),
      });

      // Add to tenant_members with linked contact
      await trx('tenant_members').insert({ user_id: userId, tenant_id: tenantId, role: 'admin', linked_contact_id: contactId });

      return {
        id: userId, tenant_id: tenantId, uuid: userUuid, email, first_name, last_name,
        role: 'admin', is_system_admin: isFirstUser,
      };
    });

    signedIn(req, res, user, await createSession(user, req), 201);
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/forgot-password — request password reset email (domain/auth/password-reset.ts)
router.post('/forgot-password', async (req, res, next) => {
  try {
    // Unknown addresses get the same answer (prevent user enumeration)
    const { email } = parse(PasswordResetRequest, req.body);
    const account = await requestPasswordReset(email);
    logAuditFromReq(req, {
      action: 'password.reset.request',
      userId: account?.userId ?? null,
      tenantId: account?.tenantId ?? null,
      details: { email: email.trim().toLowerCase(), known: Boolean(account) },
    });
    res.json({ message: 'If an account with that email exists, a reset link has been sent.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/reset-password — set new password with the token from the link
router.post('/reset-password', async (req, res, next) => {
  try {
    const account = await resetPassword(parse(PasswordResetInput, req.body));
    logAuditFromReq(req, { action: 'password.reset.apply', userId: account.userId, tenantId: account.tenantId });
    res.json({ message: 'Password has been reset. You can now log in.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
router.post('/login', sameSite, async (req, res, next) => {
  try {
    validateRequired(['email', 'password'], req.body);
    const email = validateEmail(req.body.email);
    const account = await db('users').where({ email }).first();
    const user = account?.is_active ? account : null;
    const guardKey = loginKey('user', email, account?.id);

    // Counted before the password is checked, so tries at the same time all count.
    if (!loginTry(guardKey)) {
      // With the account's id when there is one, so its owner sees the attempts (login history).
      logAuditFromReq(req, {
        action: 'login.fail',
        userId: account?.id ?? null,
        tenantId: account?.tenant_id ?? null,
        details: { email, reason: 'locked' },
      });
      throw new AppError('Too many attempts, try again later', 429);
    }

    if (!user) {
      // Compare all the same, so an unknown address takes as long as a wrong password.
      await bcrypt.compare(String(req.body.password), await DUMMY_HASH);
      logAuditFromReq(req, { action: 'login.fail', details: { email, reason: 'no_user' } });
      throw new AppError('Invalid email or password', 401);
    }

    const valid = await bcrypt.compare(String(req.body.password), user.password_hash);
    if (!valid) {
      logAuditFromReq(req, {
        action: 'login.fail',
        userId: user.id,
        tenantId: user.tenant_id,
        details: { email, reason: 'bad_password' },
      });
      throw new AppError('Invalid email or password', 401);
    }
    loginAccepted(guardKey);

    // Check if 2FA is required
    const clientIp = getClientIp(req);
    const trusted = await isTrustedIp(clientIp, user.id);
    const hasIpConfig = await hasTrustedIpConfig(user.id);

    if (user.totp_enabled && !trusted) {
      // 2FA required — return a short-lived challenge token instead of full session
      const challengeToken = jwt.sign(
        { userId: user.id, purpose: '2fa' },
        config.jwt.secret,
        { expiresIn: '5m' }
      );
      return res.json({ requires_2fa: true, challengeToken });
    }

    if (!user.totp_enabled && !trusted && hasIpConfig) {
      // External login without an authenticator app: send a one-time code by
      // email (utils/email-login-code.js). Only if that's impossible (no
      // email address or no SMTP) do we fall back to "set up 2FA first".
      if (await canUseEmailCode(user)) {
        const { challengeToken, emailHint } = await startEmailCodeLogin(user);
        return res.json({ requires_email_code: true, challengeToken, email_hint: emailHint });
      }
      const challengeToken = jwt.sign(
        { userId: user.id, purpose: '2fa_setup_required' },
        config.jwt.secret,
        { expiresIn: '10m' }
      );
      return res.json({ requires_2fa_setup: true, challengeToken });
    }

    // Update last login
    await db('users').where({ id: user.id }).update({ last_login_at: db.fn.now() });

    const session = await createSession(user, req, null, { isTrustedIp: trusted });

    logAuditFromReq(req, {
      action: 'login.success',
      userId: user.id,
      tenantId: user.tenant_id,
      details: { method: 'password', trusted },
    });

    signedIn(req, res, user, session);
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/refresh — the cookie's refresh token for a new access token. The refresh
// token is swapped each time (domain/auth/sessions.ts) and the new one set in the cookie.
// v2 calls it on every page load, since it keeps the access token only in memory.
router.post('/refresh', cookieRequest, async (req, res, next) => {
  try {
    // From the cookie only. A refresh token in the body (where v1 and v2 kept it, in
    // localStorage, before the cookie) is ignored: every session from then was ended at the
    // switch (migration 119).
    const raw = readRefreshCookie(req);
    let found = raw ? await sessionOfRefreshToken(raw) : null;
    if (found?.reused) {
      // A token that was swapped out came back: a copy. The session ends for everyone holding it.
      const ended = await endReusedSession(found.session);
      if (ended) {
        logAuditFromReq(req, {
          action: 'session.refresh_reuse',
          userId: ended.userId,
          tenantId: ended.tenantId,
          entityType: 'session',
          details: { session: ended.uuid, token: found.token },
        });
      }
      found = null;
    }
    const user = found && await db('users').where({ id: found.session.user_id, is_active: true }).first();
    if (!found || !user) {
      clearRefreshCookie(req, res);
      throw new AppError('Not signed in', 401);
    }
    const { session } = found;

    // A session created on the trusted network (no 2FA, 365-day lifetime)
    // keeps working when the device leaves home — the login itself was
    // proven by password + being on the home network. It is downgraded to an
    // ordinary session: no longer "trusted", and at most the normal lifetime
    // (30 days) left from now.
    let expiresAt = new Date(session.expires_at);
    if (session.is_trusted_ip) {
      const clientIp = getClientIp(req);
      const stillTrusted = await isTrustedIp(clientIp, user.id);
      if (!stillTrusted) {
        const cap = new Date();
        cap.setDate(cap.getDate() + config.session.refreshExpiresInDays);
        if (cap < expiresAt) expiresAt = cap;
        await leaveTrustedNetwork(session.id, expiresAt);
        logAuditFromReq(req, {
          action: 'session.left_trusted_network',
          userId: user.id,
          tenantId: user.tenant_id,
          details: { session: session.uuid, expires_at: expiresAt.toISOString() },
        });
      }
    }

    const rotated = await rotateRefreshToken(found);
    if (rotated) setRefreshCookie(req, res, rotated, expiresAt);
    // A new media cookie with every access token, also when the refresh cookie stays.
    setMediaCookie(req, res, { userId: user.id, sid: session.uuid });
    await noteActivity(session.id, { ip: getClientIp(req) || 'unknown', userAgent: req.headers['user-agent'] || '' });

    // In the household the session switched to, while still a member there.
    const tenantId = await householdOf(session, user.tenant_id);
    res.json({ token: generateAccessToken(user, session.uuid, tenantId) });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout — ends this session and clears the cookie, also when the session is
// already gone. Without the cookie, the access token says which session.
router.post('/logout', cookieRequest, async (req, res, next) => {
  try {
    const raw = readRefreshCookie(req);
    let ended = raw ? await endSessionOfRefreshToken(raw) : null;
    const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
    if (!ended && bearer) {
      try {
        const payload = jwt.verify(bearer, config.jwt.secret);
        if (payload.sid && !payload.purpose && !payload.type) ended = await endSessionById(payload.sid, payload.userId);
      } catch {
        // An expired or foreign token ends nothing; the cookie is cleared all the same.
      }
    }
    if (ended) {
      logAuditFromReq(req, {
        action: 'logout',
        userId: ended.userId,
        tenantId: ended.tenantId,
        entityType: 'session',
        details: { session: ended.uuid },
      });
    }
    clearRefreshCookie(req, res);
    res.json({ message: 'Logged out' });
  } catch (err) {
    next(err);
  }
});

// ── Two-Factor Authentication (TOTP) ──

/**
 * Uses up a backup code: true when the account had it. The row is locked, so the same code
 * sent twice at once lets one in. The driver gives a JSON column as a list (MySQL) or as text.
 */
function useBackupCode(userId, codeHash) {
  return db.transaction(async (trx) => {
    const row = await trx('users').where({ id: userId }).forUpdate().first('totp_backup_codes');
    const stored = row?.totp_backup_codes ?? [];
    const codes = typeof stored === 'string' ? JSON.parse(stored || '[]') : stored;
    if (!codes.includes(codeHash)) return false;
    await trx('users')
      .where({ id: userId })
      .update({ totp_backup_codes: JSON.stringify(codes.filter((c) => c !== codeHash)) });
    return true;
  });
}

// POST /api/auth/2fa/verify — verify TOTP code during login (completes 2FA challenge)
router.post('/2fa/verify', sameSite, async (req, res, next) => {
  try {
    const { challengeToken, code } = req.body;
    if (!challengeToken || !code) throw new AppError('Challenge token and code required', 400);

    let payload;
    try {
      payload = jwt.verify(challengeToken, config.jwt.secret);
    } catch {
      throw new AppError('Invalid or expired challenge', 401);
    }

    if (payload.purpose !== '2fa') throw new AppError('Invalid challenge type', 400);

    const user = await db('users').where({ id: payload.userId, is_active: true }).first();
    if (!user || !user.totp_enabled || !user.totp_secret) {
      throw new AppError('2FA not configured', 400);
    }

    const failed = (reason) => {
      logAuditFromReq(req, { action: 'login.fail', userId: user.id, tenantId: user.tenant_id, details: { reason } });
    };
    // Five wrong codes lock the account's codes for a while, whatever challenge they come with.
    if (totpLocked(user.id)) {
      failed('totp_locked');
      throw new AppError('Too many wrong codes. Try again later.', 429);
    }

    const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(user.totp_secret), digits: 6, period: 30 });
    const delta = totp.validate({ token: String(code), window: 1 });
    let method = 'password+totp';

    if (delta !== null) {
      // The same code again (within its window) is not let in twice.
      if (!totpAccepted(user.id, totp.counter() + delta)) {
        failed('totp_reused');
        throw new AppError('Invalid code', 401);
      }
    } else {
      // Try backup codes
      const codeHash = crypto.createHash('sha256').update(String(code)).digest('hex');
      if (!(await useBackupCode(user.id, codeHash))) {
        failed(totpWrong(user.id) ? 'bad_totp_locked' : 'bad_totp');
        throw new AppError('Invalid code', 401);
      }

      totpBackupUsed(user.id);
      method = 'password+backup_code';
    }

    await db('users').where({ id: user.id }).update({ last_login_at: db.fn.now() });
    const session = await createSession(user, req);
    logAuditFromReq(req, {
      action: 'login.success',
      userId: user.id,
      tenantId: user.tenant_id,
      details: { method, trusted: false },
    });

    signedIn(req, res, user, session);
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/2fa/email/verify — complete login with the code sent by email
router.post('/2fa/email/verify', sameSite, async (req, res, next) => {
  try {
    const { challengeToken, code } = req.body;
    if (!challengeToken || !code) throw new AppError('Challenge token and code required', 400);

    let user;
    try {
      user = await verifyEmailCode(challengeToken, code);
    } catch (err) {
      let userId = null;
      try { userId = jwt.verify(challengeToken, config.jwt.secret)?.userId ?? null; } catch {}
      logAuditFromReq(req, { action: 'login.fail', userId, details: { reason: 'bad_email_code' } });
      throw err;
    }

    await db('users').where({ id: user.id }).update({ last_login_at: db.fn.now() });
    const session = await createSession(user, req);
    logAuditFromReq(req, {
      action: 'login.success',
      userId: user.id,
      tenantId: user.tenant_id,
      details: { method: 'password+email_code', trusted: false },
    });

    signedIn(req, res, user, session);
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/2fa/email/resend — send a new code for the same login
router.post('/2fa/email/resend', async (req, res, next) => {
  try {
    const { challengeToken } = req.body;
    if (!challengeToken) throw new AppError('Challenge token required', 400);
    const { emailHint } = await resendEmailCode(challengeToken);
    res.json({ sent: true, email_hint: emailHint });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/2fa/setup — generate TOTP secret and QR code
router.post('/2fa/setup', authenticate, async (req, res, next) => {
  try {
    const user = await db('users').where({ id: req.user.id }).first();
    if (user.totp_enabled) throw new AppError('2FA is already enabled', 400);

    const secret = new OTPAuth.Secret({ size: 20 });
    const totp = new OTPAuth.TOTP({
      issuer: 'WhoareYou',
      label: user.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret,
    });

    // Store secret (not yet enabled — user must verify first)
    await db('users').where({ id: user.id }).update({ totp_secret: secret.base32 });

    const uri = totp.toString();
    const qrCodeUrl = await QRCode.toDataURL(uri);

    res.json({ secret: secret.base32, qrCode: qrCodeUrl, uri });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/2fa/enable — verify code and enable 2FA
router.post('/2fa/enable', authenticate, async (req, res, next) => {
  try {
    const { code } = req.body;
    if (!code) throw new AppError('Code required', 400);

    const user = await db('users').where({ id: req.user.id }).first();
    if (!user.totp_secret) throw new AppError('Run setup first', 400);
    if (user.totp_enabled) throw new AppError('2FA is already enabled', 400);

    const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(user.totp_secret), digits: 6, period: 30 });
    const delta = totp.validate({ token: code, window: 1 });
    if (delta === null) throw new AppError('Invalid code', 400);

    // Generate backup codes
    const backupCodes = [];
    const backupCodesPlain = [];
    for (let i = 0; i < 8; i++) {
      const plain = crypto.randomBytes(4).toString('hex');
      backupCodesPlain.push(plain);
      backupCodes.push(crypto.createHash('sha256').update(plain).digest('hex'));
    }

    await db('users').where({ id: user.id }).update({
      totp_enabled: true,
      totp_backup_codes: JSON.stringify(backupCodes),
    });

    logAuditFromReq(req, { action: 'twofa.enable', userId: user.id, tenantId: req.user.tenantId });
    res.json({ enabled: true, backupCodes: backupCodesPlain });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/2fa/disable — disable 2FA (requires password)
router.post('/2fa/disable', authenticate, async (req, res, next) => {
  try {
    const { password } = req.body;
    if (!password) throw new AppError('Password required', 400);

    const user = await db('users').where({ id: req.user.id }).first();
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw new AppError('Invalid password', 401);

    await db('users').where({ id: user.id }).update({
      totp_enabled: false,
      totp_secret: null,
      totp_backup_codes: null,
    });

    logAuditFromReq(req, { action: 'twofa.disable', userId: user.id, tenantId: req.user.tenantId });
    res.json({ disabled: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/2fa/status — check if current user has 2FA enabled
router.get('/2fa/status', authenticate, async (req, res, next) => {
  try {
    const user = await db('users').where({ id: req.user.id }).select('totp_enabled').first();
    res.json({ enabled: !!user.totp_enabled });
  } catch (err) {
    next(err);
  }
});

// ── Passkeys (WebAuthn) ──

// Challenges between the options and the answer: in memory, five minutes, swept and capped
// (http/challenge-store.ts), since /passkey/login-options needs no login.
const challengeStore = new ChallengeStore();

// POST /api/auth/passkey/register-options — start passkey registration
router.post('/passkey/register-options', authenticate, async (req, res, next) => {
  try {
    const user = await db('users').where({ id: req.user.id }).first();
    const existingPasskeys = await db('passkeys').where({ user_id: user.id });

    const options = await generateRegistrationOptions({
      rpName: config.webauthn.rpName,
      rpID: config.webauthn.rpID,
      userID: new TextEncoder().encode(user.uuid),
      userName: user.email,
      userDisplayName: `${user.first_name} ${user.last_name || ''}`.trim(),
      attestationType: 'none',
      excludeCredentials: existingPasskeys.map(pk => ({
        id: pk.credential_id,
        transports: JSON.parse(pk.transports || '[]'),
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });

    challengeStore.set(`reg_${req.user.id}`, options.challenge);

    res.json(options);
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/passkey/register — verify and store passkey
router.post('/passkey/register', authenticate, async (req, res, next) => {
  try {
    const challenge = challengeStore.get(`reg_${req.user.id}`);
    if (!challenge) throw new AppError('Challenge expired', 400);

    const verification = await verifyRegistrationResponse({
      response: req.body.credential,
      expectedChallenge: challenge,
      expectedOrigin: config.webauthn.origin,
      expectedRPID: config.webauthn.rpID,
    });

    challengeStore.delete(`reg_${req.user.id}`);

    if (!verification.verified || !verification.registrationInfo) {
      throw new AppError('Verification failed', 400);
    }

    const { credential, credentialDeviceType } = verification.registrationInfo;

    const deviceName = String(req.body.deviceName || credentialDeviceType || 'Passkey').slice(0, 100);
    const [passkeyId] = await db('passkeys').insert({
      user_id: req.user.id,
      credential_id: credential.id,
      public_key: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter,
      transports: JSON.stringify(credential.transports || []),
      device_name: deviceName,
    });
    logAuditFromReq(req, {
      action: 'passkey.register',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'passkey',
      entityId: passkeyId,
      details: { name: deviceName },
    });

    res.json({ registered: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/passkeys — list user's passkeys
router.get('/passkeys', authenticate, async (req, res, next) => {
  try {
    const passkeys = await db('passkeys')
      .where({ user_id: req.user.id })
      // credential_id is a public identifier; the client uses it to mark "this device"
      .select('id', 'credential_id', 'device_name', 'last_used_at', 'created_at')
      .orderBy('created_at', 'desc');

    res.json({ passkeys });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/auth/passkeys/:id — remove a passkey
router.delete('/passkeys/:id', authenticate, async (req, res, next) => {
  try {
    const passkey = await db('passkeys')
      .where({ id: req.params.id, user_id: req.user.id })
      .first('id', 'device_name');
    if (!passkey) throw new AppError('Passkey not found', 404);
    await db('passkeys').where({ id: passkey.id }).del();
    logAuditFromReq(req, {
      action: 'passkey.remove',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'passkey',
      entityId: passkey.id,
      details: { name: passkey.device_name },
    });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/passkey/login-options — start passkey authentication (no auth required)
router.post('/passkey/login-options', async (req, res, next) => {
  try {
    // The same for everyone: the browser offers the passkeys it has. An e-mail address is not
    // read, since its passkeys in the answer would tell who has an account.
    const options = await generateAuthenticationOptions({
      rpID: config.webauthn.rpID,
      userVerification: 'preferred',
    });

    challengeStore.set(`auth_${options.challenge}`, options.challenge);

    res.json(options);
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/passkey/login — verify passkey and create session
router.post('/passkey/login', sameSite, async (req, res, next) => {
  try {
    const { credential } = req.body;
    if (!credential) throw new AppError('Credential required', 400);

    // Find passkey by credential ID
    const passkey = await db('passkeys').where({ credential_id: credential.id }).first();
    if (!passkey) throw new AppError('Passkey not found', 401);

    const user = await db('users').where({ id: passkey.user_id, is_active: true }).first();
    if (!user) throw new AppError('User not found or inactive', 401);

    // Find the challenge
    const challenge = challengeStore.get(`auth_${req.body.challenge}`);
    if (!challenge) throw new AppError('Challenge expired', 400);

    const verification = await verifyAuthenticationResponse({
      response: credential,
      expectedChallenge: challenge,
      expectedOrigin: config.webauthn.origin,
      expectedRPID: config.webauthn.rpID,
      credential: {
        id: passkey.credential_id,
        publicKey: Buffer.from(passkey.public_key, 'base64url'),
        counter: passkey.counter,
        transports: JSON.parse(passkey.transports || '[]'),
      },
    });

    challengeStore.delete(`auth_${req.body.challenge}`);

    if (!verification.verified) {
      logAuditFromReq(req, {
        action: 'login.fail', userId: user.id, tenantId: user.tenant_id, details: { reason: 'bad_passkey' },
      });
      throw new AppError('Verification failed', 401);
    }

    // Update counter and last used
    await db('passkeys').where({ id: passkey.id }).update({
      counter: verification.authenticationInfo.newCounter,
      last_used_at: db.fn.now(),
    });

    await db('users').where({ id: user.id }).update({ last_login_at: db.fn.now() });

    // Passkey login bypasses 2FA (passkey IS the second factor)
    const session = await createSession(user, req);
    logAuditFromReq(req, {
      action: 'login.success',
      userId: user.id,
      tenantId: user.tenant_id,
      details: { method: 'passkey', trusted: false },
    });

    signedIn(req, res, user, session);
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me — get current user
router.get('/me', authenticate, async (req, res, next) => {
  try {
    // Get user + active tenant info
    const user = await db('users').where('users.id', req.user.id)
      .select('users.uuid', 'users.email', 'users.first_name', 'users.last_name',
        'users.role', 'users.is_system_admin', 'users.language')
      .first();

    const activeTenant = await db('tenants').where({ id: req.user.tenantId })
      .select('name', 'uuid').first();

    // Get linked contact from tenant_members (per-tenant)
    const membership = await db('tenant_members')
      .where({ user_id: req.user.id, tenant_id: req.user.tenantId })
      .select('linked_contact_id').first();

    let avatar = null;
    let linked_contact_uuid = null;
    if (membership?.linked_contact_id) {
      const contact = await db('contacts')
        .where({ id: membership.linked_contact_id, tenant_id: req.user.tenantId })
        .select('uuid', 'id').first();
      if (contact) {
        linked_contact_uuid = contact.uuid;
        const photo = await db('contact_photos')
          .where({ contact_id: contact.id, is_primary: true }).first();
        if (photo) avatar = photo.thumbnail_path;
      }
    }

    // Sensitive-mode state for the current session (persisted on the
    // sessions row, not the user). The middleware has already resolved
    // it into req.showSensitive; we also surface the expiry so the UI
    // can show "active until 14:30".
    let sensitive_until = null;
    if (req.user.sessionId) {
      const sess = await db('sessions').where({ uuid: req.user.sessionId })
        .select('show_sensitive_until').first();
      sensitive_until = sess?.show_sensitive_until || null;
    }

    res.json({
      user: {
        uuid: user.uuid, email: user.email, first_name: user.first_name, last_name: user.last_name,
        // The role in the active household (each has its own; middleware/auth.js).
        role: req.user.role, is_system_admin: !!user.is_system_admin, language: user.language,
        avatar, linked_contact_uuid,
        tenant_name: activeTenant?.name, tenant_uuid: activeTenant?.uuid,
        show_sensitive: !!req.showSensitive,
        sensitive_until,
      },
      // What they may do here: the role's permissions in this household (domain/auth/permissions.ts).
      permissions: await permissionsOf(ctxOf(req)),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/sensitive-mode — toggle sensitive-content visibility for
// the current session only. Body: { enabled: boolean, durationMinutes?: number }
// durationMinutes defaults to 240 (4h). Pass a very large number for
// "until I turn it off". Setting enabled=false clears the timestamp.
router.post('/sensitive-mode', authenticate, async (req, res, next) => {
  try {
    res.json(await setSensitiveMode(ctxOf(req), req.user.sessionId ?? null, parse(SensitiveModeInput, req.body ?? {})));
  } catch (err) { next(err); }
});

// PUT /api/auth/profile — update user profile
router.put('/profile', authenticate, async (req, res, next) => {
  try {
    res.json(await updateProfile(ctxOf(req), parse(ProfilePatch, req.body)));
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/change-password — change password
router.post('/change-password', authenticate, async (req, res, next) => {
  try {
    validateRequired(['current_password', 'new_password'], req.body);
    validatePassword(req.body.new_password);

    const user = await db('users').where({ id: req.user.id }).first();
    const valid = await bcrypt.compare(req.body.current_password, user.password_hash);
    if (!valid) {
      throw new AppError('Current password is incorrect', 401);
    }

    const passwordHash = await bcrypt.hash(req.body.new_password, SALT_ROUNDS);
    await db('users').where({ id: req.user.id }).update({ password_hash: passwordHash, must_change_password: false });

    // Revoke all other sessions on password change
    if (req.user.sessionId) {
      await db('sessions')
        .where({ user_id: req.user.id, is_active: true })
        .whereNot({ uuid: req.user.sessionId })
        .update({ is_active: false });
    }

    logAuditFromReq(req, {
      action: 'password.change',
      userId: req.user.id,
      tenantId: req.user.tenantId,
    });

    res.json({ message: 'Password changed' });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/auth/language — update user language
router.patch('/language', authenticate, async (req, res, next) => {
  try {
    res.json(await setLanguage(ctxOf(req), parse(LanguageInput, req.body)));
  } catch (err) {
    next(err);
  }
});

// ── Session management ──

// GET /api/auth/sessions — list active sessions
router.get('/sessions', authenticate, async (req, res, next) => {
  try {
    const sessions = await db('sessions')
      .where({ user_id: req.user.id, is_active: true })
      .where('expires_at', '>', db.fn.now())
      .select('uuid', 'device_label', 'ip_address', 'last_activity_at', 'created_at')
      .orderBy('last_activity_at', 'desc');

    // Mark current session + where it is (platform/geoip.ts)
    const currentSid = req.user.sessionId;
    const result = sessions.map((s) => ({ ...s, is_current: s.uuid === currentSid, country_code: countryCodeOf(s.ip_address) }));

    res.json({ sessions: result });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/login-history — own recent sign-ins and failed attempts (domain/auth/audit-log.ts)
router.get('/login-history', authenticate, async (req, res, next) => {
  try {
    res.json(await loginHistory(ctxOf(req)));
  } catch (err) {
    next(err);
  }
});

// DELETE /api/auth/sessions/:uuid — revoke a specific session
router.delete('/sessions/:uuid', authenticate, async (req, res, next) => {
  try {
    if (req.params.uuid === req.user.sessionId) {
      throw new AppError('Cannot revoke current session — use logout instead', 400);
    }

    const revoked = await revokeSession(req.params.uuid, req.user.id);
    if (!revoked) throw new AppError('Session not found', 404);
    logAuditFromReq(req, {
      action: 'session.revoke',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'session',
      details: { revoked_session_uuid: req.params.uuid },
    });

    res.json({ message: 'Session revoked' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/auth/sessions — revoke all sessions except current
router.delete('/sessions', authenticate, async (req, res, next) => {
  try {
    const count = await db('sessions')
      .where({ user_id: req.user.id, is_active: true })
      .whereNot({ uuid: req.user.sessionId })
      .update({ is_active: false });
    logAuditFromReq(req, {
      action: 'session.revoke',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'session',
      details: { all_others: true, count },
    });

    res.json({ message: 'All other sessions revoked' });
  } catch (err) {
    next(err);
  }
});

// ── Tenant management ──

// GET /api/auth/tenants — every household (system admins; domain/auth/system.ts)
router.get('/tenants', authenticate, async (req, res, next) => {
  try {
    res.json(await listHouseholds(ctxOf(req)));
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/my-tenants — list tenants user has access to
router.get('/my-tenants', authenticate, async (req, res, next) => {
  try {
    const memberships = await db('tenant_members')
      .join('tenants', 'tenant_members.tenant_id', 'tenants.id')
      .where({ 'tenant_members.user_id': req.user.id })
      .select('tenants.id', 'tenants.uuid', 'tenants.name', 'tenant_members.role');
    // At home the role is users.role (domain/auth/household.ts, roleIn).
    const home = await db('users').where({ id: req.user.id }).first('tenant_id', 'role');

    const currentTenant = await db('tenants').where({ id: req.user.tenantId }).select('uuid').first();
    res.json({
      tenants: memberships.map((m) => ({
        uuid: m.uuid,
        name: m.name,
        role: m.id === home?.tenant_id ? home.role : m.role || 'member',
      })),
      current_uuid: currentTenant?.uuid,
    });
  } catch (err) { next(err); }
});

// POST /api/auth/switch-tenant — switch active tenant (membership required)
router.post('/switch-tenant', authenticate, async (req, res, next) => {
  try {
    const { tenant_uuid } = req.body;
    if (!tenant_uuid) throw new AppError('tenant_uuid is required');

    const tenant = await db('tenants').where({ uuid: tenant_uuid }).first();
    if (!tenant) throw new AppError('Tenant not found', 404);

    // Check membership — only members can switch (even system admins must be members)
    const membership = await db('tenant_members')
      .where({ user_id: req.user.id, tenant_id: tenant.id })
      .first();
    if (!membership) {
      throw new AppError('You are not a member of this household', 403);
    }

    const user = await db('users').where({ id: req.user.id }).first();
    const accessToken = generateAccessToken(user, req.user.sessionId, tenant.id);
    // The session stays in this household: a refresh (every page load in v2) gives a token for it.
    if (req.user.sessionId) {
      await setSessionHousehold(req.user.sessionId, user.id, tenant.id === user.tenant_id ? null : tenant.id);
    }

    logAuditFromReq(req, {
      action: 'tenant.switch',
      userId: req.user.id,
      tenantId: tenant.id,
      details: { from_tenant_id: req.user.tenantId, to_tenant_uuid: tenant.uuid },
    });

    res.json({
      token: accessToken,
      tenant: {
        uuid: tenant.uuid,
        name: tenant.name,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ── The household (domain/auth/household.ts and members.ts) ──
// Admins only, checked in the services. Audit entries are written here, where the request is.

// A route that reads a body checks the role first too, so a member gets 403, never a 400
// about the body (requireAdmin; the service checks it again).
const householdAdmin = (req, res, next) => requireAdmin(ctxOf(req)).then(() => next(), next);

// GET /api/auth/tenant/security — get tenant security settings
router.get('/tenant/security', authenticate, async (req, res, next) => {
  try {
    res.json(await householdSecurity(ctxOf(req)));
  } catch (err) {
    next(err);
  }
});

// PUT /api/auth/tenant — update tenant name
router.put('/tenant', authenticate, householdAdmin, async (req, res, next) => {
  try {
    await renameHousehold(ctxOf(req), parse(HouseholdRename, req.body));
    res.json({ message: 'Tenant updated' });
  } catch (err) { next(err); }
});

// PUT /api/auth/tenant/security — update tenant security settings
router.put('/tenant/security', authenticate, householdAdmin, async (req, res, next) => {
  try {
    const patch = parse(HouseholdSecurityPatch, req.body);
    await saveHouseholdSecurity(ctxOf(req), patch);
    logAuditFromReq(req, {
      action: 'household.security',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      details: { trusted_ip_ranges: patch.trusted_ip_ranges, portal_enabled: patch.portal_enabled },
    });
    res.json({ message: 'Settings updated' });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/tenant-sessions — all active sessions in current tenant (admin only)
router.get('/tenant-sessions', authenticate, async (req, res, next) => {
  try {
    res.json(await householdSessions(ctxOf(req), req.user.sessionId ?? null));
  } catch (err) { next(err); }
});

// DELETE /api/auth/tenant-sessions — «Logg ut alle»: everyone in the household and its portal
// guests, except this session (admin only; domain/auth/sessions.ts)
router.delete('/tenant-sessions', authenticate, async (req, res, next) => {
  try {
    const ended = await endHouseholdSessions(ctxOf(req), req.user.sessionId ?? null);
    logAuditFromReq(req, {
      action: 'session.revoke_all',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'session',
      details: { scope: 'household', count: ended.sessions, guests: ended.guests },
    });
    res.json(ended);
  } catch (err) { next(err); }
});

// DELETE /api/auth/tenant-sessions/:uuid — revoke any session in tenant (admin only)
router.delete('/tenant-sessions/:uuid', authenticate, async (req, res, next) => {
  try {
    await endHouseholdSession(ctxOf(req), req.params.uuid, req.user.sessionId ?? null);
    logAuditFromReq(req, {
      action: 'session.revoke',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'session',
      details: { revoked_session_uuid: req.params.uuid, by_admin: true },
    });
    res.json({ message: 'Session revoked' });
  } catch (err) { next(err); }
});

// ── Tenant member management ──

// GET /api/auth/household — list active members in current tenant (non-admin)
// Lightweight, non-sensitive view used by features that need to render the
// family list (wishlists, gift events). Only returns public household info
// (name, avatar, linked contact) — never email, role, 2FA, or login state.
router.get('/household', authenticate, async (req, res, next) => {
  try {
    const members = await db('users')
      .join('tenant_members', function () {
        this.on('users.id', 'tenant_members.user_id')
          .andOn('tenant_members.tenant_id', '=', db.raw('?', [req.user.tenantId]));
      })
      .leftJoin('contacts', 'tenant_members.linked_contact_id', 'contacts.id')
      // Members without login (e.g. small children) are stored inactive with
      // no email — they're still part of the household. Deactivated members
      // (who have an email) stay hidden.
      .where(q => q.where('users.is_active', true).orWhereNull('users.email'))
      .select(
        'users.uuid', 'users.first_name', 'users.last_name',
        'contacts.uuid as linked_contact_uuid',
        db.raw(`(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar`)
      )
      .orderBy('users.first_name');

    res.json({ members });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/members — list members in current tenant
router.get('/members', authenticate, async (req, res, next) => {
  try {
    res.json(await listMembers(ctxOf(req)));
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/invite — invite new member to tenant
router.post('/invite', authenticate, householdAdmin, async (req, res, next) => {
  try {
    const { member, audit, ...link } = await inviteMember(ctxOf(req), parse(HouseholdInvite, req.body));
    logAuditFromReq(req, {
      action: 'member.invite',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'user',
      entityId: audit.userId,
      details: {
        invited_uuid: member.uuid,
        email: audit.email,
        role: audit.role,
        login_enabled: audit.loginEnabled,
        by_link: Boolean(link.invite_link),
      },
    });
    res.status(201).json({ member, ...link });
  } catch (err) {
    next(err);
  }
});

// PUT /api/auth/members/:uuid — update member (role, active, linked contact)
router.put('/members/:uuid', authenticate, householdAdmin, async (req, res, next) => {
  try {
    const result = await updateMember(ctxOf(req), req.params.uuid, parse(HouseholdMemberPatch, req.body));
    // Record what changed — useful when an incident traces back to an unexpected role
    // change or password reset. Never the password itself.
    logAuditFromReq(req, {
      action: 'member.update',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'user',
      entityId: result.userId,
      details: { target_uuid: result.uuid, changed: result.changed, ...(result.role ? { role: result.role } : {}) },
    });
    res.json({ message: 'Member updated' });
  } catch (err) {
    next(err);
  }
});

// ── Roles and permissions (domain/auth/permissions.ts) ──

// GET /api/auth/permissions — what members and limited members may do here (admins)
router.get('/permissions', authenticate, async (req, res, next) => {
  try {
    res.json(await householdPermissions(ctxOf(req)));
  } catch (err) { next(err); }
});

// PUT /api/auth/permissions — one cell of the matrix (admins)
router.put('/permissions', authenticate, householdAdmin, async (req, res, next) => {
  try {
    const change = parse(PermissionChange, req.body);
    await setPermission(ctxOf(req), change);
    logAuditFromReq(req, {
      action: 'household.permission',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'tenant',
      entityId: req.user.tenantId,
      details: change,
    });
    res.json({ message: 'Permission updated' });
  } catch (err) { next(err); }
});

// DELETE /api/auth/permissions — back to the defaults (admins)
router.delete('/permissions', authenticate, async (req, res, next) => {
  try {
    await resetPermissions(ctxOf(req));
    logAuditFromReq(req, {
      action: 'household.permission_reset',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'tenant',
      entityId: req.user.tenantId,
    });
    res.json({ message: 'Permissions reset' });
  } catch (err) { next(err); }
});

// ── Invitations by link (domain/auth/invitations.ts) ──

// POST /api/auth/members/:uuid/invitation — a new link (admins)
router.post('/members/:uuid/invitation', authenticate, householdAdmin, async (req, res, next) => {
  try {
    const { userId, ...sent } = await resendInvitation(ctxOf(req), req.params.uuid, parse(InvitationResend, req.body ?? {}));
    logAuditFromReq(req, {
      action: 'member.invite_resend',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'user',
      entityId: userId,
      details: { target_uuid: req.params.uuid, expires_at: sent.expires_at },
    });
    res.json(sent);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/auth/members/:uuid/invitation — the link stops working (admins)
router.delete('/members/:uuid/invitation', authenticate, async (req, res, next) => {
  try {
    const { userId } = await revokeInvitation(ctxOf(req), req.params.uuid);
    logAuditFromReq(req, {
      action: 'member.invite_revoke',
      userId: req.user.id,
      tenantId: req.user.tenantId,
      entityType: 'user',
      entityId: userId,
      details: { target_uuid: req.params.uuid },
    });
    res.json({ message: 'Invitation withdrawn' });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/invitation — what a link is for (no login). The token is in the body,
// never in the URL, so it is not in any log.
router.post('/invitation', async (req, res, next) => {
  try {
    res.json(await lookupInvitation(parse(InvitationLookup, req.body).token));
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/invitation/accept — choose a password and sign in (no login)
router.post('/invitation/accept', sameSite, async (req, res, next) => {
  try {
    const { userId, tenantId } = await acceptInvitation(parse(InvitationAccept, req.body));
    const user = await db('users').where({ id: userId }).first();
    const session = await createSession(user, req);
    logAuditFromReq(req, {
      action: 'member.invite_accept',
      userId,
      tenantId,
      entityType: 'user',
      entityId: userId,
      details: { method: 'invitation' },
    });
    signedIn(req, res, { ...user, must_change_password: false }, session);
  } catch (err) {
    next(err);
  }
});

export default router;
