import { z } from 'zod';
import { Flag, Pagination, Timestamp } from './common.ts';

export const Visibility = z.enum(['shared', 'private']);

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
  /** Date of the newest post you can see that is about or tags them. */
  last_mentioned_at: Timestamp.nullable(),
  has_how_we_met: z.boolean()
});
export type DirectoryPerson = z.infer<typeof DirectoryPerson>;

export const DirectoryGroup = GroupRef.extend({
  type: z.string(),
  is_followed: z.boolean()
});
export type DirectoryGroup = z.infer<typeof DirectoryGroup>;

/**
 * GET /api/contacts/directory: everyone you can see, at once, for the person
 * list in v2. Yourself not included. Groups are those with a current member here.
 */
export const ContactDirectory = z.object({
  self_uuid: z.string().nullable(),
  people: z.array(DirectoryPerson),
  groups: z.array(DirectoryGroup)
});
export type ContactDirectory = z.infer<typeof ContactDirectory>;
