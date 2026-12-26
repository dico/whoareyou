import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { db } from '../db.js';
import { config } from '../config/index.js';
import { AppError } from './errors.js';
import { createAttemptGuard } from './attempt-guard.js';
import { getSmtpConfig, sendEmail } from '../services/email.js';

// Email login codes — the second step for users without an authenticator app
// (TOTP) who log in from outside the trusted network. Weaker than TOTP or a
// passkey (anyone with access to the mailbox + the password gets in), but far
// better than a login that can't be completed at all. See docs/security-auth.md.
//
// - 6 digits, valid 10 minutes, max 5 wrong guesses per code, max 3 sends per
//   login (30 s apart). A new code always requires the password again after that.
// - Only sha256(challengeId:code) is stored on the user row, so a code only
//   works with the challenge token it was issued for, and a new login
//   replaces any earlier code.
// - Per account, whatever code or login they belong to: 10 guesses in 15 minutes, and 10 codes
//   sent in an hour. Without it, a new login would give five new guesses each time.

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_SENDS = 3;
const RESEND_COOLDOWN_MS = 30 * 1000;
const PURPOSE = 'email_code';
const guesses = createAttemptGuard({ max: 10, lockMs: 15 * 60 * 1000 });
const sends = createAttemptGuard({ max: 10, lockMs: 60 * 60 * 1000 });

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hashCode = (cid, code) => sha256(`${cid}:${code}`);
const newCode = () => crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');

/** Email codes need an address to send to and working SMTP settings. */
export async function canUseEmailCode(user) {
  return !!user.email && !!(await getSmtpConfig());
}

/** "k•••@gmail.com" — enough to recognise the address, not to harvest it. */
export function maskEmail(email) {
  const [local, domain] = String(email).split('@');
  if (!domain) return '•••';
  return `${local.slice(0, 1)}•••@${domain}`;
}

/**
 * Issue a code for a user who has just passed the password check. Returns
 * { challengeToken, emailHint }. Throws 503 if the email can't be sent, and 429 when the
 * account has used up its guesses or codes.
 */
export async function startEmailCodeLogin(user) {
  if (guesses.locked(user.id) || !sends.take(user.id)) {
    throw new AppError('Too many codes. Try again later.', 429);
  }
  const cid = crypto.randomBytes(16).toString('hex');
  const code = newCode();
  await db('users').where({ id: user.id }).update({
    email_otp_hash: hashCode(cid, code),
    email_otp_expires_at: new Date(Date.now() + CODE_TTL_MS),
    email_otp_sent_at: new Date(),
    email_otp_attempts: 0,
    email_otp_sends: 1,
  });
  await deliver(user, code);

  const challengeToken = jwt.sign(
    { userId: user.id, purpose: PURPOSE, cid },
    config.jwt.secret,
    { expiresIn: Math.floor(CODE_TTL_MS / 1000) },
  );
  return { challengeToken, emailHint: maskEmail(user.email) };
}

/** Send a fresh code for an existing challenge ("Send ny kode"). */
export async function resendEmailCode(challengeToken) {
  const { user, cid } = await loadChallenge(challengeToken);
  if (user.email_otp_sends >= MAX_SENDS) {
    throw new AppError('Too many codes sent. Log in again to get a new one.', 429);
  }
  if (user.email_otp_sent_at && Date.now() - new Date(user.email_otp_sent_at).getTime() < RESEND_COOLDOWN_MS) {
    throw new AppError('Please wait a moment before requesting a new code.', 429);
  }
  if (!sends.take(user.id)) throw new AppError('Too many codes. Try again later.', 429);
  const code = newCode();
  // Wrong guesses are NOT reset — a resend is for a lost email, not more tries. Only when no
  // other request sent one in the meantime.
  const sent = await db('users')
    .where({ id: user.id, email_otp_hash: user.email_otp_hash, email_otp_sends: user.email_otp_sends })
    .update({
      email_otp_hash: hashCode(cid, code),
      email_otp_expires_at: new Date(Date.now() + CODE_TTL_MS),
      email_otp_sent_at: new Date(),
      email_otp_sends: user.email_otp_sends + 1,
    });
  if (!sent) throw new AppError('Please wait a moment before requesting a new code.', 429);
  await deliver(user, code);
  return { emailHint: maskEmail(user.email) };
}

/**
 * Check a code. Returns the user row on success (and clears the code).
 * Throws 401 on a wrong/expired code; after MAX_ATTEMPTS wrong guesses the
 * code is wiped and the user has to log in again. The guess is counted in one statement
 * before the code is compared, so guesses sent at the same time all count.
 */
export async function verifyEmailCode(challengeToken, code) {
  const { user, cid } = await loadChallenge(challengeToken);

  if (!user.email_otp_expires_at || new Date(user.email_otp_expires_at) < new Date()) {
    await clearCode(user);
    throw new AppError('The code has expired. Log in again to get a new one.', 401);
  }

  if (!guesses.take(user.id)) throw new AppError('Too many wrong codes. Try again later.', 429);
  const counted = await db('users')
    .where({ id: user.id, email_otp_hash: user.email_otp_hash })
    .where('email_otp_attempts', '<', MAX_ATTEMPTS)
    .update({ email_otp_attempts: db.raw('email_otp_attempts + 1') });
  if (!counted) throw new AppError('Too many wrong codes. Log in again to get a new one.', 401);

  const given = Buffer.from(hashCode(cid, String(code ?? '').replace(/\s+/g, '')));
  const stored = Buffer.from(user.email_otp_hash);
  const ok = given.length === stored.length && crypto.timingSafeEqual(given, stored);

  if (!ok) {
    const used = await db('users')
      .where({ id: user.id, email_otp_hash: user.email_otp_hash })
      .where('email_otp_attempts', '>=', MAX_ATTEMPTS)
      .update(NO_CODE);
    if (used) throw new AppError('Too many wrong codes. Log in again to get a new one.', 401);
    throw new AppError('Invalid code', 401);
  }

  // Works once: whoever clears it is let in
  if (!(await clearCode(user))) throw new AppError('Invalid code', 401);
  guesses.clear(user.id);
  return user;
}

async function loadChallenge(challengeToken) {
  let payload;
  try {
    payload = jwt.verify(String(challengeToken || ''), config.jwt.secret);
  } catch {
    throw new AppError('The login has expired. Log in again.', 401);
  }
  if (payload.purpose !== PURPOSE || !payload.cid) throw new AppError('Invalid challenge type', 400);

  const user = await db('users').where({ id: payload.userId, is_active: true }).first();
  if (!user || !user.email_otp_hash) throw new AppError('The login has expired. Log in again.', 401);
  return { user, cid: payload.cid };
}

const NO_CODE = { email_otp_hash: null, email_otp_expires_at: null, email_otp_attempts: 0, email_otp_sends: 0 };

/** Clears the code that was read with `user`, not a newer one. How many rows: 0 when it was gone. */
function clearCode(user) {
  return db('users').where({ id: user.id, email_otp_hash: user.email_otp_hash }).update(NO_CODE);
}

async function deliver(user, code) {
  const nb = (user.language || 'nb') !== 'en';
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const subject = nb ? `${spaced} er innloggingskoden din for WhoareYou` : `${spaced} is your WhoareYou login code`;
  const lines = nb
    ? [`Hei ${user.first_name},`, '', `Innloggingskoden din er: ${spaced}`, '', 'Koden gjelder i 10 minutter.',
       'Har du ikke prøvd å logge inn? Da kan noen kjenne passordet ditt – bytt det så snart som mulig.']
    : [`Hi ${user.first_name},`, '', `Your login code is: ${spaced}`, '', 'The code is valid for 10 minutes.',
       "Didn't try to log in? Someone may know your password – change it as soon as possible."];
  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:480px;margin:0 auto">
      <p>${escapeHtml(lines[0])}</p>
      <p>${nb ? 'Innloggingskoden din er:' : 'Your login code is:'}</p>
      <p style="font-size:32px;font-weight:600;letter-spacing:6px;margin:16px 0">${spaced}</p>
      <p style="color:#8E8E93">${escapeHtml(lines[4])}</p>
      <p style="color:#FF3B30">${escapeHtml(lines[5])}</p>
    </div>`;

  let sent = false;
  try {
    sent = await sendEmail({ to: user.email, subject, text: lines.join('\n'), html });
  } catch (err) {
    console.error('Failed to send login code email:', err.message);
  }
  if (!sent) {
    await db('users').where({ id: user.id }).update(NO_CODE);
    throw new AppError('Could not send the login code by email. Try again later.', 503);
  }
}

function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
