import { z } from 'zod';
import { Timestamp } from './common.ts';
import { PersonRef } from './contacts.ts';
import { HouseholdRole } from './permissions.ts';

// The household (v1 calls it the tenant): its name, the members with and without login,
// invitations, roles, trusted networks, the household's sessions, and the bin for people
// and posts. Admins only, except GET /api/auth/household. The routes are v1's; v1 and v2
// call the same services (domain/auth/household.ts and members.ts, domain/contacts, domain/posts).

/** An answer that only says it went well (v1's routes). */
export const Done = z.object({ message: z.string() });
export type Done = z.infer<typeof Done>;

/** PUT /api/auth/tenant */
export const HouseholdRename = z.object({ name: z.string().trim().min(1).max(255) });
export type HouseholdRename = z.infer<typeof HouseholdRename>;

/** A person with their photo (a thumbnail under /uploads). */
export const PersonWithPhoto = PersonRef.extend({ avatar: z.string().nullable() });
export type PersonWithPhoto = z.infer<typeof PersonWithPhoto>;

/**
 * An invitation by link that is not accepted yet (an accepted one is not shown). `expires_at`
 * null: the link does not expire.
 */
export const MemberInvitation = z.object({
  status: z.enum(['pending', 'expired', 'revoked']),
  expires_at: Timestamp.nullable(),
  sent_at: Timestamp.nullable()
});
export type MemberInvitation = z.infer<typeof MemberInvitation>;

/** One member in GET /api/auth/members. */
export const MemberAccount = z.object({
  uuid: z.string(),
  /** null: no login (a child). */
  email: z.string().nullable(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  /** Their role in this household (each household has its own). */
  role: HouseholdRole,
  /** Whether they can sign in. Members without login, and invited ones, are stored inactive. */
  is_active: z.boolean(),
  is_system_admin: z.boolean(),
  totp_enabled: z.boolean(),
  last_login_at: Timestamp.nullable(),
  created_at: Timestamp,
  /**
   * This is their home household, so they are changed here. Members whose home is another
   * household are listed, but changed there (v1's rule).
   */
  managed_here: z.boolean(),
  linked_contact_uuid: z.string().nullable(),
  linked_contact_first_name: z.string().nullable(),
  linked_contact_last_name: z.string().nullable(),
  /** The linked person's photo. */
  avatar: z.string().nullable(),
  /** For a member without a person: one with their e-mail, or else their exact name. */
  suggested_contact: PersonWithPhoto.optional(),
  /** Invited by link and not in yet. */
  invitation: MemberInvitation.nullable()
});
export type MemberAccount = z.infer<typeof MemberAccount>;

/** GET /api/auth/members (admins): everyone in the household, by first name. */
export const HouseholdMembers = z.object({ members: z.array(MemberAccount) });
export type HouseholdMembers = z.infer<typeof HouseholdMembers>;

/** How long an invitation link lasts: a number of days, or null for no expiry. */
export const InvitationLifetime = z.number().int().min(1).max(365).nullable();

/**
 * POST /api/auth/invite (admins). With login (the default) the e-mail is needed.
 * `by_link` (v2): they get an e-mail with a link where they choose their own password;
 * the link lasts `expires_in_days` (null: no expiry; 7 when left out), and the answer has
 * the link once, to share some other way. Without `by_link` (v1) the password is made when
 * it is left out; `send_email` sends it in a welcome e-mail, and the member must change it
 * at the first login. Without login (a child) only the name.
 * `contact_uuid`: a person who is already in the household becomes the member, instead of
 * a new person with the same name; the name is taken from the person when it is left out.
 */
export const HouseholdInvite = z
  .object({
    first_name: z.string().trim().max(100).optional(),
    last_name: z.string().trim().max(100).optional(),
    login_enabled: z.boolean().optional(),
    email: z.string().trim().max(255).nullish(),
    password: z.string().trim().max(200).nullish(),
    role: HouseholdRole.optional(),
    send_email: z.boolean().optional(),
    language: z.enum(['nb', 'en']).optional(),
    contact_uuid: z.string().trim().min(1).max(36).optional(),
    by_link: z.boolean().optional(),
    expires_in_days: InvitationLifetime.optional()
  })
  .superRefine((input, issues) => {
    if (input.contact_uuid) return;
    if (!input.first_name) issues.addIssue({ code: 'custom', path: ['first_name'], message: 'first_name is required' });
    if (!input.last_name) issues.addIssue({ code: 'custom', path: ['last_name'], message: 'last_name is required' });
  });
export type HouseholdInvite = z.input<typeof HouseholdInvite>;

export const HouseholdInvited = z.object({
  member: z.object({
    uuid: z.string(),
    email: z.string().nullable(),
    first_name: z.string(),
    last_name: z.string(),
    role: HouseholdRole,
    is_active: z.boolean()
  }),
  /** Invited by link: the link, shown this once. */
  invite_link: z.string().optional(),
  /** Invited by link: whether the e-mail with it went out. */
  email_sent: z.boolean().optional()
});
export type HouseholdInvited = z.infer<typeof HouseholdInvited>;

/** POST /api/auth/members/:uuid/invitation (admins): a new link (the old one stops working). */
export const InvitationResend = z.object({
  expires_in_days: InvitationLifetime.optional(),
  language: z.enum(['nb', 'en']).optional()
});
export type InvitationResend = z.input<typeof InvitationResend>;

export const InvitationSent = z.object({
  /** Shown this once. */
  invite_link: z.string(),
  email_sent: z.boolean(),
  expires_at: Timestamp.nullable()
});
export type InvitationSent = z.infer<typeof InvitationSent>;

/** POST /api/auth/invitation (no login): what the link is for. Unknown links are 404. */
export const InvitationLookup = z.object({ token: z.string().trim().min(1).max(200) });
export type InvitationLookup = z.infer<typeof InvitationLookup>;

export const InvitationInfo = z.object({
  status: z.enum(['pending', 'expired', 'revoked', 'accepted']),
  household: z.string(),
  /** Only while it can be accepted. */
  email: z.string().nullable(),
  first_name: z.string().nullable(),
  expires_at: Timestamp.nullable()
});
export type InvitationInfo = z.infer<typeof InvitationInfo>;

/**
 * POST /api/auth/invitation/accept (no login): they choose a password and are signed in,
 * as after a login. Refused (409) when the link has expired, was withdrawn or was used.
 */
export const InvitationAccept = z.object({
  token: z.string().trim().min(1).max(200),
  password: z.string().max(200)
});
export type InvitationAccept = z.infer<typeof InvitationAccept>;

/**
 * PUT /api/auth/members/:uuid (admins): only what is sent changes. Nobody deactivates
 * themselves, and the only admin cannot step down. A new password signs the member out
 * everywhere and tells them by e-mail; turning off two-factor needs the admin's password, and
 * so does an admin's own new e-mail or password.
 */
export const HouseholdMemberPatch = z.object({
  first_name: z.string().trim().min(1).max(100).optional(),
  last_name: z.string().trim().min(1).max(100).optional(),
  /** Empty: no login by e-mail. */
  email: z
    .string()
    .trim()
    .max(255)
    .nullish()
    .transform((v) => (v ? v : v === undefined ? undefined : null)),
  /** Empty: unchanged. */
  password: z.string().max(200).optional(),
  role: HouseholdRole.optional(),
  is_active: z.boolean().optional(),
  /** Empty: not linked to anyone. */
  linked_contact_uuid: z
    .string()
    .trim()
    .max(36)
    .nullish()
    .transform((v) => (v ? v : v === undefined ? undefined : null)),
  reset_2fa: z.boolean().optional(),
  admin_password: z.string().max(200).optional()
});
export type HouseholdMemberPatch = z.input<typeof HouseholdMemberPatch>;
export type HouseholdMemberChanges = z.output<typeof HouseholdMemberPatch>;

/** GET /api/auth/tenant/security (admins) */
export const HouseholdSecurity = z.object({
  /** Comma-separated IPv4 addresses and ranges (CIDR). Members there sign in without a second step. */
  trusted_ip_ranges: z.string()
});
export type HouseholdSecurity = z.infer<typeof HouseholdSecurity>;

/** PUT /api/auth/tenant/security (admins). Each address or range is checked. */
export const HouseholdSecurityPatch = z.object({
  trusted_ip_ranges: z.string().max(2000).nullish(),
  /** The family portal for this household (Innstillinger → Gjesteportal, docs/portal.md). */
  portal_enabled: z.boolean().optional()
});
export type HouseholdSecurityPatch = z.infer<typeof HouseholdSecurityPatch>;

/** One signed-in device of someone in the household. */
export const HouseholdSession = z.object({
  uuid: z.string(),
  device_label: z.string().nullable(),
  ip_address: z.string().nullable(),
  last_activity_at: Timestamp.nullable(),
  created_at: Timestamp,
  is_current: z.boolean(),
  country_code: z.string().nullable(),
  user: z.object({
    first_name: z.string(),
    last_name: z.string().nullable(),
    email: z.string().nullable(),
    avatar: z.string().nullable(),
    contact_uuid: z.string().nullable()
  })
});
export type HouseholdSession = z.infer<typeof HouseholdSession>;

/** GET /api/auth/tenant-sessions (admins): the newest activity first. */
export const HouseholdSessions = z.object({ sessions: z.array(HouseholdSession) });
export type HouseholdSessions = z.infer<typeof HouseholdSessions>;

/**
 * DELETE /api/auth/tenant-sessions (the household's admins) and DELETE /api/system/sessions
 * (system admins): «Logg ut alle». How many members' sessions and portal guests' sessions
 * were ended; the caller's own session is not among them.
 */
export const SessionsEnded = z.object({
  sessions: z.number().int(),
  guests: z.number().int()
});
export type SessionsEnded = z.infer<typeof SessionsEnded>;

/** A person in the bin. */
export const TrashedContact = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  deleted_at: Timestamp,
  avatar: z.string().nullable()
});
export type TrashedContact = z.infer<typeof TrashedContact>;

/** GET /api/contacts/tools/trash: people in the bin the caller may see, the newest first. */
export const TrashedContacts = z.object({ contacts: z.array(TrashedContact) });
export type TrashedContacts = z.infer<typeof TrashedContacts>;

/** A post in the bin. */
export const TrashedPost = z.object({
  uuid: z.string(),
  body: z.string().nullable(),
  post_date: Timestamp,
  deleted_at: Timestamp,
  media_count: z.coerce.number().int()
});
export type TrashedPost = z.infer<typeof TrashedPost>;

/** GET /api/posts/trash: posts in the bin the caller may see, the newest first. */
export const TrashedPosts = z.object({ posts: z.array(TrashedPost) });
export type TrashedPosts = z.infer<typeof TrashedPosts>;
