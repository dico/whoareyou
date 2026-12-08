import { z } from 'zod';

// Roles and permissions per household (RBAC). Each household is on its own: a role in one
// household, or being a system admin, gives nothing in another. The role is per membership
// (domain/auth/household.ts, roleIn); what a member or a limited member may do is a small
// fixed set of actions, each with a scope, that the household's admins can change
// (Innstillinger → Husstand og medlemmer → Roller og tilgang). The backend checks every
// action (domain/auth/permissions.ts, can); v2 reads the user's own in GET /api/auth/me to
// hide or grey out what they cannot do.

/** Administrator, Medlem and Begrenset (for example for children). */
export const HouseholdRole = z.enum(['admin', 'member', 'limited']);
export type HouseholdRole = z.infer<typeof HouseholdRole>;

/** The roles whose permissions admins can change. Admins may always do everything. */
export const AdjustableRole = z.enum(['member', 'limited']);
export type AdjustableRole = z.infer<typeof AdjustableRole>;

/** «alle», «egne» (what the user made: the row's created_by) or «ingen». */
export const PermissionScope = z.enum(['all', 'own', 'none']);
export type PermissionScope = z.infer<typeof PermissionScope>;

/**
 * What a role may do, by action. Members and household settings (members, roles,
 * invitations, trusted networks, sessions, AI access, import, the family portal) are
 * always for admins only and are not here.
 */
export const Permissions = z.object({
  /** Add people. */
  'contacts.create': PermissionScope,
  /**
   * Change a person: name, dates, contact fields, photos and addresses. Relationships too, but
   * looser (domain/relationships/service.ts): any scope but «ingen» may relate two people the
   * user can see, and «egne» changes or removes the relationships the user added.
   */
  'contacts.edit': PermissionScope,
  /** Delete a person (to the bin). */
  'contacts.delete': PermissionScope,
  /** Delete posts. «egne»: only the ones they wrote. */
  'posts.delete': PermissionScope,
  /** Delete gifts, occasions, products, wishes and product links. */
  'gifts.delete': PermissionScope,
  /** Delete groups. */
  'groups.delete': PermissionScope,
  /** Make, change and delete labels, and put people on them. */
  'labels.manage': PermissionScope,
  /** Make, change and delete circles (who sees a post). */
  'circles.manage': PermissionScope,
  /**
   * Export the household's data and backups: admins only, always (the backup has every
   * member's private and circle posts). In the list so screens can ask, but not in the
   * matrix: no role can be given it, and a stored grant from before is ignored.
   */
  export: PermissionScope,
  /** Clean-up: the bin (restore, delete for good), duplicates and merging people. */
  cleanup: PermissionScope
});
export type Permissions = z.infer<typeof Permissions>;
export type PermissionAction = keyof Permissions;

/** The actions admins can give other roles (the matrix): every action but export. */
export const PermissionAction = z.enum([
  'contacts.create',
  'contacts.edit',
  'contacts.delete',
  'posts.delete',
  'gifts.delete',
  'groups.delete',
  'labels.manage',
  'circles.manage',
  'cleanup'
] as const satisfies readonly PermissionAction[]);
export type MatrixAction = z.infer<typeof PermissionAction>;

/** Every action in the matrix, in the order it shows them. */
export const PERMISSION_ACTIONS: readonly MatrixAction[] = PermissionAction.options;

const ALL_OWN_NONE = ['all', 'own', 'none'] as const;
const ALL_NONE = ['all', 'none'] as const;
const ADMINS_ONLY = ['none'] as const;

/**
 * The scopes each action can have. «egne» only where the rows record who made them
 * (created_by): contacts, posts, gift orders, occasions, products, wishes and product links,
 * and groups, labels and circles since migration 097 (older ones have no maker and are
 * nobody's own). Adding and clean-up are all or nothing. Export is for admins only, so other
 * roles can only have «ingen».
 */
export const ACTION_SCOPES: Readonly<Record<PermissionAction, readonly PermissionScope[]>> = {
  'contacts.create': ALL_NONE,
  'contacts.edit': ALL_OWN_NONE,
  'contacts.delete': ALL_OWN_NONE,
  'posts.delete': ALL_OWN_NONE,
  'gifts.delete': ALL_OWN_NONE,
  'groups.delete': ALL_OWN_NONE,
  'labels.manage': ALL_OWN_NONE,
  'circles.manage': ALL_OWN_NONE,
  export: ADMINS_ONLY,
  cleanup: ALL_NONE
};

/** Admins: everything, always. */
export const ADMIN_PERMISSIONS: Permissions = {
  'contacts.create': 'all',
  'contacts.edit': 'all',
  'contacts.delete': 'all',
  'posts.delete': 'all',
  'gifts.delete': 'all',
  'groups.delete': 'all',
  'labels.manage': 'all',
  'circles.manage': 'all',
  export: 'all',
  cleanup: 'all'
};

/** Nobody in the household (or a portal guest): nothing. */
export const NO_PERMISSIONS: Permissions = {
  'contacts.create': 'none',
  'contacts.edit': 'none',
  'contacts.delete': 'none',
  'posts.delete': 'none',
  'gifts.delete': 'none',
  'groups.delete': 'none',
  'labels.manage': 'none',
  'circles.manage': 'none',
  export: 'none',
  cleanup: 'none'
};

/**
 * What a household has when its admins have changed nothing. Members keep what they could
 * do before roles came: everything with people, posts, gifts, groups and labels, but not
 * what was for admins (circles, export, clean-up). Limited members add and change, but
 * delete only their own, and do none of the rest.
 */
export const DEFAULT_PERMISSIONS: Readonly<Record<AdjustableRole, Permissions>> = {
  member: {
    'contacts.create': 'all',
    'contacts.edit': 'all',
    'contacts.delete': 'all',
    'posts.delete': 'all',
    'gifts.delete': 'all',
    'groups.delete': 'all',
    'labels.manage': 'all',
    'circles.manage': 'none',
    export: 'none',
    cleanup: 'none'
  },
  limited: {
    'contacts.create': 'all',
    'contacts.edit': 'all',
    'contacts.delete': 'own',
    'posts.delete': 'own',
    'gifts.delete': 'own',
    'groups.delete': 'none',
    'labels.manage': 'none',
    'circles.manage': 'none',
    export: 'none',
    cleanup: 'none'
  }
};

/** GET /api/auth/permissions (admins): what each adjustable role may do in this household. */
export const HouseholdPermissions = z.object({
  roles: z.object({ member: Permissions, limited: Permissions })
});
export type HouseholdPermissions = z.infer<typeof HouseholdPermissions>;

/**
 * PUT /api/auth/permissions (admins): one cell of the matrix. The scope must be one the
 * action can have (ACTION_SCOPES); 400 otherwise.
 */
export const PermissionChange = z.object({
  role: AdjustableRole,
  action: PermissionAction,
  scope: PermissionScope
});
export type PermissionChange = z.infer<typeof PermissionChange>;
