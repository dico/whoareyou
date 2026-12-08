// Roles and permissions per household (RBAC; shared/contracts/src/permissions.ts). One
// question, asked by every service and route guard that does a listed action:
// can(ctx, 'contacts.delete', row). The role is the one in the active household (roleIn),
// and what members and limited members may do is the household's own matrix
// (household_permissions), or the defaults when its admins have changed nothing. Admins may
// always do everything; being a system admin gives nothing in a household.
//
// «egne» (own) means the row's created_by is the caller. Only actions whose rows record it
// can have that scope (ACTION_SCOPES); a row without created_by is never «egne».
//
// The only code that writes household_permissions (domain/ownership.ts). Changes reach the
// household through 'household.changed', which refreshes /auth/me on every screen.
import { db } from '../../db.js';
import {
  ACTION_SCOPES,
  ADMIN_PERMISSIONS,
  DEFAULT_PERMISSIONS,
  NO_PERMISSIONS,
  type AdjustableRole,
  type HouseholdPermissions,
  type PermissionAction,
  type PermissionChange,
  type Permissions,
  type PermissionScope
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { ForbiddenError, ValidationError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { requireAdmin, roleIn } from './household.ts';

type Row = { role: AdjustableRole; action: string; scope: PermissionScope };

/** A role's permissions in one household: the defaults, with the admins' changes on top. */
function merge(role: AdjustableRole, rows: readonly Row[]): Permissions {
  const out: Permissions = { ...DEFAULT_PERMISSIONS[role] };
  for (const row of rows) {
    if (row.role !== role) continue;
    const action = row.action as PermissionAction;
    // An action or scope that is no longer offered falls back to the default.
    if (ACTION_SCOPES[action]?.includes(row.scope)) out[action] = row.scope;
  }
  return out;
}

async function rowsOf(tenantId: number): Promise<Row[]> {
  return (await db('household_permissions').where({ tenant_id: tenantId }).select('role', 'action', 'scope')) as Row[];
}

/** One lookup per request: a service may ask many times (emptying the bin, say). */
const perCtx = new WeakMap<Ctx, Promise<Permissions>>();

/**
 * What the caller may do in the active household. Timed jobs and other work no person
 * started may do everything; portal guests and anyone not in the household, nothing (guests
 * have their own doors in the services).
 */
export function permissionsOf(ctx: Ctx): Promise<Permissions> {
  let known = perCtx.get(ctx);
  if (!known) {
    known = load(ctx);
    perCtx.set(ctx, known);
    // A failed lookup is not remembered.
    known.catch(() => perCtx.delete(ctx));
  }
  return known;
}

async function load(ctx: Ctx): Promise<Permissions> {
  if (ctx.actor === 'system') return ADMIN_PERMISSIONS;
  if (ctx.userId === null || (ctx.actor !== 'user' && ctx.actor !== 'apiToken')) return NO_PERMISSIONS;
  const role = await roleIn(ctx.userId, ctx.tenantId);
  if (role === null) return NO_PERMISSIONS;
  if (role === 'admin') return ADMIN_PERMISSIONS;
  return merge(role, await rowsOf(ctx.tenantId));
}

/** The row an action is about: who made it (null or missing: nobody knows). */
export type Owned = { readonly created_by?: number | null } | null | undefined;

/**
 * Whether the caller may do `action`, on `resource` when it is about one row. With «egne»
 * the row must be theirs; without a row (asking in general) «egne» counts as allowed, so a
 * screen can offer the action and the row decides.
 */
export async function can(ctx: Ctx, action: PermissionAction, resource?: Owned): Promise<boolean> {
  const scope = (await permissionsOf(ctx))[action];
  if (scope === 'all') return true;
  if (scope === 'none') return false;
  if (resource === undefined) return true;
  return resource !== null && resource.created_by != null && resource.created_by === ctx.userId;
}

/** can(), or 403 (code 'forbidden'). */
export async function requirePermission(ctx: Ctx, action: PermissionAction, resource?: Owned): Promise<void> {
  if (!(await can(ctx, action, resource))) throw new ForbiddenError(`No access: ${action}`);
}

/** GET /api/auth/permissions (admins) */
export async function householdPermissions(anyCtx: Ctx): Promise<HouseholdPermissions> {
  const ctx = await requireAdmin(anyCtx);
  const rows = await rowsOf(ctx.tenantId);
  return { roles: { member: merge('member', rows), limited: merge('limited', rows) } };
}

/**
 * PUT /api/auth/permissions (admins): one cell. A scope equal to the default removes the
 * household's own row, so a household that changed nothing follows the defaults.
 */
export async function setPermission(anyCtx: Ctx, change: PermissionChange): Promise<void> {
  const ctx = await requireAdmin(anyCtx);
  const allowed = ACTION_SCOPES[change.action];
  if (!allowed.includes(change.scope)) {
    const message = `${change.action} can be ${allowed.join(', ')}`;
    throw new ValidationError(message, { scope: message });
  }
  await withTx(ctx, async (tx, emit) => {
    const where = { tenant_id: ctx.tenantId, role: change.role, action: change.action };
    await tx('household_permissions').where(where).del();
    if (DEFAULT_PERMISSIONS[change.role][change.action] !== change.scope) {
      await tx('household_permissions').insert({ ...where, scope: change.scope, updated_by: ctx.userId });
    }
    emit('household.changed', {});
  });
}

/** DELETE /api/auth/permissions (admins): back to the defaults. */
export async function resetPermissions(anyCtx: Ctx): Promise<void> {
  const ctx = await requireAdmin(anyCtx);
  await withTx(ctx, async (tx, emit) => {
    await tx('household_permissions').where({ tenant_id: ctx.tenantId }).del();
    emit('household.changed', {});
  });
}
