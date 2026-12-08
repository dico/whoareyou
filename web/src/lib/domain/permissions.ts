// What the signed-in user may do in the active household: their role's permissions from
// /auth/me (shared/contracts/src/permissions.ts). Screens hide or grey out what they cannot
// do; the server checks it all again (domain/auth/permissions.ts, can).
import {
  ACTION_SCOPES,
  PERMISSION_ACTIONS,
  type AdjustableRole,
  type HouseholdRole,
  type PermissionAction,
  type Permissions,
  type PermissionScope
} from '#contracts';
import { t, type MessageKey } from '#lib/i18n/i18n.svelte.ts';

/**
 * Whether the user may do `action`. `mine`: whether the row is theirs (created_by), for
 * «egne»; left out when asking in general, where «egne» counts (the row decides later).
 * Until /auth/me has answered, nothing is allowed.
 */
export function allowed(
  permissions: Permissions | undefined,
  action: PermissionAction,
  mine?: boolean
): boolean {
  const scope = permissions?.[action] ?? 'none';
  if (scope === 'all') return true;
  if (scope === 'none') return false;
  return mine !== false;
}

/** The reason on a greyed-out action or a locked cell. */
export function deniedText(): string {
  return t('permissions.denied');
}

export const ROLE_LABEL: Readonly<Record<HouseholdRole, MessageKey>> = {
  admin: 'household.roleAdmin',
  member: 'household.roleMember',
  limited: 'household.roleLimited'
};

export function roleText(role: HouseholdRole): string {
  return t(ROLE_LABEL[role]);
}

/** The roles for a member's role picker: the usual one first. */
export function roleOptions(): { value: HouseholdRole; label: string }[] {
  return (['member', 'limited', 'admin'] as const).map((role) => ({
    value: role,
    label: roleText(role)
  }));
}

/** The adjustable roles, in the order of the matrix. */
export const ADJUSTABLE_ROLES: readonly AdjustableRole[] = ['member', 'limited'];

const SCOPE_LABEL: Readonly<Record<PermissionScope, MessageKey>> = {
  all: 'permissions.scope.all',
  own: 'permissions.scope.own',
  none: 'permissions.scope.none'
};

export function scopeText(scope: PermissionScope): string {
  return t(SCOPE_LABEL[scope]);
}

/** The choices for one action: «egne» only where the rows say who made them. */
export function scopeOptions(
  action: PermissionAction
): { value: PermissionScope; label: string }[] {
  return ACTION_SCOPES[action].map((scope) => ({ value: scope, label: scopeText(scope) }));
}

const ACTION_TEXT: Readonly<Record<PermissionAction, { label: MessageKey; hint: MessageKey }>> = {
  'contacts.create': {
    label: 'permissions.actions.contactsCreate',
    hint: 'permissions.hints.contactsCreate'
  },
  'contacts.edit': {
    label: 'permissions.actions.contactsEdit',
    hint: 'permissions.hints.contactsEdit'
  },
  'contacts.delete': {
    label: 'permissions.actions.contactsDelete',
    hint: 'permissions.hints.contactsDelete'
  },
  'posts.delete': {
    label: 'permissions.actions.postsDelete',
    hint: 'permissions.hints.postsDelete'
  },
  'gifts.delete': {
    label: 'permissions.actions.giftsDelete',
    hint: 'permissions.hints.giftsDelete'
  },
  'groups.delete': {
    label: 'permissions.actions.groupsDelete',
    hint: 'permissions.hints.groupsDelete'
  },
  'labels.manage': {
    label: 'permissions.actions.labelsManage',
    hint: 'permissions.hints.labelsManage'
  },
  'circles.manage': {
    label: 'permissions.actions.circlesManage',
    hint: 'permissions.hints.circlesManage'
  },
  export: { label: 'permissions.actions.export', hint: 'permissions.hints.export' },
  cleanup: { label: 'permissions.actions.cleanup', hint: 'permissions.hints.cleanup' }
};

/** Each action with its name and a line about it, in the matrix's order. */
export function actionRows(): { action: PermissionAction; label: string; hint: string }[] {
  return PERMISSION_ACTIONS.map((action) => ({
    action,
    label: t(ACTION_TEXT[action].label),
    hint: t(ACTION_TEXT[action].hint)
  }));
}
