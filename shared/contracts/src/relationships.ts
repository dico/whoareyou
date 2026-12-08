import { z } from 'zod';
import { OptionalDate, OptionalText, Yes } from './contacts.ts';

/**
 * A kind of relationship. A row (contact, related, type) means "related is
 * contact's <name>"; seen from related, contact is their <inverse_name>.
 */
export const RelationshipType = z.object({
  id: z.number().int(),
  name: z.string(),
  inverse_name: z.string(),
  category: z.string()
});
export type RelationshipType = z.infer<typeof RelationshipType>;

/** GET /api/relationships/types */
export const RelationshipTypes = z.object({ types: z.array(RelationshipType) });
export type RelationshipTypes = z.infer<typeof RelationshipTypes>;

/**
 * POST /api/relationships: related_contact_uuid is contact_uuid's `type`
 * ("Ola is Ella's parent" = { contact: Ella, related: Ola, type: 'parent' }).
 * v1 sends the type's id, v2 its name.
 */
export const RelationshipInput = z
  .object({
    contact_uuid: z.string().min(1),
    related_contact_uuid: z.string().min(1),
    relationship_type_id: z.coerce.number().int().positive().optional(),
    type: z.string().min(1).optional(),
    notes: OptionalText(10_000).optional(),
    start_date: OptionalDate.optional(),
    end_date: OptionalDate.optional()
  })
  .refine((r) => r.relationship_type_id !== undefined || r.type !== undefined, {
    path: ['type'],
    message: 'Required'
  });
export type RelationshipInput = z.infer<typeof RelationshipInput>;

/** The answer to POST /api/relationships: the new row's id, so it can be undone. */
export const RelationshipCreated = z.object({ message: z.string(), id: z.number().int() });
export type RelationshipCreated = z.infer<typeof RelationshipCreated>;

/** PUT /api/relationships/:id. `swap` turns the direction around. */
export const RelationshipPatch = z.object({
  relationship_type_id: z.coerce.number().int().positive().optional(),
  type: z.string().min(1).optional(),
  swap: Yes.optional(),
  notes: OptionalText(10_000).optional(),
  start_date: OptionalDate.optional(),
  end_date: OptionalDate.optional()
});
export type RelationshipPatch = z.infer<typeof RelationshipPatch>;

/** Someone in the family graph: enough to draw them in the tree. */
export const GraphPerson = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  avatar: z.string().nullable(),
  birth_year: z.number().int().nullable(),
  deceased: z.boolean(),
  death_year: z.number().int().nullable()
});
export type GraphPerson = z.infer<typeof GraphPerson>;

/** One relationship: b is a's `type` (seen from b, a is the type's inverse). */
export const GraphRelationship = z.object({
  id: z.number().int(),
  a: z.string(),
  b: z.string(),
  type: z.string(),
  category: z.string(),
  /** Has an end date (a former partner, a job that ended). */
  ended: z.boolean(),
  /** The caller added it: with «Bare egne» they may change or remove only these. */
  mine: z.boolean().default(false)
});
export type GraphRelationship = z.infer<typeof GraphRelationship>;

/**
 * GET /api/relationships/graph: everyone you can see (yourself included) and
 * every relationship between them, for the tree, which picks and lays out
 * each view in the app.
 */
export const RelationshipGraph = z.object({
  self_uuid: z.string().nullable(),
  people: z.array(GraphPerson),
  relationships: z.array(GraphRelationship)
});
export type RelationshipGraph = z.infer<typeof RelationshipGraph>;
