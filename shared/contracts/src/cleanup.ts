// Opprydding (Innstillinger → Opprydding, admins): people who may be the same person, the
// same address stored twice, family links that seem to be missing, and relationships that
// do not add up. The lists only hold people the caller may see. v1's routes, with v1's
// shapes, so v1's pages work until the switch; v2 adds the merge preview.
import { z } from 'zod';
import { Timestamp } from './common.ts';
import { PostMedia, PostVisibility } from './posts.ts';

/** A person in a list. */
export const CleanupPerson = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  avatar: z.string().nullable()
});
export type CleanupPerson = z.infer<typeof CleanupPerson>;

// ---- People who may be the same person ----

/** Why two people look alike (v1's words; duplicates.reason.* in the locale files). */
export const DuplicateReason = z.enum([
  'exact_name',
  'first_name',
  'last_name',
  'similar_last_name',
  'similar_first_name',
  'similar_full_name',
  'fuzzy_name',
  'birth_year',
  'birthday',
  'email',
  'phone'
]);
export type DuplicateReason = z.infer<typeof DuplicateReason>;

export const DuplicatePerson = CleanupPerson.extend({ birth_year: z.number().int().nullable() });
export type DuplicatePerson = z.infer<typeof DuplicatePerson>;

/** Two people who may be the same, with how sure (50–100) and why. */
export const DuplicatePair = z.object({
  contact1: DuplicatePerson,
  contact2: DuplicatePerson,
  score: z.number().int(),
  reasons: z.array(DuplicateReason)
});
export type DuplicatePair = z.infer<typeof DuplicatePair>;

/** GET /api/contacts/tools/duplicates: the surest first, without the pairs marked «not the same». */
export const PeopleDuplicates = z.object({ duplicates: z.array(DuplicatePair) });
export type PeopleDuplicates = z.infer<typeof PeopleDuplicates>;

/** A pair marked «not the same person» (v1's flat shape). */
export const DismissedDuplicate = z.object({
  contact1_uuid: z.string(),
  contact1_first: z.string(),
  contact1_last: z.string().nullable(),
  contact1_avatar: z.string().nullable(),
  contact2_uuid: z.string(),
  contact2_first: z.string(),
  contact2_last: z.string().nullable(),
  contact2_avatar: z.string().nullable(),
  created_at: Timestamp
});
export type DismissedDuplicate = z.infer<typeof DismissedDuplicate>;

/** GET /api/contacts/tools/dismissed-duplicates: the newest first. */
export const DismissedDuplicates = z.object({ dismissed: z.array(DismissedDuplicate) });
export type DismissedDuplicates = z.infer<typeof DismissedDuplicates>;

/** POST /api/contacts/tools/dismiss-duplicate and restore-duplicate. */
export const DuplicateDismissal = z.object({
  contact1_uuid: z.string().min(1),
  contact2_uuid: z.string().min(1)
});
export type DuplicateDismissal = z.infer<typeof DuplicateDismissal>;

/** The answer to a dismissal or a restore. */
export const CleanupDone = z.object({ success: z.literal(true) });
export type CleanupDone = z.infer<typeof CleanupDone>;

// ---- Merging two people ----

/** GET /api/contacts/tools/merge-preview (query) and POST /api/contacts/tools/merge (body). */
export const MergeInput = z.object({
  keep_uuid: z.string().min(1),
  merge_uuid: z.string().min(1)
});
export type MergeInput = z.infer<typeof MergeInput>;

/** What a moved row is about. */
export const MergeArea = z.enum([
  'posts',
  'photos',
  'fields',
  'addresses',
  'groups',
  'labels',
  'relationships',
  'lifeEvents',
  'gifts',
  'reminders',
  'portal',
  'account',
  'other'
]);
export type MergeArea = z.infer<typeof MergeArea>;

/** The person's own fields that are filled in from the one who goes when they are empty. */
export const MergeField = z.enum([
  'last_name',
  'nickname',
  'birth_year',
  'birth_month',
  'birth_day',
  'deceased_date',
  'how_we_met',
  'notes'
]);
export type MergeField = z.infer<typeof MergeField>;

/**
 * What a merge does (or did): `merge` goes to the bin and everything about them is the
 * person `keep`'s from then on. The preview runs the same merge and rolls it back, so
 * the two agree row for row.
 */
export const MergeReport = z.object({
  keep: CleanupPerson,
  merge: CleanupPerson,
  /**
   * Rows per area: `moved` now point at `keep`; `dropped` were the same as one `keep`
   * already had (the same phone number, group, relationship …) and are deleted.
   */
  counts: z.array(z.object({ area: MergeArea, moved: z.number().int(), dropped: z.number().int() })),
  /** Relationships between the two, deleted (nobody is related to themselves). */
  between: z.number().int(),
  /** «Not the same person» and dismissed family suggestions about `merge`, forgotten. */
  forgotten: z.number().int(),
  /** `keep`'s empty fields filled in from `merge`. */
  filled: z.array(MergeField),
  /** Fields both have, with different values: `keep`'s stay. */
  differ: z.array(MergeField),
  /** `keep` becomes followed (Følg), because `merge` was. */
  favorite: z.boolean(),
  /** `keep` becomes sensitive, because `merge` was. */
  sensitive: z.boolean(),
  /** Who may see them, when it differs: `keep`'s stays. */
  visibility: z.object({ keep: z.string(), merge: z.string() }).nullable()
});
export type MergeReport = z.infer<typeof MergeReport>;

// ---- The same address twice ----

/** Someone linked to an address in a duplicate group. */
export const AddressResident = z.object({
  address_id: z.number().int(),
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  moved_out_at: Timestamp.nullable()
});
export type AddressResident = z.infer<typeof AddressResident>;

/** One of the copies: whether it has a point on the map, and who lives (or lived) there. */
export const DuplicateAddress = z.object({
  id: z.number().int(),
  has_coords: z.boolean(),
  contacts: z.array(AddressResident),
  /** People linked to it whom the caller may not see. A merge moves them too. */
  others: z.number().int()
});
export type DuplicateAddress = z.infer<typeof DuplicateAddress>;

/** Addresses with the same street, postcode and town. */
export const AddressDuplicateGroup = z.object({
  street: z.string().nullable(),
  postal_code: z.string().nullable(),
  city: z.string().nullable(),
  addresses: z.array(DuplicateAddress)
});
export type AddressDuplicateGroup = z.infer<typeof AddressDuplicateGroup>;

/** GET /api/addresses/duplicates */
export const AddressDuplicates = z.object({
  duplicates: z.array(AddressDuplicateGroup),
  total: z.number().int()
});
export type AddressDuplicates = z.infer<typeof AddressDuplicates>;

/** POST /api/addresses/merge (admins): the others become `keep_id`. */
export const AddressMergeInput = z.object({
  keep_id: z.number().int().positive(),
  merge_ids: z.array(z.number().int().positive()).min(1)
});
export type AddressMergeInput = z.infer<typeof AddressMergeInput>;

/**
 * What the address merge did: `moved` links now point at the kept address, `dropped`
 * were people already linked to it, and `removed` addresses are deleted.
 */
export const AddressMerged = z.object({
  message: z.string(),
  moved: z.number().int(),
  dropped: z.number().int(),
  removed: z.number().int()
});
export type AddressMerged = z.infer<typeof AddressMerged>;

// ---- Family links that seem to be missing ----

/** Which rule found a suggestion (relationships.reason.* in the locale files, camelCase). */
export const SuggestionReason = z.enum([
  'siblings',
  'partner_children',
  'grandparent',
  'grandparent_partner',
  'uncle_aunt',
  'nephew_niece',
  'cousin',
  'in_law'
]);
export type SuggestionReason = z.infer<typeof SuggestionReason>;

/**
 * «contact1 is contact2's `suggested_type`»: accepted as POST /api/relationships with
 * contact = contact2, related = contact1 (a row (A, B, T) means «B is A's T»).
 */
export const FamilySuggestion = z.object({
  contact1: CleanupPerson,
  contact2: CleanupPerson,
  suggested_type: z.string(),
  reason: SuggestionReason,
  type_id: z.number().int().nullable(),
  /** Who it goes through, in order: «Søskens barn …» via the sibling whose child it is. */
  via: z.array(CleanupPerson).default([])
});
export type FamilySuggestion = z.infer<typeof FamilySuggestion>;

/** GET /api/relationships/suggestions: from relationships between people the caller may see. */
export const FamilySuggestions = z.object({ suggestions: z.array(FamilySuggestion) });
export type FamilySuggestions = z.infer<typeof FamilySuggestions>;

/** POST /api/relationships/suggestions/dismiss and restore. */
export const SuggestionDismissal = z.object({
  contact1_uuid: z.string().min(1),
  contact2_uuid: z.string().min(1),
  suggested_type: z.string().min(1)
});
export type SuggestionDismissal = z.infer<typeof SuggestionDismissal>;

/** A dismissed suggestion (v1's flat shape). */
export const DismissedSuggestion = DismissedDuplicate.extend({ suggested_type: z.string() });
export type DismissedSuggestion = z.infer<typeof DismissedSuggestion>;

/** GET /api/relationships/suggestions/dismissed: the newest first. */
export const DismissedSuggestions = z.object({ dismissed: z.array(DismissedSuggestion) });
export type DismissedSuggestions = z.infer<typeof DismissedSuggestions>;

/** The answer to a suggestion dismissed or restored (v1's). */
export const SuggestionDone = z.object({ message: z.string() });
export type SuggestionDone = z.infer<typeof SuggestionDone>;

// ---- Relationships that do not add up ----

export const IssuePerson = CleanupPerson.extend({ birth_year: z.number().int().nullable() });
export type IssuePerson = z.infer<typeof IssuePerson>;

/** Another relationship row, as stored: «contact2 is contact1's `rel_type`». */
export const IssueRelation = z.object({
  rel_id: z.number().int(),
  contact1: IssuePerson,
  contact2: IssuePerson,
  rel_type: z.string()
});
export type IssueRelation = z.infer<typeof IssueRelation>;

/**
 * A relationship row that looks wrong: «contact2 is contact1's `rel_type`» as stored.
 * self: someone related to themselves; duplicate: the same pair and type twice; age: the
 * birth years do not fit; direction: the family (or the birth years) says the other way
 * round, and `suggest_swap` says turning it around fixes it. For `reason: 'generation'`,
 * `evidence` is the few other rows (at most 3) that make the other way round fit.
 */
export const ConsistencyIssue = z.object({
  type: z.enum(['self', 'duplicate', 'age', 'direction']),
  severity: z.enum(['high', 'medium', 'low']),
  rel_id: z.number().int(),
  contact1: IssuePerson,
  contact2: IssuePerson,
  rel_type: z.string(),
  /** v1's English sentence. v2 writes its own from the fields. */
  message: z.string(),
  reason: z.enum(['birth_year', 'generation', 'pet']).optional(),
  suggest_swap: z.boolean().optional(),
  evidence: z.array(IssueRelation).optional()
});
export type ConsistencyIssue = z.infer<typeof ConsistencyIssue>;

/** GET /api/relationships/consistency: the most serious first. */
export const ConsistencyIssues = z.object({ issues: z.array(ConsistencyIssue) });
export type ConsistencyIssues = z.infer<typeof ConsistencyIssues>;

// ---- The same post more than once ----

/** One copy of a moment stored more than once (domain/posts/duplicates.ts). */
export const DuplicatePostCopy = z.object({
  uuid: z.string(),
  /** Who the copy is about, when it is someone the caller may see. */
  about: CleanupPerson.nullable(),
  /** Photos and files on it. */
  media: z.number().int(),
  comments: z.number().int(),
  reactions: z.number().int(),
  created_at: Timestamp
});
export type DuplicatePostCopy = z.infer<typeof DuplicatePostCopy>;

/**
 * Posts with the same text at the same second (the MomentGarden import wrote one per
 * child). The first copy is the oldest, and the one that is kept.
 */
export const PostDuplicateGroup = z.object({
  post_date: Timestamp,
  body: z.string(),
  /** Everyone the copies are about or tag, whom the caller may see. */
  people: z.array(CleanupPerson),
  posts: z.array(DuplicatePostCopy),
  /** Files on the other copies that look the same as one the kept post has (same type and size). */
  same_media: z.number().int(),
  /** The first photo on the copies (the kept one's first), for a small picture in the row. */
  cover: PostMedia.nullable()
});
export type PostDuplicateGroup = z.infer<typeof PostDuplicateGroup>;

/** GET /api/posts/duplicates (cleanup): the newest first. */
export const PostDuplicates = z.object({ groups: z.array(PostDuplicateGroup) });
export type PostDuplicates = z.infer<typeof PostDuplicates>;

/** POST /api/posts/duplicates/merge: one post of each group to merge (any copy; the oldest is kept). */
export const PostMergeInput = z.object({ uuids: z.array(z.string().min(1)).min(1).max(1000) });
export type PostMergeInput = z.infer<typeof PostMergeInput>;

/**
 * What merging did. `removed` posts went to the bin; `people` were added to the kept posts;
 * `*_moved` now belong to the kept post, and `*_same` were the same as one it had, so they
 * stay with their copy in the bin.
 */
export const PostsMerged = z.object({
  groups: z.number().int(),
  removed: z.number().int(),
  people: z.number().int(),
  media_moved: z.number().int(),
  media_same: z.number().int(),
  comments_moved: z.number().int(),
  comments_same: z.number().int(),
  reactions_moved: z.number().int(),
  reactions_same: z.number().int()
});
export type PostsMerged = z.infer<typeof PostsMerged>;

/** A file on one copy, and how it compares with the others' files. */
export const DuplicatePostFile = PostMedia.extend({
  /** Another copy has a file of the same type and size: the same photo. */
  same: z.boolean(),
  /** Merging moves it to the kept post: it is on another copy, and the kept post has (or gets) no file like it. */
  moves: z.boolean()
});
export type DuplicatePostFile = z.infer<typeof DuplicatePostFile>;

/** A comment on one copy: who (first name, as the post shows it) and what. */
export const DuplicatePostComment = z.object({
  id: z.number().int(),
  body: z.string(),
  created_at: Timestamp,
  name: z.string(),
  /** Merging moves it to the kept post: not the same text from the same person as one there. */
  moves: z.boolean()
});
export type DuplicatePostComment = z.infer<typeof DuplicatePostComment>;

/** One copy in full, to compare it with the others. */
export const DuplicatePostSide = z.object({
  uuid: z.string(),
  /** v1's markup: mentions are written @[uuid:Name]. */
  body: z.string(),
  about: CleanupPerson.nullable(),
  /** Tagged people, without `about`, whom the caller may see. */
  people: z.array(CleanupPerson),
  /** Who wrote it: the contact an import named, a portal guest or a member. */
  author: z.string().nullable(),
  visibility: PostVisibility,
  /** The circle that sees it, when `visibility` is 'circle'. */
  circle: z.object({ uuid: z.string(), name: z.string() }).nullable(),
  is_sensitive: z.boolean(),
  /** Photos, videos and documents, in the order the post shows them. */
  media: z.array(DuplicatePostFile),
  /** Oldest first. */
  comments: z.array(DuplicatePostComment),
  reactions: z.number().int(),
  created_at: Timestamp
});
export type DuplicatePostSide = z.infer<typeof DuplicatePostSide>;

/**
 * GET /api/posts/duplicates/:uuid (cleanup): the group a post is in, its copies side by side,
 * and what «Slå sammen» will do, counted as the merge counts it. 404 when the post has no
 * copies (any more).
 */
export const PostDuplicateDetail = z.object({
  post_date: Timestamp,
  /** Everyone the copies are about or tag, whom the caller may see: the kept post's people after. */
  people: z.array(CleanupPerson),
  /** The oldest, the one kept, first. */
  posts: z.array(DuplicatePostSide),
  merge: PostsMerged.extend({
    /** The people in `people` (the count) whom the caller may see. */
    added: z.array(CleanupPerson),
    /** The kept post becomes sensitive, since a copy is. */
    sensitive: z.boolean()
  })
});
export type PostDuplicateDetail = z.infer<typeof PostDuplicateDetail>;

// ---- Groups with the same name ----

/** One of two groups with the same name, with what is in it, to choose which stays. */
export const DuplicateGroup = z.object({
  uuid: z.string(),
  name: z.string(),
  type: z.string(),
  /** Logo path under /uploads. */
  logo: z.string().nullable(),
  description: z.string().nullable(),
  /** The groups above it, from the top: two «Styret» under different clubs are not the same. */
  path: z.array(z.string()),
  /** Current members of the group itself (not its subgroups). */
  member_count: z.number().int(),
  /** Memberships that have ended. */
  former_count: z.number().int(),
  subgroup_count: z.number().int(),
  /** Posts in the group or tagged with it. */
  post_count: z.number().int(),
  /** The group's own dates («Juleavslutning»). */
  date_count: z.number().int(),
  created_at: Timestamp.nullable()
});
export type DuplicateGroup = z.infer<typeof DuplicateGroup>;

/** Two groups in the household with the same name (case and spaces aside). */
export const GroupDuplicatePair = z.object({ group1: DuplicateGroup, group2: DuplicateGroup });
export type GroupDuplicatePair = z.infer<typeof GroupDuplicatePair>;

/** GET /api/companies/tools/duplicates (cleanup): by name, without the pairs set aside. */
export const GroupDuplicates = z.object({ duplicates: z.array(GroupDuplicatePair) });
export type GroupDuplicates = z.infer<typeof GroupDuplicates>;

/** POST /api/companies/tools/dismiss-duplicate and restore-duplicate: «not the same group». */
export const GroupDuplicateDismissal = z.object({
  group1_uuid: z.string().min(1),
  group2_uuid: z.string().min(1)
});
export type GroupDuplicateDismissal = z.infer<typeof GroupDuplicateDismissal>;

/** A group in the list of pairs set aside. */
export const CleanupGroup = z.object({ uuid: z.string(), name: z.string(), logo: z.string().nullable() });
export type CleanupGroup = z.infer<typeof CleanupGroup>;

/** GET /api/companies/tools/dismissed-duplicates: the newest first. */
export const DismissedGroupDuplicates = z.object({
  dismissed: z.array(z.object({ group1: CleanupGroup, group2: CleanupGroup, created_at: Timestamp }))
});
export type DismissedGroupDuplicates = z.infer<typeof DismissedGroupDuplicates>;

/** What a moved row of the group is about. */
export const GroupMergeArea = z.enum(['members', 'subgroups', 'posts', 'photos', 'dates', 'gifts']);
export type GroupMergeArea = z.infer<typeof GroupMergeArea>;

/** The group's own fields that are filled in from the one that goes when they are empty. */
export const GroupMergeField = z.enum([
  'logo',
  'description',
  'notes',
  'website',
  'phone',
  'email',
  'org_number',
  'industry',
  'address'
]);
export type GroupMergeField = z.infer<typeof GroupMergeField>;

/**
 * What merging two groups does (or did), the preview being the same merge rolled back:
 * `merge` is deleted and everything in it is `keep`'s. GET /api/companies/tools/merge-preview
 * and POST /api/companies/tools/merge take MergeInput (keep_uuid, merge_uuid).
 */
export const GroupMergeReport = z.object({
  keep: CleanupGroup,
  merge: CleanupGroup,
  /**
   * Rows per area: `moved` now belong to `keep`; `dropped` were already in `keep` (a post
   * tagged with both, the same gift) and are deleted.
   */
  counts: z.array(z.object({ area: GroupMergeArea, moved: z.number().int(), dropped: z.number().int() })),
  /** Someone who was a member of both at the same time: one membership, from the earliest start. */
  joined: z.number().int(),
  /** `keep`'s empty fields filled in from `merge`. */
  filled: z.array(GroupMergeField),
  /** Fields both have, with different values: `keep`'s stay. */
  differ: z.array(GroupMergeField),
  /** The gift notes about both, put together in `keep`'s. */
  notes_joined: z.boolean(),
  /** `keep` becomes followed (Følg), because `merge` was. */
  followed: z.boolean()
});
export type GroupMergeReport = z.infer<typeof GroupMergeReport>;
