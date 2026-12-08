// The contact overview («Kontaktoversikt»): POST /api/reports/contacts, behind v1's
// /contacts/overview and v2's table there. The client sends typed filters and columns,
// never SQL; each type is one named query piece in backend/src/domain/contacts/report.ts,
// and an unknown type is a 400. Lenient where v1's page is: numbers come from inputs as
// text, an empty mode means none, and filters carry display-only keys such as a name.
import { z } from 'zod';
import { Timestamp } from './common.ts';

export const REPORT_MAX_ROWS = 2000;
export const REPORT_MAX_FILTERS = 20;
export const REPORT_MAX_COLUMNS = 20;
/** Fields shown for each related person in one relation column. */
export const REPORT_MAX_RELATION_FIELDS = 5;

/** Text: trimmed and cut at `max`, as v1 read it. */
const Text = (max: number) =>
  z
    .string()
    .trim()
    .transform((s) => s.slice(0, max));

/** A whole number, also as text from an input; '' and null mean none. */
const Int = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.coerce.number().int().optional()
);

/** Turns a filter around: 'not' in a group, with a label, followed; 'missing' a field or a relation. */
const Mode = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.enum(['not', 'missing']).optional()
);

/** Who is in the table. All filters must hold. */
export const ReportFilter = z.discriminatedUnion('type', [
  /** Each word in the first name, last name or nickname. */
  z.object({ type: z.literal('name'), value: Text(200) }),
  z.object({
    type: z.literal('last_name'),
    value: Text(200),
    match: z.enum(['exact', 'contains']).optional()
  }),
  z.object({ type: z.literal('favorite'), mode: Mode }),
  /** Members now; `subgroups` (default yes) counts the groups below, `former` past members too. */
  z.object({
    type: z.literal('group'),
    uuid: Text(64),
    subgroups: z.boolean().optional(),
    former: z.boolean().optional(),
    mode: Mode
  }),
  z.object({ type: z.literal('label'), id: Int, mode: Mode }),
  z.object({ type: z.literal('birth_year'), from: Int, to: Int }),
  z.object({ type: z.literal('birth_month'), value: Int }),
  /** Has someone who is `role` to them, e.g. 'parent': has a parent you can see. */
  z.object({ type: z.literal('relation'), role: Text(50).pipe(z.string().min(1)), mode: Mode }),
  /**
   * Has a value: a contact field type by name ('phone', 'email' …), or one of
   * 'birthday', 'birth_year', 'address', 'photo', 'group', 'label'.
   */
  z.object({ type: z.literal('field'), field: Text(100).pipe(z.string().min(1)), mode: Mode }),
  /** Part of the city, or the postal code, of a current address. */
  z.object({ type: z.literal('city'), value: Text(200) }),
  z.object({ type: z.literal('deceased'), mode: Mode })
]);
export type ReportFilter = z.infer<typeof ReportFilter>;
export type ReportFilterInput = z.input<typeof ReportFilter>;

/** What to load for each person, on top of name, birthday and photo. */
export const ReportColumn = z.discriminatedUnion('type', [
  z.object({ type: z.literal('birthday') }),
  z.object({ type: z.literal('address') }),
  z.object({ type: z.literal('groups') }),
  z.object({ type: z.literal('labels') }),
  /** A contact field type by name. */
  z.object({ type: z.literal('field'), field: Text(100) }),
  /** The people who are `role` to each person, with these fields of theirs. */
  z.object({
    type: z.literal('relation'),
    role: Text(50),
    fields: z
      .array(Text(100))
      .default([])
      .transform((names) => names.filter(Boolean).slice(0, REPORT_MAX_RELATION_FIELDS))
  })
]);
export type ReportColumn = z.infer<typeof ReportColumn>;
export type ReportColumnInput = z.input<typeof ReportColumn>;

/** Drops what is not an object, as v1 did, and keeps the first `max`. */
const objects = (max: number) => (v: unknown) =>
  Array.isArray(v) ? v.filter((x) => x !== null && typeof x === 'object').slice(0, max) : [];

/** POST /api/reports/contacts */
export const ContactReportRequest = z.object({
  filters: z.preprocess(objects(REPORT_MAX_FILTERS), z.array(ReportFilter)),
  columns: z.preprocess(objects(REPORT_MAX_COLUMNS), z.array(ReportColumn))
});
export type ContactReportRequest = z.infer<typeof ContactReportRequest>;
/** What a client sends: both lists may be left out. */
export type ContactReportQuery = {
  filters?: ReportFilterInput[];
  columns?: ReportColumnInput[];
};

/** One value of a contact field. `id` is the field's, for changing or removing it. */
export const ReportFieldValue = z.object({
  id: z.number().int(),
  value: z.string(),
  label: z.string().nullable(),
  /** Makes a link: 'tel:', 'mailto:' … */
  protocol: z.string().nullable()
});
export type ReportFieldValue = z.infer<typeof ReportFieldValue>;

/** Values by field type name, only the types asked for and only those with a value. */
export const ReportFields = z.record(z.string(), z.array(ReportFieldValue));
export type ReportFields = z.infer<typeof ReportFields>;

/** Someone who is `role` to the person in the row. */
export const ReportRelated = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  deceased: z.boolean(),
  fields: ReportFields,
  /** Added by the signed-in user (created_by): «egne» in the role's permissions. */
  mine: z.boolean().default(false)
});
export type ReportRelated = z.infer<typeof ReportRelated>;

/** One person. address, groups, labels and relations come only when a column asks for them. */
export const ReportRow = z.object({
  uuid: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
  nickname: z.string().nullable(),
  birth_day: z.number().int().nullable(),
  birth_month: z.number().int().nullable(),
  birth_year: z.number().int().nullable(),
  deceased_date: Timestamp.nullable(),
  is_favorite: z.boolean(),
  /** Thumbnail path of the primary photo, under /uploads. */
  avatar: z.string().nullable(),
  fields: ReportFields,
  /** Added by the signed-in user (created_by): «egne» in the role's permissions. */
  mine: z.boolean().default(false),
  /** The primary (or first) current address. */
  address: z
    .object({ street: z.string(), postal_code: z.string(), city: z.string() })
    .nullable()
    .optional(),
  /** Current groups, by name. */
  groups: z.array(z.object({ uuid: z.string(), name: z.string() })).optional(),
  labels: z.array(z.object({ name: z.string(), color: z.string().nullable() })).optional(),
  /** By role, for each relation column. */
  relations: z.record(z.string(), z.array(ReportRelated)).optional()
});
export type ReportRow = z.infer<typeof ReportRow>;

/**
 * The answer: at most REPORT_MAX_ROWS people by first and last name. `total` counts
 * everyone who matched; `truncated` says some were left out.
 */
export const ContactReport = z.object({
  total: z.number().int(),
  truncated: z.boolean(),
  rows: z.array(ReportRow)
});
export type ContactReport = z.infer<typeof ContactReport>;
