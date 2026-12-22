// System administration: every household in the system, for system admins only. Being one
// gives nothing inside a household (household.ts, requireAdmin), and being a household's
// admin gives nothing here. v1's routes (routes/system.js, GET /api/auth/tenants) call
// these, as v2 does. The system's settings are system-settings.ts.
import { v4 as uuidv4 } from 'uuid';
import { db } from '../../db.js';
import type {
  HouseholdRole,
  SystemHousehold,
  SystemHouseholdCreate,
  SystemHouseholdCreated,
  SystemHouseholdDelete,
  SystemHouseholdMembers,
  SystemHouseholds,
  SystemPasswordReset,
  SystemPasswordResetDone
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { sendEmail } from '../../services/email.js';
import { keepWhoInAudit } from '../../utils/audit.js';
import { checkPassword, generatedPassword, hashPassword, unusablePasswordHash } from '../../utils/passwords.js';
import { validateEmail, validatePassword } from '../../utils/validation.js';
import { requireUser, type UserCtx } from './account.ts';

/**
 * A system admin, signed in with a session (an API token never is one). Read from the
 * database, so taking the flag away works at once.
 */
export async function requireSystemAdmin(anyCtx: Ctx): Promise<UserCtx> {
  const ctx = requireUser(anyCtx);
  const row = (await db('users').where({ id: ctx.userId }).first('is_system_admin')) as
    | { is_system_admin: number | boolean }
    | undefined;
  if (!row?.is_system_admin) throw new ForbiddenError('System admin access required');
  return ctx;
}

type HouseholdRow = {
  id: number;
  uuid: string;
  name: string;
  portal_enabled: number | boolean;
  created_at: Date | string;
  user_count: number | string;
  contact_count: number | string;
};

/** The user's home household and the one they are in now. */
async function ownHouseholds(ctx: UserCtx): Promise<Set<number>> {
  const home = (await db('users').where({ id: ctx.userId }).first('tenant_id')) as { tenant_id: number } | undefined;
  return new Set([ctx.tenantId, ...(home ? [home.tenant_id] : [])]);
}

/** GET /api/auth/tenants: every household, by name. */
export async function listHouseholds(anyCtx: Ctx): Promise<SystemHouseholds> {
  const ctx = await requireSystemAdmin(anyCtx);
  const own = await ownHouseholds(ctx);
  const rows = (await db('tenants')
    .select('tenants.id', 'tenants.uuid', 'tenants.name', 'tenants.portal_enabled', 'tenants.created_at')
    .select(db.raw('(SELECT COUNT(*) FROM users WHERE users.tenant_id = tenants.id) as user_count'))
    .select(
      db.raw(
        '(SELECT COUNT(*) FROM contacts WHERE contacts.tenant_id = tenants.id AND contacts.deleted_at IS NULL) as contact_count'
      )
    )
    .orderBy('tenants.name')) as HouseholdRow[];
  return {
    tenants: rows.map(
      (r): SystemHousehold => ({
        uuid: r.uuid,
        name: r.name,
        portal_enabled: Boolean(r.portal_enabled),
        created_at: new Date(r.created_at).toISOString(),
        user_count: Number(r.user_count),
        contact_count: Number(r.contact_count),
        yours: own.has(r.id)
      })
    )
  };
}

async function householdByUuid(uuid: string): Promise<{ id: number; uuid: string; name: string }> {
  const tenant = (await db('tenants').where({ uuid }).first('id', 'uuid', 'name')) as
    | { id: number; uuid: string; name: string }
    | undefined;
  if (!tenant) throw new NotFoundError('Tenant not found');
  return tenant;
}

/**
 * POST /api/system/tenants: a new household and its first admin. With an e-mail the admin
 * can sign in, with the password given or a random one (they use «Glemt passordet?» or get a
 * new one here); without, the admin has no login yet.
 */
export async function createHousehold(anyCtx: Ctx, input: SystemHouseholdCreate): Promise<SystemHouseholdCreated> {
  const ctx = await requireSystemAdmin(anyCtx);
  let email: string | null = null;
  // Without login the column still needs a hash (NOT NULL): one nobody knows.
  let passwordHash: string;
  if (input.admin_email) {
    email = validateEmail(input.admin_email) as string;
    const taken = await db('users').where({ email }).first('id');
    if (taken) throw new ConflictError('Email already in use');
    const password = input.admin_password || generatedPassword();
    validatePassword(password);
    passwordHash = await hashPassword(password);
  } else {
    passwordHash = await unusablePasswordHash();
  }
  const tenantUuid = uuidv4();
  const userUuid = uuidv4();
  await withTx(ctx, async (tx) => {
    const [tenantId] = await tx('tenants').insert({ uuid: tenantUuid, name: input.tenant_name });
    const [userId] = await tx('users').insert({
      uuid: userUuid,
      tenant_id: tenantId,
      email,
      password_hash: passwordHash,
      first_name: input.admin_first_name,
      last_name: input.admin_last_name || '', // NOT NULL
      role: 'admin',
      is_active: Boolean(email),
      language: 'nb'
    });
    await tx('tenant_members').insert({ user_id: userId, tenant_id: tenantId, role: 'admin' });
  });
  return { tenant: { uuid: tenantUuid, name: input.tenant_name }, admin: { uuid: userUuid, email } };
}

/** GET /api/system/tenants/:uuid/members: the accounts whose home it is, admins first. */
export async function householdAccounts(anyCtx: Ctx, uuid: string): Promise<SystemHouseholdMembers> {
  await requireSystemAdmin(anyCtx);
  const tenant = await householdByUuid(uuid);
  const rows = (await db('users')
    .where({ tenant_id: tenant.id })
    .select('uuid', 'first_name', 'last_name', 'email', 'role', 'is_active')
    .orderByRaw("role = 'admin' desc")
    .orderBy('first_name')) as {
    uuid: string;
    first_name: string;
    last_name: string | null;
    email: string | null;
    role: HouseholdRole;
    is_active: number | boolean;
  }[];
  return { members: rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) })) };
}

type Target = { id: number; email: string | null; first_name: string; language: string | null };

/**
 * POST /api/system/tenants/:uuid/reset-password: a new password for one account there (or,
 * without `user_uuid`, every active admin there). They are signed out everywhere and told by
 * e-mail, without the password.
 */
export async function resetHouseholdPassword(
  anyCtx: Ctx,
  uuid: string,
  input: SystemPasswordReset
): Promise<SystemPasswordResetDone> {
  const ctx = await requireSystemAdmin(anyCtx);
  const tenant = await householdByUuid(uuid);
  validatePassword(input.new_password);
  const columns = ['id', 'email', 'first_name', 'language'];
  let targets: Target[];
  if (input.user_uuid) {
    const user = (await db('users').where({ uuid: input.user_uuid, tenant_id: tenant.id }).first(columns)) as
      | Target
      | undefined;
    if (!user) throw new NotFoundError('User not found');
    targets = [user];
  } else {
    targets = (await db('users')
      .where({ tenant_id: tenant.id, role: 'admin', is_active: true })
      .select(columns)) as Target[];
    if (!targets.length) throw new NotFoundError('No active admin found');
  }
  const hash = await hashPassword(input.new_password);
  const ids = targets.map((u) => u.id);
  await withTx(ctx, async (tx) => {
    await tx('users').whereIn('id', ids).update({ password_hash: hash });
    await tx('sessions').whereIn('user_id', ids).update({ is_active: false });
  });
  for (const user of targets) {
    if (!user.email) continue;
    const nb = user.language !== 'en';
    const text = nb
      ? `Hei ${user.first_name},\n\nSystemadministratoren har gitt deg et nytt passord i WhoareYou. Logg inn med det, og bytt det under Innstillinger → Sikkerhet.`
      : `Hi ${user.first_name},\n\nThe system administrator has given you a new password in WhoareYou. Sign in with it, and change it under Settings → Security.`;
    sendEmail({
      to: user.email,
      subject: nb ? 'WhoareYou – nytt passord' : 'WhoareYou – your password has been reset',
      text,
      html: text
        .split('\n\n')
        .map((p) => `<p>${p.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c] ?? c)}</p>`)
        .join(''),
      attachments: undefined
    }).catch(() => {});
  }
  return {
    message: `Password reset for ${targets.length} user(s)`,
    admins: targets.map((u) => u.email || u.first_name)
  };
}

/**
 * POST /api/system/tenants/:uuid/delete: the household and everything in it, for good. Your
 * own password confirms it; your home household and the one you are in cannot be deleted.
 */
export async function deleteHousehold(anyCtx: Ctx, uuid: string, input: SystemHouseholdDelete): Promise<void> {
  const ctx = await requireSystemAdmin(anyCtx);
  const me = (await db('users').where({ id: ctx.userId }).first('password_hash')) as
    | { password_hash: string | null }
    | undefined;
  if (!me?.password_hash || !(await checkPassword(input.admin_password, me.password_hash))) {
    // 400, not 401: a wrong password here is not a lost login.
    throw new ValidationError('Invalid password', { admin_password: 'Invalid password' });
  }
  const tenant = await householdByUuid(uuid);
  if ((await ownHouseholds(ctx)).has(tenant.id)) throw new AppError('Cannot delete your own tenant', 400);
  // The rest goes with the household (foreign keys); files under uploads stay, unreachable.
  // The security log stays, saying who and where in its details (migration 132).
  await withTx(ctx, async (tx) => {
    await keepWhoInAudit(tx, tenant.id);
    const homes = tx('users').where({ tenant_id: tenant.id }).select('id');
    await tx('sessions').whereIn('user_id', homes).del();
    await tx('users').where({ tenant_id: tenant.id }).del();
    await tx('tenants').where({ id: tenant.id }).del();
  });
}
