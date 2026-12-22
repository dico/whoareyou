// The household (v1 calls it the tenant) as its admins see it: the name, the trusted
// networks and the household's signed-in devices. Who is in it is members.ts. The only
// code that writes these (domain/ownership.ts: tenants, sessions); v1's routes in
// routes/auth.js call it. Changes reach the whole household through 'household.changed',
// and a member whose session an admin ended through 'account.changed'.
import net from 'node:net';
import { db } from '../../db.js';
import type {
  HouseholdRename,
  HouseholdRole,
  HouseholdSecurity,
  HouseholdSecurityPatch,
  HouseholdSession,
  HouseholdSessions
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, ForbiddenError, NotFoundError, ValidationError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { getCountryForIp } from '../../services/geolocation.js';
import { requireUser, type UserCtx } from './account.ts';

/**
 * The user's role in a household. Each household has its own: in their home household it
 * is users.role (as in v1, which reads it there), in any other the membership's
 * (tenant_members.role). null: not in the household.
 */
export async function roleIn(userId: number, tenantId: number): Promise<HouseholdRole | null> {
  const user = (await db('users').where({ id: userId }).first('role', 'tenant_id')) as
    | { role: HouseholdRole; tenant_id: number }
    | undefined;
  if (!user) return null;
  if (user.tenant_id === tenantId) return user.role;
  const membership = (await db('tenant_members').where({ user_id: userId, tenant_id: tenantId }).first('role')) as
    | { role: HouseholdRole | null }
    | undefined;
  return membership ? (membership.role ?? 'member') : null;
}

/**
 * An admin of this household, signed in with a session (never an API token): the role in
 * this household (roleIn). Households are watertight: being an admin in another household,
 * or a system admin, gives nothing here. System administration (/api/system) is its own.
 */
export async function requireAdmin(anyCtx: Ctx): Promise<UserCtx> {
  const ctx = requireUser(anyCtx);
  if ((await roleIn(ctx.userId, ctx.tenantId)) !== 'admin') throw new ForbiddenError('Admin access required');
  return ctx;
}

/** PUT /api/auth/tenant */
export async function renameHousehold(anyCtx: Ctx, input: HouseholdRename): Promise<void> {
  const ctx = await requireAdmin(anyCtx);
  await withTx(ctx, async (tx, emit) => {
    await tx('tenants').where({ id: ctx.tenantId }).update({ name: input.name });
    emit('household.changed', {});
  });
}

/** GET /api/auth/tenant/security */
export async function householdSecurity(anyCtx: Ctx): Promise<HouseholdSecurity> {
  const ctx = await requireAdmin(anyCtx);
  const row = (await db('tenants').where({ id: ctx.tenantId }).first('trusted_ip_ranges')) as
    | { trusted_ip_ranges: string | null }
    | undefined;
  return { trusted_ip_ranges: row?.trusted_ip_ranges || '' };
}

/**
 * Trusted networks, comma-separated: IPv4 addresses, IPv4 ranges (CIDR) and single IPv6
 * addresses, which is what utils/ip.js can match. An IPv6 range is refused: it cannot be
 * matched there, and would count every IPv6 address as trusted. The system's IP whitelist
 * (system-settings.ts) is read the same way, so it is checked here too (`field`).
 */
export function checkTrustedRanges(value: string, field = 'trusted_ip_ranges'): string {
  const entries = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  for (const entry of entries) {
    const [address = '', bits, extra] = entry.split('/');
    const ok =
      extra === undefined &&
      (bits === undefined
        ? net.isIPv4(address) || net.isIPv6(address)
        : net.isIPv4(address) && /^\d{1,2}$/.test(bits) && Number(bits) <= 32);
    if (!ok) {
      const message = `Not an IP address or IPv4 range: ${entry}`;
      throw new ValidationError(message, { [field]: message });
    }
  }
  return value.trim();
}

/** PUT /api/auth/tenant/security: trusted networks, and the family portal (v1). */
export async function saveHouseholdSecurity(anyCtx: Ctx, input: HouseholdSecurityPatch): Promise<void> {
  const ctx = await requireAdmin(anyCtx);
  const changes: Record<string, unknown> = {};
  if (input.trusted_ip_ranges !== undefined) {
    changes.trusted_ip_ranges = input.trusted_ip_ranges ? checkTrustedRanges(input.trusted_ip_ranges) || null : null;
  }
  if (input.portal_enabled !== undefined) changes.portal_enabled = input.portal_enabled;
  if (!Object.keys(changes).length) return;
  await withTx(ctx, async (tx, emit) => {
    await tx('tenants').where({ id: ctx.tenantId }).update(changes);
    emit('household.changed', {});
  });
}

type SessionRow = {
  uuid: string;
  device_label: string | null;
  ip_address: string | null;
  last_activity_at: Date | string | null;
  created_at: Date | string;
  first_name: string;
  last_name: string | null;
  email: string | null;
  contact_uuid: string | null;
  contact_first: string | null;
  contact_last: string | null;
  avatar: string | null;
};

const iso = (d: Date | string) => new Date(d).toISOString();

/** Who is in the household: its members, and the users whose home it is. */
export async function householdUserIds(tenantId: number): Promise<number[]> {
  const members = (await db('tenant_members').where({ tenant_id: tenantId }).select('user_id')) as {
    user_id: number;
  }[];
  const homes = (await db('users').where({ tenant_id: tenantId }).select('id')) as { id: number }[];
  return [...new Set([...members.map((m) => m.user_id), ...homes.map((u) => u.id)])];
}

/**
 * GET /api/auth/tenant-sessions: every active session of the household's members (and of
 * users whose home it is), the newest activity first. `currentSessionId` marks this device.
 */
export async function householdSessions(anyCtx: Ctx, currentSessionId: string | null): Promise<HouseholdSessions> {
  const ctx = await requireAdmin(anyCtx);
  const userIds = await householdUserIds(ctx.tenantId);

  const rows = (await db('sessions')
    .whereIn('sessions.user_id', userIds)
    .where({ 'sessions.is_active': true })
    .where('sessions.expires_at', '>', db.fn.now())
    .join('users', 'sessions.user_id', 'users.id')
    .leftJoin('tenant_members as tm', function () {
      this.on('users.id', 'tm.user_id').andOn('tm.tenant_id', '=', db.raw('?', [ctx.tenantId]));
    })
    .leftJoin('contacts as lc', 'tm.linked_contact_id', 'lc.id')
    .select(
      'sessions.uuid',
      'sessions.device_label',
      'sessions.ip_address',
      'sessions.last_activity_at',
      'sessions.created_at',
      'users.first_name',
      'users.last_name',
      'users.email',
      'lc.uuid as contact_uuid',
      'lc.first_name as contact_first',
      'lc.last_name as contact_last',
      db.raw(
        '(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = lc.id AND cp.is_primary = true LIMIT 1) as avatar'
      )
    )
    .orderBy('sessions.last_activity_at', 'desc')) as SessionRow[];

  const sessions = await Promise.all(
    rows.map(async (s): Promise<HouseholdSession> => {
      let country_code: string | null = null;
      if (s.ip_address) {
        try {
          const cc = (await getCountryForIp(s.ip_address)) as string | null;
          if (cc && cc.length === 2) country_code = cc;
        } catch {
          // No country without geolocation.
        }
      }
      return {
        uuid: s.uuid,
        device_label: s.device_label,
        ip_address: s.ip_address,
        last_activity_at: s.last_activity_at === null ? null : iso(s.last_activity_at),
        created_at: iso(s.created_at),
        is_current: s.uuid === currentSessionId,
        country_code,
        user: {
          first_name: s.contact_first || s.first_name,
          last_name: s.contact_last || s.last_name,
          email: s.email,
          avatar: s.avatar,
          contact_uuid: s.contact_uuid
        }
      };
    })
  );
  return { sessions };
}

/**
 * DELETE /api/auth/tenant-sessions/:uuid: signs a member of this household out of one
 * device. Not your own current session (use «Logg ut»). Returns whose session it was.
 */
export async function endHouseholdSession(
  anyCtx: Ctx,
  uuid: string,
  currentSessionId: string | null
): Promise<{ userId: number }> {
  const ctx = await requireAdmin(anyCtx);
  // Only a session of someone in this household: an admin elsewhere cannot end it.
  const session = (await db('sessions')
    .join('tenant_members', 'sessions.user_id', 'tenant_members.user_id')
    .where('sessions.uuid', uuid)
    .where('sessions.is_active', true)
    .where('tenant_members.tenant_id', ctx.tenantId)
    .first('sessions.uuid', 'sessions.user_id')) as { uuid: string; user_id: number } | undefined;
  if (!session) throw new NotFoundError('Session not found');
  if (uuid === currentSessionId) throw new AppError('Cannot revoke your current session', 400);

  await withTx(ctx, async (tx, emit) => {
    await tx('sessions').where({ uuid }).update({ is_active: false });
    emit('household.changed', {});
    emit('account.changed', { userId: session.user_id });
  });
  return { userId: session.user_id };
}
