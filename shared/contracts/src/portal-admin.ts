// The family portal as the household's admins run it (/api/portal-admin, admins only):
// guests and the people each may see, share links, and the devices guests are signed in on.
// The guests' own API is in portal.ts (docs/portal.md).
import { z } from 'zod';
import { Timestamp } from './common.ts';
import { PortalRights } from './portal.ts';

/** A person a guest is linked to or may see. */
export const PortalAdminPerson = z.object({
  uuid: z.string(),
  name: z.string(),
  avatar: z.string().nullable()
});
export type PortalAdminPerson = z.infer<typeof PortalAdminPerson>;

/** Who a link or a device belongs to. */
export const PortalAdminGuestRef = z.object({
  uuid: z.string(),
  name: z.string()
});
export type PortalAdminGuestRef = z.infer<typeof PortalAdminGuestRef>;

/** GET /api/portal-admin/settings: whether guests get in. */
export const PortalAdminSettings = z.object({
  /** The household's own switch (tenants.portal_enabled, set through PUT /api/auth/tenant/security). */
  enabled: z.boolean(),
  /** The portal is on in code and for the system (PORTAL_ENABLED, system_settings.portal_enabled). */
  available: z.boolean()
});
export type PortalAdminSettings = z.infer<typeof PortalAdminSettings>;

export const PortalAdminGuest = z.object({
  uuid: z.string(),
  display_name: z.string(),
  email: z.string().nullable(),
  /** Signs in with e-mail and password; without one, only through a share link. */
  has_password: z.boolean(),
  /** Made by a share link that was for people, not for a guest (named after the link). */
  from_link: z.boolean(),
  is_active: z.boolean(),
  notifications_enabled: z.boolean(),
  last_login_at: Timestamp.nullable(),
  created_at: Timestamp,
  /** The guest as a person in the family (their own profile). */
  linked_contact: PortalAdminPerson.nullable(),
  /** The people whose shared posts the guest sees. */
  contacts: z.array(PortalAdminPerson),
  /** Devices signed in now. */
  active_sessions: z.number().int(),
  /** What the guest may do («Hva kan gjesten gjøre»), as the admin set it. */
  rights: PortalRights
});
export type PortalAdminGuest = z.infer<typeof PortalAdminGuest>;

export const PortalAdminGuests = z.object({
  guests: z.array(PortalAdminGuest)
});
export type PortalAdminGuests = z.infer<typeof PortalAdminGuests>;

const uuids = z.array(z.string().max(36)).max(500);
const nullableUuid = z
  .string()
  .trim()
  .max(36)
  .nullish()
  .transform((v) => (v ? v : v === undefined ? undefined : null));
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .nullish()
  .transform((v) => (v ? v : v === undefined ? undefined : null))
  .refine((v) => !v || z.email().safeParse(v).success, 'Not an e-mail address');
/** Long enough to be worth something; the guest's own (no rules beyond length). */
const password = z.string().min(8).max(200);

/** POST /api/portal-admin/guests. A password needs an e-mail to sign in with. */
export const PortalAdminGuestInput = z
  .object({
    display_name: z.string().trim().min(1).max(100),
    email,
    password: password.optional(),
    linked_contact_uuid: nullableUuid,
    contact_uuids: uuids.default([]),
    /** Left out: the defaults (posts and comments on, the rest off). */
    rights: PortalRights.partial().optional()
  })
  .refine((v) => !v.password || v.email, {
    path: ['email'],
    message: 'An e-mail is needed to sign in with a password'
  });
export type PortalAdminGuestInput = z.input<typeof PortalAdminGuestInput>;
export type PortalAdminGuestNew = z.output<typeof PortalAdminGuestInput>;

/** PUT /api/portal-admin/guests/:uuid: only what is sent changes. `password` sets a new one. */
export const PortalAdminGuestPatch = z.object({
  display_name: z.string().trim().min(1).max(100).optional(),
  email,
  password: password.optional(),
  linked_contact_uuid: nullableUuid,
  contact_uuids: uuids.optional(),
  is_active: z.boolean().optional(),
  notifications_enabled: z.boolean().optional(),
  /** Only the rights sent change. */
  rights: PortalRights.partial().optional()
});
export type PortalAdminGuestPatch = z.input<typeof PortalAdminGuestPatch>;
export type PortalAdminGuestChanges = z.output<typeof PortalAdminGuestPatch>;

/** PUT /api/portal-admin/guests/:uuid/contacts */
export const PortalAdminGuestContacts = z.object({ contact_uuids: uuids });
export type PortalAdminGuestContacts = z.infer<typeof PortalAdminGuestContacts>;

/** The answer to a new guest. */
export const PortalAdminGuestCreated = z.object({ uuid: z.string() });
export type PortalAdminGuestCreated = z.infer<typeof PortalAdminGuestCreated>;

export const PortalAdminLink = z.object({
  uuid: z.string(),
  label: z.string().nullable(),
  /** Never expires when null. */
  expires_at: Timestamp.nullable(),
  last_used_at: Timestamp.nullable(),
  created_at: Timestamp,
  /** The guest it signs in as: the one it was made for, or the guest its first use made. */
  guest: PortalAdminGuestRef.nullable(),
  /** The people it shows: the guest's, or those chosen for the link. */
  contacts: z.array(PortalAdminPerson)
});
export type PortalAdminLink = z.infer<typeof PortalAdminLink>;

/** GET /api/portal-admin/links: links not revoked, newest first (expired ones too). */
export const PortalAdminLinks = z.object({ links: z.array(PortalAdminLink) });
export type PortalAdminLinks = z.infer<typeof PortalAdminLinks>;

/** POST /api/portal-admin/links: for a guest, or for chosen people. No expiry: never. */
export const PortalAdminLinkInput = z
  .object({
    label: z
      .string()
      .trim()
      .max(255)
      .nullish()
      .transform((v) => v || null),
    portal_guest_uuid: z.string().max(36).nullish(),
    contact_uuids: uuids.optional(),
    expires_days: z.number().int().min(1).max(3650).nullish()
  })
  .refine((v) => v.portal_guest_uuid || v.contact_uuids?.length, {
    path: ['contact_uuids'],
    message: 'Choose a guest or at least one person'
  });
export type PortalAdminLinkInput = z.input<typeof PortalAdminLinkInput>;
export type PortalAdminLinkNew = z.output<typeof PortalAdminLinkInput>;

/** The new link. Its secret is after `#` and is shown only now: the server keeps a hash. */
export const PortalAdminLinkCreated = z.object({
  uuid: z.string(),
  url: z.string()
});
export type PortalAdminLinkCreated = z.infer<typeof PortalAdminLinkCreated>;

/** A device a guest is signed in on. */
export const PortalAdminSession = z.object({
  uuid: z.string(),
  guest: PortalAdminGuestRef,
  device_label: z.string().nullable(),
  ip_address: z.string().nullable(),
  /** The IP address's country (two letters), when the country database knows it. */
  country_code: z.string().nullable(),
  last_activity_at: Timestamp.nullable(),
  created_at: Timestamp,
  expires_at: Timestamp
});
export type PortalAdminSession = z.infer<typeof PortalAdminSession>;

/** GET /api/portal-admin/sessions: live sessions, the latest activity first. */
export const PortalAdminSessions = z.object({
  sessions: z.array(PortalAdminSession)
});
export type PortalAdminSessions = z.infer<typeof PortalAdminSessions>;
