// The only code that writes to the contact tables (domain/ownership.ts):
// people, their contact fields and who looked at them. v1's routes call these
// too, so both apps follow the same rules and send the same events.
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type {
  ContactField,
  ContactFieldInput,
  ContactFieldPatch,
  ContactInput,
  ContactPatch
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, NotFoundError } from '../../platform/errors.ts';
import { withTx, type Emit } from '../../platform/tx.ts';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember, type MemberCtx } from './access.ts';
import { findContact, type ContactRow } from './detail.ts';

/** The columns a person's own form can change. */
function columnsOf(input: ContactPatch): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/** POST /api/contacts */
export async function createContact(anyCtx: Ctx, input: ContactInput): Promise<ContactRow> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'contacts.create');
  return withTx(ctx, (tx, emit) => insertContact(tx, emit, ctx, input));
}

/**
 * A new person in the caller's transaction: POST /api/contacts, and the person a new
 * household member gets (domain/auth/members.ts).
 */
export async function insertContact(
  tx: Knex.Transaction,
  emit: Emit,
  ctx: MemberCtx,
  input: ContactInput
): Promise<ContactRow> {
  const uuid = randomUUID();
  const [id] = await tx('contacts').insert({
    ...columnsOf(input),
    uuid,
    tenant_id: ctx.tenantId,
    created_by: ctx.userId,
    is_favorite: input.is_favorite ?? false,
    is_sensitive: input.is_sensitive ?? false,
    visibility: input.visibility ?? 'shared'
  });
  const created = columnsOf(input);
  if (created.deceased_date) await syncPassedAway(tx, ctx, id as number, created.deceased_date as string);
  emit('contact.created', { uuid });
  return (await tx('contacts').where({ id }).first()) as ContactRow;
}

/** PUT /api/contacts/:uuid: only what is sent changes. */
export async function updateContact(anyCtx: Ctx, uuid: string, patch: ContactPatch): Promise<ContactRow> {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, uuid);
  await requirePermission(ctx, 'contacts.edit', contact);
  const changes = columnsOf(patch);
  if (!Object.keys(changes).length) return contact;
  return withTx(ctx, async (tx, emit) => {
    await tx('contacts').where({ id: contact.id }).update(changes);
    if ('deceased_date' in changes) await syncPassedAway(tx, ctx, contact.id, changes.deceased_date as string | null);
    emit('contact.updated', { uuid });
    return (await tx('contacts').where({ id: contact.id }).first()) as ContactRow;
  });
}

/**
 * The date of death and the «Gikk bort» life event go together, both ways: the event sets the
 * date (routes/life-events.js), and a date set in «Rediger» makes the event or moves it (11 Dec
 * 2026: a date in the form made no event). Cleared, the event goes too, unless someone wrote
 * something in it or linked others to it.
 */
async function syncPassedAway(tx: Knex.Transaction, ctx: MemberCtx, contactId: number, date: string | null) {
  const type = (await tx('life_event_types')
    .where({ name: 'passed_away' })
    .where((w) => w.whereNull('tenant_id').orWhere('tenant_id', ctx.tenantId))
    .first('id')) as { id: number } | undefined;
  if (!type) return;
  const events = (await tx('life_events')
    .where({ tenant_id: ctx.tenantId, contact_id: contactId, event_type_id: type.id })
    .select('id', 'description')) as { id: number; description: string | null }[];
  if (date) {
    if (events.length) {
      await tx('life_events').whereIn('id', events.map((e) => e.id)).update({ event_date: date });
    } else {
      await tx('life_events').insert({
        uuid: randomUUID(),
        tenant_id: ctx.tenantId,
        contact_id: contactId,
        event_type_id: type.id,
        event_date: date,
        description: null,
        remind_annually: false,
        created_by: ctx.userId
      });
    }
    return;
  }
  for (const event of events) {
    if (event.description?.trim()) continue;
    const linked = await tx('life_event_contacts').where({ life_event_id: event.id }).first('life_event_id');
    if (!linked) await tx('life_events').where({ id: event.id }).del();
  }
}

function fieldById(q: Knex | Knex.Transaction, id: number): Promise<ContactField> {
  return q('contact_fields')
    .join('contact_field_types', 'contact_fields.field_type_id', 'contact_field_types.id')
    .where('contact_fields.id', id)
    .select(
      'contact_fields.id',
      'contact_fields.value',
      'contact_fields.label',
      'contact_field_types.name as type',
      'contact_field_types.icon',
      'contact_field_types.protocol'
    )
    .first() as Promise<ContactField>;
}

async function requireFieldType(ctx: MemberCtx, id: number): Promise<void> {
  const type = await db('contact_field_types')
    .where({ id })
    .where((w) => w.whereNull('tenant_id').orWhere('tenant_id', ctx.tenantId))
    .first('id');
  if (!type) throw new AppError('Invalid field type', 400);
}

/** POST /api/contacts/:uuid/fields: added last. */
export async function addField(anyCtx: Ctx, uuid: string, input: ContactFieldInput): Promise<ContactField> {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, uuid);
  await requirePermission(ctx, 'contacts.edit', contact);
  await requireFieldType(ctx, input.field_type_id);
  return withTx(ctx, async (tx, emit) => {
    const [{ maxSort }] = (await tx('contact_fields')
      .where({ contact_id: contact.id })
      .max('sort_order as maxSort')) as [{ maxSort: number | null }];
    const [id] = await tx('contact_fields').insert({
      contact_id: contact.id,
      tenant_id: ctx.tenantId,
      field_type_id: input.field_type_id,
      value: input.value,
      label: input.label ?? null,
      sort_order: (maxSort ?? 0) + 1
    });
    emit('contact.updated', { uuid });
    return fieldById(tx, id as number);
  });
}

async function findField(ctx: MemberCtx, contactId: number, fieldId: number) {
  const field = (await db('contact_fields')
    .where({ id: fieldId, contact_id: contactId, tenant_id: ctx.tenantId })
    .first('id')) as { id: number } | undefined;
  if (!field) throw new NotFoundError('Field not found');
  return field;
}

/** PUT /api/contacts/:uuid/fields/:fieldId */
export async function updateField(
  anyCtx: Ctx,
  uuid: string,
  fieldId: number,
  patch: ContactFieldPatch
): Promise<ContactField> {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, uuid);
  await requirePermission(ctx, 'contacts.edit', contact);
  const field = await findField(ctx, contact.id, fieldId);
  if (patch.field_type_id !== undefined) await requireFieldType(ctx, patch.field_type_id);
  const changes: Record<string, unknown> = {};
  if (patch.value !== undefined) changes.value = patch.value;
  if (patch.label !== undefined) changes.label = patch.label;
  if (patch.field_type_id !== undefined) changes.field_type_id = patch.field_type_id;
  if (!Object.keys(changes).length) return fieldById(db, field.id);
  return withTx(ctx, async (tx, emit) => {
    await tx('contact_fields').where({ id: field.id }).update(changes);
    emit('contact.updated', { uuid });
    return fieldById(tx, field.id);
  });
}

/** DELETE /api/contacts/:uuid/fields/:fieldId */
export async function removeField(anyCtx: Ctx, uuid: string, fieldId: number): Promise<void> {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, uuid);
  await requirePermission(ctx, 'contacts.edit', contact);
  const field = await findField(ctx, contact.id, fieldId);
  await withTx(ctx, async (tx, emit) => {
    await tx('contact_fields').where({ id: field.id }).del();
    emit('contact.updated', { uuid });
  });
}

/**
 * Remembers that the caller opened the person: per user (the "recently viewed"
 * list) and on the person (kept for a household-wide list later). Best effort:
 * a failure is logged and never fails the page.
 */
export function recordView(ctx: MemberCtx, contactId: number): void {
  db('contacts')
    .where({ id: contactId })
    .update({ last_viewed_at: db.fn.now() })
    .catch((err: Error) => console.error('contacts.last_viewed_at update failed:', err.message));
  db.raw(
    `INSERT INTO contact_views (user_id, contact_id, tenant_id, viewed_at)
     VALUES (?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE viewed_at = NOW()`,
    [ctx.userId, contactId, ctx.tenantId]
  ).catch((err: Error) => console.error('contact_views upsert failed:', err.message));
}

/** Stored picture files (services/image.js) for a new profile picture. */
export type ProfilePhotoFiles = { filePath: string; mediumPath: string; thumbnailPath: string };

/**
 * A new profile picture, made the one in use: a piece of a photo the person is tagged in
 * (domain/photos, «Bruk som profilbilde»). `photoTagId` points back at the tag, so the
 * whole photo can be found from the picture. The caller has checked «Endre personer».
 */
export async function addProfilePhoto(
  ctx: MemberCtx,
  contact: Pick<ContactRow, 'id' | 'uuid'>,
  files: ProfilePhotoFiles,
  photoTagId: number | null
): Promise<{ id: number; file_path: string; thumbnail_path: string; is_primary: boolean }> {
  return withTx(ctx, async (tx, emit) => {
    const count = (await tx('contact_photos').where({ contact_id: contact.id }).count('id as n').first()) as
      | { n: number | string }
      | undefined;
    await tx('contact_photos').where({ contact_id: contact.id }).update({ is_primary: false });
    const [id] = (await tx('contact_photos').insert({
      contact_id: contact.id,
      tenant_id: ctx.tenantId,
      file_path: files.filePath,
      medium_path: files.mediumPath,
      thumbnail_path: files.thumbnailPath,
      is_primary: true,
      sort_order: Number(count?.n ?? 0),
      photo_tag_id: photoTagId
    })) as [number];
    emit('contact.updated', { uuid: contact.uuid });
    return { id, file_path: files.filePath, thumbnail_path: files.thumbnailPath, is_primary: true };
  });
}

/**
 * Marks people as in touch now (contacts.last_contacted_at), when a post tags
 * them or is imported about them. Runs in the caller's transaction.
 */
export async function markMentioned(tx: Knex | Knex.Transaction, contactIds: readonly number[]): Promise<void> {
  if (!contactIds.length) return;
  await tx('contacts').whereIn('id', contactIds).update({ last_contacted_at: tx.fn.now() });
}
