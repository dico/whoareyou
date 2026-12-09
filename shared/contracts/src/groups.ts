import { z } from 'zod';
import { Timestamp } from './common.ts';
import { GroupRef, OptionalDate, OptionalText, PersonRef, Yes } from './contacts.ts';

/** The kinds of group (the table is still called companies). */
export const GROUP_TYPES = ['company', 'school', 'club', 'team', 'association', 'class', 'other'] as const;
export type GroupType = (typeof GROUP_TYPES)[number];

/** A known type, or nothing: v1 ignores a type it does not know, and so do these. */
const KnownType = z.preprocess(
  (v) => (GROUP_TYPES.includes(v as GroupType) ? v : undefined),
  z.enum(GROUP_TYPES).optional()
);

/** A coordinate; '' and null mean none, as v1 sends them. */
const OptionalCoordinate = (limit: number) =>
  z.preprocess(
    (v) => (v === '' || v === 0 || v === '0' ? null : v),
    z.coerce.number().min(-limit).max(limit).nullable()
  );

// ── Reading (v2) ────────────────────────────────────────────────────────────

/** One group in GET /api/companies/directory. */
export const GroupSummary = z.object({
  uuid: z.string(),
  name: z.string(),
  type: z.string(),
  description: z.string().nullable(),
  /** Logo path under /uploads. */
  logo: z.string().nullable(),
  parent: GroupRef.nullable(),
  /** The groups above it, from the top: «Lilleby skole». */
  path: z.array(z.string()),
  /** Current members you can see, subgroups included. */
  member_count: z.number().int(),
  subgroup_count: z.number().int(),
  is_followed: z.boolean(),
  /** Your family among the members (you included): «Ella går her». */
  yours: z.array(PersonRef.extend({ is_self: z.boolean() })),
  latitude: z.number().nullable(),
  longitude: z.number().nullable()
});
export type GroupSummary = z.infer<typeof GroupSummary>;

/** GET /api/companies/directory: every group at once, for v2's group list and map. */
export const GroupDirectory = z.object({ groups: z.array(GroupSummary) });
export type GroupDirectory = z.infer<typeof GroupDirectory>;

/** A current membership, here or in a subgroup (`group`, null when it is this one). */
export const GroupMembership = z.object({
  link_id: z.number().int(),
  title: z.string().nullable(),
  start_date: Timestamp.nullable(),
  group: GroupRef.nullable()
});
export type GroupMembership = z.infer<typeof GroupMembership>;

/** Someone on a group's page: a member, or the parent of a child who is one. */
export const GroupPerson = PersonRef.extend({
  avatar: z.string().nullable(),
  birth_day: z.number().int().nullable(),
  birth_month: z.number().int().nullable(),
  birth_year: z.number().int().nullable(),
  deceased: z.boolean(),
  /** In your family (domain/contacts/closeness.ts). */
  family: z.boolean(),
  is_self: z.boolean(),
  /**
   * Marked sensitive (listed only in sensitive mode). «Merk alle» in the composer skips
   * them, as v1 did: tagging one makes the whole post sensitive.
   */
  sensitive: z.boolean(),
  /** null for a parent who is not a member themselves. */
  member: GroupMembership.nullable()
});
export type GroupPerson = z.infer<typeof GroupPerson>;

/** A time someone was in a group: YYYY-MM-DD, null for not known (start) or still a member (end). */
export const MemberSpan = z.object({ start: z.string().nullable(), end: z.string().nullable() });
export type MemberSpan = z.infer<typeof MemberSpan>;

/** Someone who is or was in a group, with when, and when they were born and died. */
export const GroupMemberOverTime = PersonRef.extend({
  avatar: z.string().nullable(),
  birth_day: z.number().int().nullable(),
  birth_month: z.number().int().nullable(),
  birth_year: z.number().int().nullable(),
  /** YYYY-MM-DD */
  deceased_date: z.string().nullable(),
  is_self: z.boolean(),
  /** Marked sensitive (listed only in sensitive mode): «Merk alle» skips them, as v1 did. */
  sensitive: z.boolean(),
  /** Each membership, here or in a subgroup. */
  spans: z.array(MemberSpan)
});
export type GroupMemberOverTime = z.infer<typeof GroupMemberOverTime>;

/**
 * GET /api/companies/:uuid/member-history: everyone who is or was in the group or a subgroup,
 * for «Merk medlemmer» in the composer, which works out who was in it, and alive, on the
 * post's day. Only people the caller can see.
 */
export const GroupMemberHistory = z.object({ members: z.array(GroupMemberOverTime) });
export type GroupMemberHistory = z.infer<typeof GroupMemberHistory>;

/** A date of the group's own: «Juleavslutning», «Foreldremøte». */
export const GroupDate = z.object({
  id: z.number().int(),
  title: z.string(),
  /** YYYY-MM-DD */
  date: z.string(),
  /** HH:MM, or null for no set time. */
  time: z.string().nullable(),
  /** Where, or what to bring: «I gymsalen, ta med kake». */
  note: z.string().nullable(),
  /** The group above it whose date it is («Juleavslutning · Haukås skole»); null for its own. */
  group: GroupRef.nullable()
});
export type GroupDate = z.infer<typeof GroupDate>;

/** A child in the group and their parents (uuids into `people`). */
export const GroupFamily = z.object({ child: z.string(), parents: z.array(z.string()) });
export type GroupFamily = z.infer<typeof GroupFamily>;

/** GET /api/companies/:uuid/page: v2's group page. */
export const GroupPage = z.object({
  group: z.object({
    uuid: z.string(),
    name: z.string(),
    type: z.string(),
    description: z.string().nullable(),
    notes: z.string().nullable(),
    logo: z.string().nullable(),
    is_followed: z.boolean(),
    /**
     * Whether the page shows «Familier» (children with their parents): the group's own
     * setting, or by its kind when it has none (on for a class or a team, off for a workplace).
     */
    show_families: z.boolean(),
    /** The groups above it, from the top. */
    path: z.array(GroupRef),
    children: z.array(
      GroupRef.extend({ type: z.string(), logo: z.string().nullable(), member_count: z.number().int() })
    ),
    /** The address is geocoded when it is saved: the group's pin on the map. */
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    website: z.string().nullable(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    /** Organisasjonsnummer (Brønnøysundregistrene). */
    org_number: z.string().nullable(),
    industry: z.string().nullable()
  }),
  /** Members and the parents of children who are members, by first name. */
  people: z.array(GroupPerson),
  /**
   * Children with their parents, when the group is about children (a class, a
   * team, or a group where parents are members too); otherwise null.
   */
  families: z.array(GroupFamily).nullable(),
  /** With families: members who are neither a child nor a child's parent (a teacher, a coach). */
  others: z.array(z.string()),
  /** People who were members before (end date set). */
  former_count: z.number().int(),
  /** Posts in the group and the groups under it that you can see (its Tidslinje tab). */
  post_count: z.number().int(),
  /**
   * The group's own dates and those of the groups above it, by day and time, past ones too.
   * A subgroup's dates are on its own page only.
   */
  dates: z.array(GroupDate)
});
export type GroupPage = z.infer<typeof GroupPage>;

// ── Writing ─────────────────────────────────────────────────────────────────

/** POST /api/companies */
export const GroupInput = z.object({
  name: z.string().trim().min(1).max(255),
  type: KnownType,
  description: OptionalText(10_000).optional(),
  parent_uuid: OptionalText(36).optional(),
  industry: OptionalText(255).optional(),
  website: OptionalText(500).optional(),
  phone: OptionalText(100).optional(),
  email: OptionalText(255).optional(),
  notes: OptionalText(65_000).optional(),
  org_number: OptionalText(50).optional(),
  /** Geocoded on the server when it is saved (domain/groups/service.ts). */
  address: OptionalText(500).optional()
});
export type GroupInput = z.infer<typeof GroupInput>;

/**
 * PUT /api/companies/:uuid: only what is sent changes. `parent_uuid: null` moves it to the top.
 * A new address without coordinates is geocoded; v1 sends the coordinates it found itself.
 */
export const GroupPatch = GroupInput.partial().extend({
  latitude: OptionalCoordinate(90).optional(),
  longitude: OptionalCoordinate(180).optional(),
  /** «Følg»: members of a followed group count as close (domain/contacts/closeness.ts). */
  is_followed: Yes.optional(),
  /** «Vis familier»: true or false; null follows the group's kind again. v2 only. */
  show_families: z.boolean().nullable().optional()
});
export type GroupPatch = z.infer<typeof GroupPatch>;

/** POST /api/companies answers with the new group. */
export const GroupCreated = z.object({
  company: z.object({ id: z.number().int(), uuid: z.string(), name: z.string() })
});
export type GroupCreated = z.infer<typeof GroupCreated>;

/**
 * GET /api/companies/brreg/:orgNumber: a company in Brønnøysundregistrene, to fill in the
 * group's name, org number, industry, address and website.
 */
export const BrregCompany = z.object({
  name: z.string(),
  org_number: z.string(),
  industry: z.string().nullable(),
  address: z.string(),
  website: z.string().nullable(),
  employees: z.number().nullable(),
  founded: z.string().nullable()
});
export type BrregCompany = z.infer<typeof BrregCompany>;

/**
 * A unit in Enhetsregisteret (Brønnøysundregistrene), as the group's fields: «Hent fra
 * Brønnøysund» on a company's page (domain/groups/brreg.ts). A main unit (enhet) has a
 * business address; a sub-unit (underenhet: the kindergarten, the shop) has the address where
 * it is, and belongs to a main unit (`parent`). Names and places are written as words
 * («Akrobaten - Barnehage AS», not the register's capitals); a website has https://.
 */
export const BrregUnit = z.object({
  org_number: z.string(),
  name: z.string(),
  kind: z.enum(['main', 'sub']),
  /** The organisational form in words: «Aksjeselskap», «Forening/lag/innretning». */
  form: z.string().nullable(),
  /** Its code: AS, FLI, BEDR … */
  form_code: z.string().nullable(),
  industry: z.string().nullable(),
  /** One line: «Handelsbakken 11, 7105 Stadsbygd». */
  address: z.string().nullable(),
  /** The post town, for a list of hits. */
  place: z.string().nullable(),
  website: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  employees: z.number().int().nullable(),
  /** YYYY-MM-DD: founded (a main unit) or started (a sub-unit). */
  founded: z.string().nullable(),
  /** The main unit a sub-unit belongs to; its name when the register gave it. */
  parent: z.object({ org_number: z.string(), name: z.string().nullable() }).nullable(),
  /** YYYY-MM-DD when it was deleted from the register. */
  deleted: z.string().nullable(),
  bankrupt: z.boolean(),
  winding_up: z.boolean()
});
export type BrregUnit = z.infer<typeof BrregUnit>;

/** GET /api/companies/brreg/search?q=: main units and sub-units by name, sub-units after their main unit. */
export const BrregSearch = z.object({ units: z.array(BrregUnit) });
export type BrregSearch = z.infer<typeof BrregSearch>;

/** The query for GET /api/companies/brreg/search. */
export const BrregSearchQuery = z.object({ q: z.string().trim().min(2).max(180) });
export type BrregSearchQuery = z.infer<typeof BrregSearchQuery>;

/** POST /api/companies/:uuid/logo (multipart, the file as `logo`) answers with where it is. */
export const GroupLogoSaved = z.object({ logo_path: z.string() });
export type GroupLogoSaved = z.infer<typeof GroupLogoSaved>;

/** POST /api/companies/:uuid/employees: the person is a member (an end date makes it a past one). */
export const MemberInput = z.object({
  contact_uuid: z.string().min(1),
  title: OptionalText(255).optional(),
  start_date: OptionalDate.optional(),
  end_date: OptionalDate.optional()
});
export type MemberInput = z.infer<typeof MemberInput>;

/** PUT /api/companies/employees/:linkId */
export const MemberPatch = MemberInput.omit({ contact_uuid: true });
export type MemberPatch = z.infer<typeof MemberPatch>;

/** POST /api/companies/:uuid/photos (multipart): what comes with the file. */
export const GroupPhotoInput = z.object({
  caption: OptionalText(255).optional(),
  taken_at: OptionalDate.optional()
});
export type GroupPhotoInput = z.infer<typeof GroupPhotoInput>;

/** POST /api/companies/import-from-label */
export const GroupFromLabel = z.object({
  label_id: z.coerce.number().int().positive(),
  type: KnownType,
  delete_label: Yes.optional()
});
export type GroupFromLabel = z.infer<typeof GroupFromLabel>;

/** A real calendar day, YYYY-MM-DD (not 31 February). */
const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((day) => {
    const date = new Date(`${day}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
  }, 'Not a date');

/** A time of day, HH:MM (seconds are dropped); '' and null mean none. */
const OptionalTime = z.preprocess(
  (v) => (v === '' ? null : v),
  z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)
    .transform((time) => time.slice(0, 5))
    .nullable()
);

/** POST /api/companies/:uuid/dates: a date of the group's own. */
export const GroupDateInput = z.object({
  title: z.string().trim().min(1).max(200),
  date: Day,
  time: OptionalTime.optional(),
  note: OptionalText(500).optional()
});
export type GroupDateInput = z.infer<typeof GroupDateInput>;

/** PUT /api/companies/dates/:dateId: only what is sent changes. */
export const GroupDatePatch = GroupDateInput.partial();
export type GroupDatePatch = z.infer<typeof GroupDatePatch>;

/** POST /api/companies/:uuid/dates answers with the new date's id. */
export const GroupDateCreated = z.object({ id: z.number().int() });
export type GroupDateCreated = z.infer<typeof GroupDateCreated>;
