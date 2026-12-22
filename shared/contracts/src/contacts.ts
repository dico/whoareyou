import { z } from 'zod';
import { Flag, Pagination, Timestamp } from './common.ts';

export const Visibility = z.enum(['shared', 'family', 'private']);

/** One row in GET /api/contacts. */
export const ContactListItem = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  nickname: z.string().nullable(),
  birth_day: z.number().int().nullable(),
  birth_month: z.number().int().nullable(),
  birth_year: z.number().int().nullable(),
  deceased_date: Timestamp.nullable(),
  is_favorite: Flag,
  last_contacted_at: Timestamp.nullable(),
  created_at: Timestamp,
  visibility: Visibility,
  is_sensitive: Flag,
  /** When the signed-in user last opened this person. */
  last_viewed_at: Timestamp.nullable(),
  /** Thumbnail path of the primary photo, under /uploads. */
  avatar: z.string().nullable()
});
export type ContactListItem = z.infer<typeof ContactListItem>;

/** GET /api/contacts?search&label&favorite&company&sort&order&page&limit */
export const ContactListResponse = z.object({
  contacts: z.array(ContactListItem),
  pagination: Pagination
});
export type ContactListResponse = z.infer<typeof ContactListResponse>;

/** Enough to name and link a person. */
export const PersonRef = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable()
});
export type PersonRef = z.infer<typeof PersonRef>;

/** Enough to name and link a group (the table is still called companies). */
export const GroupRef = z.object({ uuid: z.string(), name: z.string() });
export type GroupRef = z.infer<typeof GroupRef>;

/**
 * The one line that says how you know someone, worked out by the backend
 * (domain/contacts/closeness.ts) and put into words by the app. `type` is a
 * relationship type name ('parent', 'colleague' …) saying what this person is
 * to you, or to `person`.
 */
export const ContextLine = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('relation'), type: z.string() }),
  z.object({
    kind: z.literal('via'),
    type: z.string(),
    person: PersonRef,
    /** A group `person` is in that you follow or your family is in. */
    group: GroupRef.nullable()
  }),
  z.object({ kind: z.literal('group'), group: GroupRef, title: z.string().nullable() }),
  /** The start of how_we_met. */
  z.object({ kind: z.literal('note'), text: z.string() })
]);
export type ContextLine = z.infer<typeof ContextLine>;

/** One person in GET /api/contacts/directory. */
export const DirectoryPerson = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  nickname: z.string().nullable(),
  /** Thumbnail path of the primary photo, under /uploads. */
  avatar: z.string().nullable(),
  birth_day: z.number().int().nullable(),
  birth_month: z.number().int().nullable(),
  birth_year: z.number().int().nullable(),
  deceased_date: Timestamp.nullable(),
  /** v1's favourite, shown as «Følg» in v2. */
  is_favorite: z.boolean(),
  /** Within a few family relationships of you. */
  family: z.boolean(),
  /** Followed directly or through a group. */
  followed: z.boolean(),
  context: ContextLine.nullable(),
  /** Current groups, as uuids into `groups`. */
  groups: z.array(z.string()),
  /** Their labels, as ids into `labels`. */
  labels: z.array(z.number().int()),
  /** Date of the newest post you can see that is about or tags them. */
  last_mentioned_at: Timestamp.nullable(),
  /** Posts you wrote about or tagging them, and when you wrote the newest: «@» puts them first. */
  tagged_by_me: z.number().int().optional(),
  tagged_by_me_at: Timestamp.nullable().optional(),
  /** Lives with you, or is one family step away (partner, parent, child, sibling). */
  inner: z.boolean().optional(),
  has_how_we_met: z.boolean(),
  /** Has an owner (relationship «owner»): an animal, not asked for a birthday. */
  pet: z.boolean().optional(),
  /** When they were added (the «Nyeste» sort, v1's «Nylig lagt til»). */
  added_at: Timestamp.nullable(),
  /** When you last opened their page (per user, contact_views): «Sist sett». */
  viewed_at: Timestamp.nullable()
});
export type DirectoryPerson = z.infer<typeof DirectoryPerson>;

export const DirectoryGroup = GroupRef.extend({
  type: z.string(),
  is_followed: z.boolean(),
  /** The group's logo, as on the group page. */
  logo: z.string().nullish()
});
export type DirectoryGroup = z.infer<typeof DirectoryGroup>;

/** A label («Merkelapp») that someone you can see has. */
export const DirectoryLabel = z.object({
  id: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
  category: z.string().nullable()
});
export type DirectoryLabel = z.infer<typeof DirectoryLabel>;

/**
 * GET /api/contacts/directory: everyone you can see, at once, for the person
 * list in v2. Yourself not included. Groups are those with a current member here.
 */
export const ContactDirectory = z.object({
  self_uuid: z.string().nullable(),
  people: z.array(DirectoryPerson),
  groups: z.array(DirectoryGroup),
  /** Labels with a current member here, by name. */
  labels: z.array(DirectoryLabel)
});
export type ContactDirectory = z.infer<typeof ContactDirectory>;

/** A photo of a person (contact_photos as it is stored; v1 sends every column). */
export const ContactPhoto = z.object({
  id: z.number().int(),
  contact_id: z.number().int(),
  tenant_id: z.number().int(),
  file_path: z.string(),
  thumbnail_path: z.string(),
  medium_path: z.string().nullable(),
  is_primary: Flag,
  caption: z.string().nullable(),
  taken_at: Timestamp.nullable(),
  sort_order: z.number().int(),
  created_at: Timestamp
});
export type ContactPhoto = z.infer<typeof ContactPhoto>;

/** Phone, e-mail, web and the like. `protocol` makes a link (tel:, mailto: …). */
export const ContactField = z.object({
  id: z.number().int(),
  value: z.string(),
  label: z.string().nullable(),
  type: z.string(),
  icon: z.string().nullable(),
  protocol: z.string().nullable()
});
export type ContactField = z.infer<typeof ContactField>;

export const ContactLabel = z.object({
  id: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
  category: z.string().nullable()
});

/**
 * One relationship seen from the person: `relationship` is what `uuid` is to
 * them (the inverse name when the row points the other way, is_inverse 1).
 */
export const ContactRelationship = z.object({
  relationship_id: z.number().int(),
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  related_is_sensitive: Flag,
  relationship: z.string(),
  /** The type's own name, as stored (`relationship` is the inverse name when is_inverse). */
  stored_type: z.string(),
  relationship_type_id: z.number().int(),
  category: z.string(),
  notes: z.string().nullable(),
  start_date: Timestamp.nullable(),
  end_date: Timestamp.nullable(),
  is_inverse: z.union([z.literal(0), z.literal(1)]),
  /** 1 when the caller added it: with «Bare egne» they may change or remove only these. */
  mine: z.union([z.literal(0), z.literal(1)]),
  avatar: z.string().nullable()
});
export type ContactRelationship = z.infer<typeof ContactRelationship>;

/**
 * Where the person lives or lived: current addresses first (the primary first), then earlier
 * ones (the last to end first). `link_id` is the stay (contact_addresses.id), `label` its
 * kind («Hytte»; v1's default «Home» says nothing), and the moving dates are days (YYYY-MM-DD).
 */
export const ContactAddress = z.object({
  link_id: z.number().int(),
  address_id: z.number().int(),
  street: z.string().nullable(),
  street2: z.string().nullable(),
  postal_code: z.string().nullable(),
  city: z.string().nullable(),
  country: z.string().nullable(),
  latitude: z.union([z.string(), z.number()]).nullable(),
  longitude: z.union([z.string(), z.number()]).nullable(),
  label: z.string().nullable(),
  is_primary: Flag,
  moved_in_at: Timestamp.nullable(),
  moved_out_at: Timestamp.nullable()
});
export type ContactAddress = z.infer<typeof ContactAddress>;

/** Others who live at one of the person's current addresses. */
export const HouseholdMember = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  is_sensitive: Flag,
  address_id: z.number().int(),
  street: z.string().nullable(),
  label: z.string().nullable(),
  avatar: z.string().nullable()
});

/** A group the person is or was in (end_date null = still). */
export const ContactGroupLink = z.object({
  link_id: z.number().int(),
  title: z.string().nullable(),
  start_date: Timestamp.nullable(),
  end_date: Timestamp.nullable(),
  company_uuid: z.string(),
  company_name: z.string(),
  company_logo: z.string().nullable(),
  company_type: z.string()
});
export type ContactGroupLink = z.infer<typeof ContactGroupLink>;

/** GET /api/contacts/:uuid (v1's person page). */
export const ContactDetail = z.object({
  contact: z.object({
    uuid: z.string(),
    first_name: z.string(),
    last_name: z.string().nullable(),
    nickname: z.string().nullable(),
    birth_day: z.number().int().nullable(),
    birth_month: z.number().int().nullable(),
    birth_year: z.number().int().nullable(),
    deceased_date: Timestamp.nullable(),
    how_we_met: z.string().nullable(),
    notes: z.string().nullable(),
    is_favorite: z.boolean(),
    visibility: Visibility,
    is_sensitive: z.boolean(),
    last_contacted_at: Timestamp.nullable(),
    created_at: Timestamp,
    photos: z.array(ContactPhoto),
    fields: z.array(ContactField),
    labels: z.array(ContactLabel),
    relationships: z.array(ContactRelationship),
    addresses: z.array(ContactAddress),
    household: z.array(HouseholdMember),
    companies: z.array(ContactGroupLink)
  })
});
export type ContactDetail = z.infer<typeof ContactDetail>;

/** Someone the person has a relationship with. `type` is what they are to the person. */
export const ProfileRelation = z.object({
  relationship_id: z.number().int(),
  type: z.string(),
  category: z.string(),
  /** The row as stored (A→B, type T: B is A's T), for editing it. */
  stored: z.object({ a: z.string(), b: z.string(), type: z.string() }),
  /** The caller added it: with «Bare egne» they may change or remove only these. */
  mine: z.boolean().default(false),
  person: PersonRef.extend({
    avatar: z.string().nullable(),
    birth_year: z.number().int().nullable(),
    deceased: z.boolean()
  })
});
export type ProfileRelation = z.infer<typeof ProfileRelation>;

/** One of the closest family and their current address (null: none known). */
export const FamilyHome = z.object({
  uuid: z.string(),
  first_name: z.string(),
  type: z.string(),
  address: z
    .object({
      address_id: z.number().int(),
      street: z.string().nullable(),
      postal_code: z.string().nullable(),
      city: z.string().nullable()
    })
    .nullable()
});
export type FamilyHome = z.infer<typeof FamilyHome>;

/** A post about or tagging the person, cut short (the full card comes with the timeline). */
export const ProfilePost = z.object({
  uuid: z.string(),
  body: z.string(),
  post_date: Timestamp,
  author: z.string().nullable()
});
export type ProfilePost = z.infer<typeof ProfilePost>;

/**
 * Which parts of the person page have something to show (domain/contacts/profile.ts),
 * so the page never guesses and never shows empty cards.
 */
export const ProfileSections = z.object({
  /** For people outside the family: the groups you share and how you met. */
  how_we_know: z.boolean(),
  /** Phone, e-mail and the like. */
  contact: z.boolean(),
  family: z.boolean(),
  timeline: z.boolean(),
  notes: z.boolean(),
  /**
   * The gift card: when they have gifts or wishes, or the family gives to them and an occasion
   * is under six weeks away. Gifts matter for few people.
   */
  gifts: z.boolean()
});
export type ProfileSections = z.infer<typeof ProfileSections>;

/** A picture of the person; the primary one is their avatar. */
export const ProfilePhoto = z.object({
  id: z.number().int(),
  file_path: z.string(),
  thumbnail_path: z.string().nullable(),
  is_primary: z.boolean()
});
export type ProfilePhoto = z.infer<typeof ProfilePhoto>;

/** POST /api/contacts/:uuid/photos answers with the new picture. */
export const ProfilePhotoUploaded = z.object({
  photo: z.object({ id: z.number().int(), file_path: z.string(), is_primary: z.boolean() })
});
export type ProfilePhotoUploaded = z.infer<typeof ProfilePhotoUploaded>;

/** A label on the person: a group label («Klassen») or an interest («Dinosaurer»). */
export const ProfileLabel = z.object({
  id: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
  category: z.enum(['group', 'interest'])
});
export type ProfileLabel = z.infer<typeof ProfileLabel>;

/** Something that happened in their life (married, moved, a new job …): a milestone in the timeline. */
export const ProfileLifeEvent = z.object({
  uuid: z.string(),
  /** The type's key (married, moved …) or a family's own name. */
  type: z.string(),
  icon: z.string().nullable(),
  color: z.string().nullable(),
  /** YYYY-MM-DD */
  date: z.string(),
  description: z.string().nullable(),
  remind_annually: z.boolean(),
  /** The others it is about: whose event it is when that is someone else, and those linked. */
  people: z.array(PersonRef)
});
export type ProfileLifeEvent = z.infer<typeof ProfileLifeEvent>;

/** A reminder that is not done, and when it comes next (a yearly one comes back). */
export const ProfileReminder = z.object({
  id: z.number().int(),
  title: z.string(),
  /** YYYY-MM-DD */
  next_date: z.string(),
  is_recurring: z.boolean()
});
export type ProfileReminder = z.infer<typeof ProfileReminder>;

/** GET /api/life-events/types: the kinds of life event, the family's own included. */
export const LifeEventTypes = z.object({
  types: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      icon: z.string().nullable(),
      color: z.string().nullable()
    })
  )
});
export type LifeEventTypes = z.infer<typeof LifeEventTypes>;

/** GET /api/contacts/:uuid/profile: v2's person page. */
export const ContactProfile = z.object({
  person: z.object({
    uuid: z.string(),
    first_name: z.string(),
    last_name: z.string().nullable(),
    nickname: z.string().nullable(),
    avatar: z.string().nullable(),
    birth_day: z.number().int().nullable(),
    birth_month: z.number().int().nullable(),
    birth_year: z.number().int().nullable(),
    deceased_date: Timestamp.nullable(),
    how_we_met: z.string().nullable(),
    notes: z.string().nullable(),
    is_favorite: z.boolean(),
    is_sensitive: z.boolean(),
    visibility: Visibility,
    is_self: z.boolean(),
    family: z.boolean(),
    followed: z.boolean(),
    context: ContextLine.nullable(),
    /** Added by the signed-in user (created_by): «egne» in the role's permissions. */
    mine: z.boolean().default(false)
  }),
  fields: z.array(ContactField),
  addresses: z.array(ContactAddress),
  groups: z.array(ContactGroupLink),
  relations: z.array(ProfileRelation),
  /** Others at the person's current addresses; `address_id` says at which. */
  household: z.array(PersonRef.extend({ avatar: z.string().nullable(), address_id: z.number().int() })),
  /**
   * The closest family (partner, parents, children) and where they live now, or null: the
   * «Bor» shortcuts (the same address as the parents, the children living here too).
   */
  family_homes: z.array(FamilyHome).default([]),
  recent_posts: z.array(ProfilePost),
  counts: z.object({ posts: z.number().int(), photos: z.number().int() }),
  sections: ProfileSections,
  /** Their pictures, the primary first. */
  photos: z.array(ProfilePhoto),
  labels: z.array(ProfileLabel),
  /** Newest first. */
  life_events: z.array(ProfileLifeEvent),
  /** Open reminders, the next first. */
  reminders: z.array(ProfileReminder)
});
export type ContactProfile = z.infer<typeof ContactProfile>;

// ── Writing ─────────────────────────────────────────────────────────────────
// Lenient where v1 and API tokens are: text is trimmed and empty means none,
// numbers may come as strings. What comes out is clean.

/** Optional text: trimmed, and empty becomes null. */
export const OptionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((s) => s || null);

const blankToNull = (v: unknown) => (v === '' ? null : v);

/** An optional whole number in a range; '' and null mean none. */
export const OptionalInt = (min: number, max: number) =>
  z.preprocess(blankToNull, z.coerce.number().int().min(min).max(max).nullable());

/** A calendar date, YYYY-MM-DD; '' and null mean none. */
export const OptionalDate = z.preprocess(
  blankToNull,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
);

/** A yes/no as v1 sends it: true, 1, '1' and 'true' are yes, anything else no. */
export const Yes = z.preprocess((v) => v === true || v === 1 || v === '1' || v === 'true', z.boolean());

/** POST /api/contacts */
export const ContactInput = z.object({
  first_name: z.string().trim().min(1).max(100),
  last_name: OptionalText(100).optional(),
  nickname: OptionalText(100).optional(),
  birth_day: OptionalInt(1, 31).optional(),
  birth_month: OptionalInt(1, 12).optional(),
  birth_year: OptionalInt(1, 9999).optional(),
  deceased_date: OptionalDate.optional(),
  how_we_met: OptionalText(10_000).optional(),
  notes: OptionalText(65_000).optional(),
  is_favorite: Yes.optional(),
  is_sensitive: Yes.optional(),
  visibility: Visibility.optional()
});
export type ContactInput = z.infer<typeof ContactInput>;

/** PUT /api/contacts/:uuid: only the fields that are sent change. */
export const ContactPatch = ContactInput.partial();
export type ContactPatch = z.infer<typeof ContactPatch>;

/** The person as the write routes answer. */
export const ContactSaved = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  nickname: z.string().nullable(),
  birth_day: z.number().int().nullable(),
  birth_month: z.number().int().nullable(),
  birth_year: z.number().int().nullable(),
  how_we_met: z.string().nullable(),
  notes: z.string().nullable(),
  is_favorite: z.boolean(),
  visibility: Visibility,
  created_at: Timestamp,
  updated_at: Timestamp
});
export type ContactSaved = z.infer<typeof ContactSaved>;

/** POST /api/contacts/:uuid/fields */
export const ContactFieldInput = z.object({
  field_type_id: z.coerce.number().int().positive(),
  value: z.string().trim().min(1).max(500),
  label: OptionalText(100).optional()
});
export type ContactFieldInput = z.infer<typeof ContactFieldInput>;

/** PUT /api/contacts/:uuid/fields/:fieldId */
export const ContactFieldPatch = ContactFieldInput.partial();
export type ContactFieldPatch = z.infer<typeof ContactFieldPatch>;

/** GET /api/contacts/field-types/list */
export const ContactFieldType = z.object({
  id: z.number().int(),
  name: z.string(),
  icon: z.string().nullable(),
  protocol: z.string().nullable(),
  is_system: Flag
});
export type ContactFieldType = z.infer<typeof ContactFieldType>;

/** GET /api/contacts/field-types/list */
export const ContactFieldTypes = z.object({ types: z.array(ContactFieldType) });
export type ContactFieldTypes = z.infer<typeof ContactFieldTypes>;

/** POST /api/contacts answers with the new person (fewer fields than PUT). */
export const ContactCreated = z.object({
  contact: ContactSaved.pick({ uuid: true, first_name: true, last_name: true })
});
export type ContactCreated = z.infer<typeof ContactCreated>;

/** PUT /api/contacts/:uuid */
export const ContactUpdated = z.object({ contact: ContactSaved });
export type ContactUpdated = z.infer<typeof ContactUpdated>;

/** POST and PUT /api/contacts/:uuid/fields */
export const ContactFieldSaved = z.object({ field: ContactField });
export type ContactFieldSaved = z.infer<typeof ContactFieldSaved>;
