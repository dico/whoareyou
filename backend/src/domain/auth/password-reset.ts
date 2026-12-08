// «Glemt passordet?»: a link by e-mail to choose a new password, when a system admin has
// turned it on (system-settings.ts, password_reset_enabled). The link lasts an hour and
// works once; using it signs the account out everywhere. The token is sent after # to the
// app's page (/reset-password, so it never reaches a server log) and back in a POST body.
// v1's routes (POST /api/auth/forgot-password and /reset-password) call these.
import crypto from 'node:crypto';
import { db } from '../../db.js';
import type { PasswordResetInput } from '../../contracts.ts';
import { AppError, ForbiddenError } from '../../platform/errors.ts';
import { sendEmail } from '../../services/email.js';
import { hashPassword } from '../../utils/passwords.js';
import { getSetting } from '../../utils/settings.js';
import { validatePassword } from '../../utils/validation.js';

const LINK_MS = 60 * 60 * 1000;

/** The app's page for the link (web/src/routes/reset-password), like the invitation page. */
const RESET_PAGE = '/reset-password';

const hashOf = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** The app's address: the first of CORS_ORIGIN's origins. */
function appUrl(): string {
  const first = (process.env.CORS_ORIGIN || 'http://whoareyou.local').split(',')[0] ?? '';
  return first.trim().replace(/\/$/, '');
}

export function resetLink(token: string): string {
  return `${appUrl()}${RESET_PAGE}#${token}`;
}

const escape = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Whose account a reset was for, for the audit log. */
export type ResetAccount = { userId: number; tenantId: number };

/**
 * POST /api/auth/forgot-password: sends the link when the address belongs to an active
 * account. The answer is the same either way, so nobody learns who has an account; the
 * account (or null) is only for the audit log.
 */
export async function requestPasswordReset(email: string): Promise<ResetAccount | null> {
  if ((await getSetting('password_reset_enabled', 'false')) !== 'true') {
    throw new ForbiddenError('Password reset is disabled');
  }
  if (!email.trim()) throw new AppError('Email is required', 400);
  const user = (await db('users').where({ email: email.trim().toLowerCase(), is_active: true }).first(
    'id',
    'tenant_id',
    'email',
    'first_name',
    'language'
  )) as { id: number; tenant_id: number; email: string; first_name: string; language: string | null } | undefined;
  if (!user) return null;

  const token = crypto.randomBytes(32).toString('hex');
  await db('users')
    .where({ id: user.id })
    .update({ reset_token_hash: hashOf(token), reset_token_expires: new Date(Date.now() + LINK_MS) });

  const url = resetLink(token);
  const nb = user.language !== 'en';
  const lines = nb
    ? {
        subject: 'WhoareYou – nytt passord',
        hello: `Hei ${user.first_name},`,
        asked: 'Noen ba om å bytte passordet ditt i WhoareYou.',
        button: 'Velg nytt passord',
        note: 'Lenken virker i én time. Ba du ikke om dette, kan du se bort fra e-posten.'
      }
    : {
        subject: 'WhoareYou – password reset',
        hello: `Hi ${user.first_name},`,
        asked: 'A new password was asked for your WhoareYou account.',
        button: 'Choose a new password',
        note: 'The link works for one hour. If you did not ask for this, ignore this e-mail.'
      };
  sendEmail({
    to: user.email,
    subject: lines.subject,
    text: `${lines.hello}\n\n${lines.asked}\n\n${lines.button}: ${url}\n\n${lines.note}`,
    html:
      `<p>${escape(lines.hello)}</p><p>${escape(lines.asked)}</p>` +
      `<p><a href="${escape(url)}" style="display:inline-block;padding:10px 20px;background:#007AFF;color:white;text-decoration:none;border-radius:8px">${escape(lines.button)}</a></p>` +
      `<p style="color:#8E8E93">${escape(lines.note)}</p>`,
    attachments: undefined
  }).catch(() => {});
  return { userId: user.id, tenantId: user.tenant_id };
}

/**
 * POST /api/auth/reset-password: the new password, for the account the link was sent to.
 * An unknown, used or expired link is a 400 with the field `token`.
 */
export async function resetPassword(input: PasswordResetInput): Promise<ResetAccount> {
  validatePassword(input.password);
  const user = (await db('users')
    .where({ reset_token_hash: hashOf(input.token), is_active: true })
    // Compared with a Date, written the same way as the expiry (not NOW(), whose zone may differ)
    .where('reset_token_expires', '>', new Date())
    .first('id', 'tenant_id')) as { id: number; tenant_id: number } | undefined;
  if (!user) {
    throw new AppError('Invalid or expired reset link', 400, {
      fields: { token: 'Invalid or expired reset link' }
    });
  }
  const passwordHash = await hashPassword(input.password);
  await db.transaction(async (tx) => {
    await tx('users')
      .where({ id: user.id })
      .update({ password_hash: passwordHash, must_change_password: false, reset_token_hash: null, reset_token_expires: null });
    await tx('sessions').where({ user_id: user.id, is_active: true }).update({ is_active: false });
  });
  return { userId: user.id, tenantId: user.tenant_id };
}
