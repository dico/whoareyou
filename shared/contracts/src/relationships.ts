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
