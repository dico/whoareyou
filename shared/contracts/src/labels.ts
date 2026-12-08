// Labels («Merkelapper»): tags on people, with a colour. Admins keep them under Innstillinger:
// who has a label, moving or copying people between labels, and making a label into a group.
// v1's routes (backend/src/routes/labels.js); a label in the category 'interest' is shown as
// an interest on v1's person page.
import { z } from 'zod';

/** A label as v1 stores it. */
export const LabelBase = z.object({
  id: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
  category: z.string().nullable()
});
export type LabelBase = z.infer<typeof LabelBase>;

/** One label in GET /api/labels, with how many people have it. */
export const Label = LabelBase.extend({ contact_count: z.coerce.number().int() });
export type Label = z.infer<typeof Label>;

/** GET /api/labels, by name. */
export const Labels = z.object({ labels: z.array(Label) });
export type Labels = z.infer<typeof Labels>;

/** Someone with the label. */
export const LabelPerson = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  avatar: z.string().nullable()
});
export type LabelPerson = z.infer<typeof LabelPerson>;

/** GET /api/labels/:id/contacts: the label and the people with it you can see, by first name. */
export const LabelPeople = z.object({ label: LabelBase, contacts: z.array(LabelPerson) });
export type LabelPeople = z.infer<typeof LabelPeople>;

/** POST /api/labels and PUT /api/labels/:id. */
export const LabelInput = z.object({
  name: z.string().trim().min(1).max(100),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/)
});
export type LabelInput = z.infer<typeof LabelInput>;

/** POST /api/labels and PUT /api/labels/:id answer with the label. */
export const LabelSaved = z.object({ label: LabelBase });
export type LabelSaved = z.infer<typeof LabelSaved>;

/** POST /api/companies/import-from-label answers with the new group. */
export const GroupFromLabelCreated = z.object({ uuid: z.string() });
export type GroupFromLabelCreated = z.infer<typeof GroupFromLabelCreated>;
