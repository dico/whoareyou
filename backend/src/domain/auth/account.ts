// The signed-in user's own account: name, e-mail, language and sensitive mode.
// The only code that writes these (domain/ownership.ts: users, sessions).
// Login, two-factor, passkeys and sessions stay in v1's routes/auth.js for
// now; they move here when v2 gets its own login screen (phase 6).
// Profile and language changes reach the user's other open screens through
// 'account.changed' (only theirs).
import { db } from '../../db.js';
import type { LanguageInput, ProfilePatch, SensitiveModeInput } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, ConflictError, ForbiddenError, ValidationError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { checkPassword } from '../../utils/passwords.js';
import { validateEmail } from '../../utils/validation.js';
import { NO_PENDING_SIGN_IN, tellOldAddress } from './email-change.ts';

export type UserCtx = Ctx & { readonly actor: 'user'; readonly userId: number };

/** A person signed in with a session: never an API token, a guest or the system. */
export function requireUser(ctx: Ctx): UserCtx {
  if (ctx.actor !== 'user' || ctx.userId === null) throw new ForbiddenError();
  return ctx as UserCtx;
}

/**
 * PUT /api/auth/profile: name and e-mail. The e-mail must not belong to someone else. A new one
 * needs the current password, so a borrowed or stolen session cannot take over the account.
 */
export async function updateProfile(anyCtx: Ctx, patch: ProfilePatch) {
  const ctx = requireUser(anyCtx);
  const changes: Record<string, string> = {};
  if (patch.first_name !== undefined) changes.first_name = patch.first_name;
  if (patch.last_name !== undefined) changes.last_name = patch.last_name;
  const before = (await db('users').where({ id: ctx.userId }).first('email', 'password_hash')) as {
    email: string | null;
    password_hash: string;
  };
  const email = patch.email === undefined ? undefined : (validateEmail(patch.email) as string);
  if (email !== undefined && email !== before.email) {
    if (!patch.current_password || !(await checkPassword(patch.current_password, before.password_hash))) {
      const message = patch.current_password ? 'Wrong password' : 'Current password is required';
      throw new ValidationError(message, { current_password: message });
    }
    changes.email = email;
  }

  if (Object.keys(changes).length) {
    await withTx(ctx, async (tx, emit) => {
      if (changes.email) {
        const taken = await tx('users').where({ email: changes.email }).whereNot({ id: ctx.userId }).first('id');
        if (taken) throw new ConflictError('Email already in use');
      }
      await tx('users').where({ id: ctx.userId }).update(changes.email ? { ...changes, ...NO_PENDING_SIGN_IN } : changes);
      emit('account.changed', { userId: ctx.userId });
    });
    if (changes.email) void tellOldAddress(ctx.userId, before.email, changes.email);
  }

  // As v1 answers: the user with their home tenant.
  const user = await db('users')
    .join('tenants', 'users.tenant_id', 'tenants.id')
    .where('users.id', ctx.userId)
    .select(
      'users.uuid',
      'users.email',
      'users.first_name',
      'users.last_name',
      'users.role',
      'users.is_system_admin',
      'users.language',
      'tenants.name as tenant_name',
      'tenants.uuid as tenant_uuid'
    )
    .first();
  return { user: { ...user, is_system_admin: Boolean(user.is_system_admin) } };
}

/** PATCH /api/auth/language */
export async function setLanguage(anyCtx: Ctx, input: LanguageInput): Promise<LanguageInput> {
  const ctx = requireUser(anyCtx);
  await withTx(ctx, async (tx, emit) => {
    await tx('users').where({ id: ctx.userId }).update({ language: input.language });
    emit('account.changed', { userId: ctx.userId });
  });
  return { language: input.language };
}

/** Four hours unless told otherwise, and never past 50 years (v1's «until I turn it off»). */
const DEFAULT_MINUTES = 240;
const MAX_MINUTES = 60 * 24 * 365 * 50;

/**
 * POST /api/auth/sensitive-mode: show or hide sensitive people and posts on
 * this session (device) only. Other devices are not told: each has its own.
 */
export async function setSensitiveMode(anyCtx: Ctx, sessionId: string | null, input: SensitiveModeInput) {
  const ctx = requireUser(anyCtx);
  if (!sessionId) throw new AppError('No active session', 400);
  let until: Date | null = null;
  if (input.enabled) {
    const minutes = input.durationMinutes ? Math.min(input.durationMinutes, MAX_MINUTES) : DEFAULT_MINUTES;
    until = new Date(Date.now() + minutes * 60 * 1000);
  }
  await withTx(ctx, async (tx) => {
    await tx('sessions').where({ uuid: sessionId, user_id: ctx.userId }).update({ show_sensitive_until: until });
  });
  return { show_sensitive: input.enabled, sensitive_until: until };
}
