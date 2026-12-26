// The system's settings, for system admins (system.ts, requireSystemAdmin): sign-in options
// (open registration, password reset by e-mail, the family portal), e-mail (SMTP and the
// e-mail on a new sign-in), and who may reach the app at all (the IP and country
// whitelists, docs/security-network.md). Stored in system_settings through utils/settings.js; v1's
// routes (routes/system.js) call these, as v2 does.
import type {
  AccessSettings,
  AccessSettingsPatch,
  MailSaved,
  MailSettings,
  MailSettingsInput,
  MailTestResult,
  PulseSettings,
  PulseSettingsInput,
  PulseTestResult,
  SystemSettings,
  SystemSettingsPatch
} from '../../contracts.ts';
import { MAIL_PASSWORD_MASK } from '../../contracts.ts';
import { db } from '../../db.js';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, ValidationError } from '../../platform/errors.ts';
import { countryOf, geoDbInfo } from '../../platform/geoip.ts';
import { checksNow, lastPulseReport } from '../../platform/health-checks.ts';
import {
  PULSE_EVERY_MINUTES,
  PULSE_KEY_SETTING,
  PULSE_URL_SETTING,
  pulseConfig,
  retireChecks,
  sendTest
} from '../../platform/pulse.ts';
import { getSmtpConfig, resetMailHealth, sendEmail, verifySmtp } from '../../services/email.js';
import { decideAccess } from '../../utils/ip.js';
import { getSetting, setSetting } from '../../utils/settings.js';
import { checkTrustedRanges } from './household.ts';
import { REGISTRATION_SETTING, registrationSwitch } from './registration.ts';
import { requireSystemAdmin } from './system.ts';

const flag = async (key: string, fallback: 'true' | 'false') => (await getSetting(key, fallback)) === 'true';
const saveFlag = (key: string, on: boolean) => setSetting(key, on ? 'true' : 'false');

// ---- Sign-in options ----

/** GET /api/system/settings */
export async function systemSettings(ctx: Ctx): Promise<SystemSettings> {
  await requireSystemAdmin(ctx);
  return {
    registration_enabled: await registrationSwitch(),
    password_reset_enabled: await flag('password_reset_enabled', 'false'),
    portal_enabled: await flag('portal_enabled', 'true')
  };
}

/** PUT /api/system/settings: only what is sent. */
export async function saveSystemSettings(ctx: Ctx, patch: SystemSettingsPatch): Promise<void> {
  await requireSystemAdmin(ctx);
  if (patch.registration_enabled !== undefined) await saveFlag(REGISTRATION_SETTING, patch.registration_enabled);
  if (patch.password_reset_enabled !== undefined) await saveFlag('password_reset_enabled', patch.password_reset_enabled);
  if (patch.portal_enabled !== undefined) await saveFlag('portal_enabled', patch.portal_enabled);
}

// ---- E-mail ----

const SMTP_KEYS = ['smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'smtp_pass', 'smtp_from'] as const;

/** GET /api/system/smtp: the password is never sent, only whether there is one. */
export async function mailSettings(ctx: Ctx): Promise<MailSettings> {
  await requireSystemAdmin(ctx);
  const cfg = (await getSmtpConfig()) as {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
  } | null;
  const login_notify = await flag('email_login_notify', 'true');
  if (!cfg) {
    return { configured: false, host: '', port: 587, secure: false, user: '', pass: '', from: '', login_notify };
  }
  return {
    configured: true,
    host: cfg.host,
    port: Number.isFinite(cfg.port) ? cfg.port : 587,
    secure: cfg.secure,
    user: cfg.user ?? '',
    pass: cfg.pass ? MAIL_PASSWORD_MASK : '',
    from: cfg.from ?? '',
    login_notify
  };
}

/**
 * A saved secret goes only to the server it was typed for. When the address changes, it must be
 * typed again: otherwise the next message, or the test, would hand it to the new address.
 */
function requireSecretAgain(field: string, before: string, after: string, saved: string, sent: string | undefined): void {
  if (!saved || before.trim().toLowerCase() === after.trim().toLowerCase()) return;
  if (sent && sent !== MAIL_PASSWORD_MASK) return;
  const message = 'Required again when the address changes';
  throw new ValidationError(message, { [field]: message });
}

const setting = async (key: string) => ((await getSetting(key, '')) as string | null) ?? '';

/**
 * PUT /api/system/smtp. An empty host clears SMTP; a host left out changes only the rest
 * (login_notify alone). The password is kept unless a new one is sent, and must be sent again
 * with a new host.
 */
export async function saveMailSettings(ctx: Ctx, input: MailSettingsInput): Promise<MailSaved> {
  await requireSystemAdmin(ctx);
  if (input.host === '') {
    for (const key of SMTP_KEYS) await setSetting(key, '');
    if (input.login_notify !== undefined) await saveFlag('email_login_notify', input.login_notify);
    return { configured: false, message: 'SMTP configuration cleared' };
  }
  if (input.host !== undefined) {
    requireSecretAgain('pass', await setting('smtp_host'), input.host, await setting('smtp_pass'), input.pass);
    resetMailHealth();
    await setSetting('smtp_host', input.host);
    await setSetting('smtp_port', String(input.port ?? 587));
    await setSetting('smtp_secure', input.secure ? 'true' : 'false');
    await setSetting('smtp_user', input.user ?? '');
    await setSetting('smtp_from', input.from ?? '');
  }
  if (input.pass && input.pass !== MAIL_PASSWORD_MASK) await setSetting('smtp_pass', input.pass);
  if (input.login_notify !== undefined) await saveFlag('email_login_notify', input.login_notify);
  const configured = Boolean(await getSetting('smtp_host'));
  return { configured, message: configured ? 'SMTP configuration saved' : 'Settings updated' };
}

// ---- Pulse (platform/pulse.ts) ----

/** GET /api/system/pulse: the key is never sent, only whether there is one. */
export async function pulseSettings(ctx: Ctx): Promise<PulseSettings> {
  await requireSystemAdmin(ctx);
  const cfg = await pulseConfig();
  const report = lastPulseReport();
  return {
    configured: cfg !== null,
    from: cfg?.from ?? null,
    url: cfg?.url ?? ((await getSetting(PULSE_URL_SETTING, '')) as string | null) ?? '',
    key: (cfg?.key || (await getSetting(PULSE_KEY_SETTING, ''))) ? MAIL_PASSWORD_MASK : '',
    every_minutes: PULSE_EVERY_MINUTES,
    last_report: report
      ? { at: report.at.toISOString(), sent: report.sent, stopped: report.stopped }
      : null,
    checks: (await checksNow()).map(({ key, name, ok, severity, title, message }) => ({
      key,
      name,
      ok,
      ...(severity ? { severity } : {}),
      ...(title ? { title } : {}),
      ...(message ? { message } : {})
    }))
  };
}

/** PUT /api/system/pulse. Not while the server sets it (PULSE_EVENTS_URL / _KEY). A new address needs the key again. */
export async function savePulseSettings(ctx: Ctx, input: PulseSettingsInput): Promise<PulseSettings> {
  await requireSystemAdmin(ctx);
  const before = await pulseConfig();
  if (before?.from === 'env') throw new AppError('Pulse is set up by the server', 409);
  if (input.url !== '') {
    requireSecretAgain('key', await setting(PULSE_URL_SETTING), input.url, await setting(PULSE_KEY_SETTING), input.key);
  }
  if (input.url === '' && before) await retireChecks(before, await checksNow());
  await setSetting(PULSE_URL_SETTING, input.url);
  if (input.url === '') await setSetting(PULSE_KEY_SETTING, '');
  else if (input.key && input.key !== MAIL_PASSWORD_MASK) await setSetting(PULSE_KEY_SETTING, input.key);
  return pulseSettings(ctx);
}

/** POST /api/system/pulse/test: one message marked «Test» through the app's rules in Pulse. */
export async function testPulse(ctx: Ctx): Promise<PulseTestResult> {
  await requireSystemAdmin(ctx);
  const result = await sendTest(await pulseConfig());
  return result.ok ? { ok: true, note: result.note } : { ok: false, reason: result.reason };
}

/** POST /api/system/smtp/test: connects, and sends a test e-mail to the system admin. */
export async function testMail(anyCtx: Ctx): Promise<MailTestResult> {
  const ctx = await requireSystemAdmin(anyCtx);
  const verify = (await verifySmtp()) as { ok: boolean; error?: string };
  if (!verify.ok) return { ok: false, error: verify.error ?? 'SMTP not configured' };
  const me = (await db('users').where({ id: ctx.userId }).first('email')) as { email: string | null } | undefined;
  if (!me?.email) return { ok: false, error: 'Your account has no e-mail address' };
  try {
    const sent = (await sendEmail({
      to: me.email,
      subject: 'WhoareYou — SMTP test',
      text: 'This is a test email from WhoareYou. If you received this, SMTP is configured correctly.',
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto">
          <h2 style="color:#1C1C1E">SMTP test</h2>
          <p>This is a test email from WhoareYou.</p>
          <p style="color:#34C759">If you received this, SMTP is configured correctly.</p>
        </div>
      `,
      attachments: undefined
    })) as boolean;
    return sent
      ? { ok: true, message: `Test email sent to ${me.email}`, sent_to: me.email }
      : { ok: false, error: 'SMTP not configured' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

// ---- Who may reach the app ----

/** GET /api/system/ip-security. `clientIp`: the request's own address. */
export async function accessSettings(ctx: Ctx, clientIp: string): Promise<AccessSettings> {
  await requireSystemAdmin(ctx);
  const built = geoDbInfo().built;
  return {
    login_country_whitelist: (await getSetting('login_country_whitelist', '')) ?? '',
    login_ip_whitelist: (await getSetting('login_ip_whitelist', '')) ?? '',
    client_ip: clientIp,
    client_country: countryOf(clientIp),
    geo_built: built ? built.toISOString() : null
  };
}

/**
 * «no, se ,NO» → «NO, SE». Refuses what is not a two-letter code (the error on `field`).
 * Also an info screen's country list (domain/signage/service.ts).
 */
export function checkCountries(value: string, field = 'login_country_whitelist'): string {
  const codes = value
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  for (const code of codes) {
    if (!/^[A-Z]{2}$/.test(code)) {
      const message = `Not a two-letter country code: ${code}`;
      throw new ValidationError(message, { [field]: message });
    }
  }
  return [...new Set(codes)].join(', ');
}

/**
 * An address or IPv4 range list, as the access check reads it: «a, b» (the error on
 * `field`). Also an info screen's address list (domain/signage/service.ts).
 */
export function tidyRanges(value: string, field = 'login_ip_whitelist'): string {
  return checkTrustedRanges(value, field)
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
    .join(', ');
}

/**
 * PUT /api/system/ip-security: only what is sent. The settings that result are checked
 * against the request's own address with the same rule as every request (utils/ip.js,
 * decideAccess), and refused when they would shut it out: whoever saves can always still
 * reach the page to undo it. A country whitelist needs the country database, since without
 * it every request from outside the local network is refused.
 */
export async function saveAccessSettings(ctx: Ctx, patch: AccessSettingsPatch, clientIp: string): Promise<void> {
  await requireSystemAdmin(ctx);
  const next = {
    countries:
      patch.login_country_whitelist !== undefined
        ? checkCountries(patch.login_country_whitelist)
        : ((await getSetting('login_country_whitelist', '')) as string),
    ips:
      patch.login_ip_whitelist !== undefined
        ? tidyRanges(patch.login_ip_whitelist)
        : ((await getSetting('login_ip_whitelist', '')) as string)
  };
  if (!next.ips.trim() && next.countries.trim() && !geoDbInfo().ready) {
    const message = 'A country whitelist needs the country database, which the server does not have yet';
    throw new ValidationError(message, { login_country_whitelist: message });
  }
  const decision = (await decideAccess(
    clientIp,
    { ipWhitelist: next.ips, countryWhitelist: next.countries },
    countryOf
  )) as { allowed: boolean; reason?: string; country?: string };
  if (!decision.allowed) {
    const field = decision.reason === 'ip_blocked' ? 'login_ip_whitelist' : 'login_country_whitelist';
    const message =
      decision.reason === 'ip_blocked'
        ? `This would shut you out: your address ${clientIp} is not in the list`
        : decision.reason === 'country_blocked'
          ? `This would shut you out: your address ${clientIp} is in ${decision.country}, which is not in the list`
          : `This would shut you out: the country of your address ${clientIp} could not be looked up`;
    throw new AppError(message, 409, { code: 'conflict', fields: { [field]: message } });
  }
  if (patch.login_country_whitelist !== undefined) await setSetting('login_country_whitelist', next.countries);
  if (patch.login_ip_whitelist !== undefined) await setSetting('login_ip_whitelist', next.ips);
}
