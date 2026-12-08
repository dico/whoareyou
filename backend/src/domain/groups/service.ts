// The only code that writes groups, who is in them and their photos (domain/ownership.ts;
// the tables are still called companies). v1's routes (routes/companies.js) call these too,
// so both apps follow the same rules and send the same event, group.changed.
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type {
  GroupDateInput,
  GroupDatePatch,
  GroupInput,
  GroupPatch,
  GroupPhotoInput,
  GroupType,
  MemberInput,
  MemberPatch
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, ConflictError, NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { geocodeAddress } from '../../services/geocoding.js';
import { processImage } from '../../services/image.js';
import { loadGroupTree, wouldCreateCycle } from '../../utils/group-tree.js';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember, visibleContacts, type MemberCtx } from '../contacts/access.ts';
import { findContact } from '../contacts/detail.ts';

/** A companies row as stored. */
export type GroupRow = {
  id: number;
  uuid: string;
  tenant_id: number;
  name: string;
  type: string;
  description: string | null;
  parent_id: number | null;
  industry: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  org_number: string | null;
  logo_path: string | null;
  address: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
  is_followed: number | boolean;
  /** «Vis familier» (migration 110); null follows the kind of group. */
  show_families: number | boolean | null;
  /** Who made it (migration 097); null for older groups. */
  created_by: number | null;
};

/** The group, or 404 with v1's message. Groups belong to the whole family. */
export async function findGroup(ctx: MemberCtx, uuid: string): Promise<GroupRow> {
  const group = (await db('companies').where({ uuid, tenant_id: ctx.tenantId }).first()) as GroupRow | undefined;
  if (!group) throw new NotFoundError('Company not found');
  return group;
}

/**
 * The parent's id for a parent uuid: null for the top, undefined to leave it. A group
 * cannot be put under itself or one of its own subgroups.
 */
async function parentIdFor(ctx: MemberCtx, parentUuid: string | null | undefined, groupId?: number) {
  if (parentUuid === undefined) return undefined;
  if (parentUuid === null) return null;
  const parent = (await db('companies').where({ uuid: parentUuid, tenant_id: ctx.tenantId }).first('id')) as
    | { id: number }
    | undefined;
  if (!parent) throw new NotFoundError('Parent group not found');
  if (groupId !== undefined && wouldCreateCycle(await loadGroupTree(ctx.tenantId), groupId, parent.id)) {
    throw new AppError('A group cannot be placed under itself or one of its subgroups', 400);
  }
  return parent.id;
}

/**
 * Where an address is (Nominatim), as the columns: the group's pin on the map. No address,
 * or one that is not found, has no pin. Off in the tests (GEOCODING=off).
 */
async function placeOf(address: string | null): Promise<{ latitude: number | null; longitude: number | null }> {
  if (!address) return { latitude: null, longitude: null };
  try {
    const found = (await geocodeAddress(address, null, null, null)) as { latitude: number; longitude: number } | null;
    return found ?? { latitude: null, longitude: null };
  } catch {
    return { latitude: null, longitude: null };
  }
}

/** POST /api/companies. A type that is not known becomes 'company', as in v1. */
export async function createGroup(anyCtx: Ctx, input: GroupInput) {
  const ctx = requireMember(anyCtx);
  const parentId = await parentIdFor(ctx, input.parent_uuid ?? null);
  const uuid = randomUUID();
  const place = input.address ? await placeOf(input.address) : null;
  return withTx(ctx, async (tx, emit) => {
    const [id] = (await tx('companies').insert({
      uuid,
      tenant_id: ctx.tenantId,
      name: input.name,
      type: input.type ?? 'company',
      description: input.description ?? null,
      parent_id: parentId,
      industry: input.industry ?? null,
      website: input.website ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      notes: input.notes ?? null,
      org_number: input.org_number ?? null,
      address: input.address ?? null,
      ...place,
      created_by: ctx.userId
    })) as [number];
    emit('group.changed', { uuid });
    return { id, uuid, name: input.name };
  });
}

const PATCHABLE = [
  'name',
  'type',
  'description',
  'industry',
  'website',
  'phone',
  'email',
  'notes',
  'org_number',
  'address',
  'latitude',
  'longitude',
  'is_followed',
  'show_families'
] as const;

/** PUT /api/companies/:uuid: only what is sent changes, «Følg» included. */
export async function updateGroup(anyCtx: Ctx, uuid: string, patch: GroupPatch): Promise<void> {
  const ctx = requireMember(anyCtx);
  const group = await findGroup(ctx, uuid);
  const changes: Record<string, unknown> = {};
  for (const key of PATCHABLE) {
    if (patch[key] !== undefined) changes[key] = patch[key];
  }
  const parentId = await parentIdFor(ctx, patch.parent_uuid, group.id);
  if (parentId !== undefined) changes.parent_id = parentId;
  // A new address without coordinates (v2) is looked up; v1 sends the ones it found.
  if (
    patch.address !== undefined &&
    patch.address !== group.address &&
    patch.latitude === undefined &&
    patch.longitude === undefined
  ) {
    Object.assign(changes, await placeOf(patch.address));
  }
  if (!Object.keys(changes).length) return;
  await withTx(ctx, async (tx, emit) => {
    await tx('companies')
      .where({ id: group.id })
      .update({ ...changes, updated_at: db.fn.now() });
    emit('group.changed', { uuid });
  });
}

/** DELETE /api/companies/:uuid. Subgroups move up one level instead of being left without a parent. */
export async function deleteGroup(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  const group = await findGroup(ctx, uuid);
  // «Egne»: groups made before migration 097 have no maker and are nobody's own.
  await requirePermission(ctx, 'groups.delete', group);
  await withTx(ctx, async (tx, emit) => {
    await tx('companies')
      .where({ parent_id: group.id, tenant_id: ctx.tenantId })
      .update({ parent_id: group.parent_id ?? null });
    await tx('contact_companies').where({ company_id: group.id }).del();
    await tx('companies').where({ id: group.id }).del();
    emit('group.changed', { uuid });
  });
}

/** POST /api/companies/:uuid/logo, with the uploaded file. Answers with the stored path. */
export async function setLogo(anyCtx: Ctx, uuid: string, upload: string): Promise<string> {
  const ctx = requireMember(anyCtx);
  const group = await findGroup(ctx, uuid);
  const processed = (await processImage(upload, `companies/${group.uuid}`, `logo_${Date.now()}`)) as {
    filePath: string;
  };
  await withTx(ctx, async (tx, emit) => {
    await tx('companies').where({ id: group.id }).update({ logo_path: processed.filePath });
    emit('group.changed', { uuid });
  });
  return processed.filePath;
}

/**
 * POST /api/companies/:uuid/employees: the person is a member. One current membership
 * per group, and a past one (with an end date) once per start date. Only people the
 * caller can see can be added.
 */
export async function addMember(anyCtx: Ctx, uuid: string, input: MemberInput): Promise<number> {
  const ctx = requireMember(anyCtx);
  const group = await findGroup(ctx, uuid);
  const contact = await findContact(ctx, input.contact_uuid);
  return withTx(ctx, async (tx, emit) => {
    const same = tx('contact_companies').where({ contact_id: contact.id, company_id: group.id });
    const existing = input.end_date
      ? await same
          .where((q) => (input.start_date ? q.where('start_date', input.start_date) : q.whereNull('start_date')))
          .whereNotNull('end_date')
          .first('id')
      : await same.whereNull('end_date').first('id');
    if (existing) throw new ConflictError('Already a member');
    const [linkId] = (await tx('contact_companies').insert({
      contact_id: contact.id,
      company_id: group.id,
      tenant_id: ctx.tenantId,
      title: input.title ?? null,
      start_date: input.start_date ?? null,
      end_date: input.end_date ?? null
    })) as [number];
    emit('group.changed', { uuid });
    return linkId;
  });
}

/** A membership whose person the caller can see, with its group's uuid; otherwise 404. */
async function findLink(ctx: MemberCtx, linkId: number) {
  const link = (await db('contact_companies')
    .join('contacts', 'contact_companies.contact_id', 'contacts.id')
    .join('companies', 'contact_companies.company_id', 'companies.id')
    .where({ 'contact_companies.id': linkId, 'contact_companies.tenant_id': ctx.tenantId })
    .modify(visibleContacts(ctx))
    .first('contact_companies.id', 'companies.uuid as group_uuid')) as { id: number; group_uuid: string } | undefined;
  if (!link) throw new NotFoundError('Link not found');
  return link;
}

/** PUT /api/companies/employees/:linkId: role and dates. An end date makes it a past membership. */
export async function updateMember(anyCtx: Ctx, linkId: number, patch: MemberPatch): Promise<void> {
  const ctx = requireMember(anyCtx);
  const link = await findLink(ctx, linkId);
  const changes: Record<string, unknown> = {};
  for (const key of ['title', 'start_date', 'end_date'] as const) {
    if (patch[key] !== undefined) changes[key] = patch[key];
  }
  if (!Object.keys(changes).length) return;
  await withTx(ctx, async (tx, emit) => {
    await tx('contact_companies').where({ id: link.id }).update(changes);
    emit('group.changed', { uuid: link.group_uuid });
  });
}

/** DELETE /api/companies/employees/:linkId */
export async function removeMember(anyCtx: Ctx, linkId: number): Promise<void> {
  const ctx = requireMember(anyCtx);
  const link = await findLink(ctx, linkId);
  await withTx(ctx, async (tx, emit) => {
    await tx('contact_companies').where({ id: link.id }).del();
    emit('group.changed', { uuid: link.group_uuid });
  });
}

/** POST /api/companies/:uuid/photos, with the uploaded file. */
export async function addPhoto(anyCtx: Ctx, uuid: string, upload: string, input: GroupPhotoInput) {
  const ctx = requireMember(anyCtx);
  const group = await findGroup(ctx, uuid);
  const processed = (await processImage(upload, `companies/${group.uuid}`, `photo_${Date.now()}`)) as {
    filePath: string;
    thumbnailPath: string;
  };
  return withTx(ctx, async (tx, emit) => {
    const [id] = (await tx('company_photos').insert({
      company_id: group.id,
      tenant_id: ctx.tenantId,
      file_path: processed.filePath,
      thumbnail_path: processed.thumbnailPath,
      is_primary: false,
      caption: input.caption ?? null,
      taken_at: input.taken_at ?? null
    })) as [number];
    emit('group.changed', { uuid });
    return { id, file_path: processed.filePath, thumbnail_path: processed.thumbnailPath };
  });
}

async function findPhoto(ctx: MemberCtx, photoId: number) {
  const photo = (await db('company_photos')
    .join('companies', 'company_photos.company_id', 'companies.id')
    .where({ 'company_photos.id': photoId, 'company_photos.tenant_id': ctx.tenantId })
    .first('company_photos.id', 'company_photos.company_id', 'companies.uuid as group_uuid')) as
    | { id: number; company_id: number; group_uuid: string }
    | undefined;
  if (!photo) throw new NotFoundError('Photo not found');
  return photo;
}

/** PUT /api/companies/photos/:photoId/primary */
export async function setPrimaryPhoto(anyCtx: Ctx, photoId: number): Promise<void> {
  const ctx = requireMember(anyCtx);
  const photo = await findPhoto(ctx, photoId);
  await withTx(ctx, async (tx, emit) => {
    await tx('company_photos').where({ company_id: photo.company_id }).update({ is_primary: false });
    await tx('company_photos').where({ id: photo.id }).update({ is_primary: true });
    emit('group.changed', { uuid: photo.group_uuid });
  });
}

/** DELETE /api/companies/photos/:photoId */
export async function removePhoto(anyCtx: Ctx, photoId: number): Promise<void> {
  const ctx = requireMember(anyCtx);
  const photo = await findPhoto(ctx, photoId);
  await withTx(ctx, async (tx, emit) => {
    await tx('company_photos').where({ id: photo.id }).del();
    emit('group.changed', { uuid: photo.group_uuid });
  });
}

/**
 * POST /api/companies/import-from-label: a new group with these people as members. The
 * route reads the label and removes it afterwards when asked (labels are their own area).
 */
export async function groupFromPeople(
  anyCtx: Ctx,
  input: { name: string; type: GroupType | undefined; contactIds: readonly number[] }
) {
  const ctx = requireMember(anyCtx);
  const uuid = randomUUID();
  return withTx(ctx, async (tx, emit) => {
    const [id] = (await tx('companies').insert({
      uuid,
      tenant_id: ctx.tenantId,
      name: input.name,
      type: input.type ?? 'other',
      created_by: ctx.userId
    })) as [number];
    if (input.contactIds.length) {
      await tx('contact_companies').insert(
        input.contactIds.map((contactId) => ({ contact_id: contactId, company_id: id, tenant_id: ctx.tenantId }))
      );
    }
    emit('group.changed', { uuid });
    return { uuid, name: input.name, member_count: input.contactIds.length };
  });
}

/** Takes a person out of every group, in the caller's transaction (deleted for good, domain/contacts/bin.ts). */
export async function leaveAllGroups(tx: Knex.Transaction, contactId: number): Promise<void> {
  await tx('contact_companies').where({ contact_id: contactId }).del();
}

// ── The group's own dates (group_dates) ─────────────────────────────────────

/** POST /api/companies/:uuid/dates: «Juleavslutning» on a day, maybe at a time. Answers with the id. */
export async function addDate(anyCtx: Ctx, uuid: string, input: GroupDateInput): Promise<number> {
  const ctx = requireMember(anyCtx);
  const group = await findGroup(ctx, uuid);
  return withTx(ctx, async (tx, emit) => {
    const [id] = (await tx('group_dates').insert({
      tenant_id: ctx.tenantId,
      company_id: group.id,
      title: input.title,
      date: input.date,
      time: input.time ?? null,
      note: input.note ?? null,
      created_by: ctx.userId
    })) as [number];
    emit('group.changed', { uuid });
    return id;
  });
}

/** A date in one of the family's groups, with its group's uuid; otherwise 404. */
async function findDate(ctx: MemberCtx, dateId: number) {
  const date = (await db('group_dates')
    .join('companies', 'group_dates.company_id', 'companies.id')
    .where({ 'group_dates.id': dateId, 'group_dates.tenant_id': ctx.tenantId })
    .first('group_dates.id', 'companies.uuid as group_uuid')) as { id: number; group_uuid: string } | undefined;
  if (!date) throw new NotFoundError('Date not found');
  return date;
}

/** PUT /api/companies/dates/:dateId: only what is sent changes. */
export async function updateDate(anyCtx: Ctx, dateId: number, patch: GroupDatePatch): Promise<void> {
  const ctx = requireMember(anyCtx);
  const date = await findDate(ctx, dateId);
  const changes: Record<string, unknown> = {};
  for (const key of ['title', 'date', 'time', 'note'] as const) {
    if (patch[key] !== undefined) changes[key] = patch[key];
  }
  if (!Object.keys(changes).length) return;
  await withTx(ctx, async (tx, emit) => {
    await tx('group_dates')
      .where({ id: date.id })
      .update({ ...changes, updated_at: db.fn.now() });
    emit('group.changed', { uuid: date.group_uuid });
  });
}

/** DELETE /api/companies/dates/:dateId */
export async function removeDate(anyCtx: Ctx, dateId: number): Promise<void> {
  const ctx = requireMember(anyCtx);
  const date = await findDate(ctx, dateId);
  await withTx(ctx, async (tx, emit) => {
    await tx('group_dates').where({ id: date.id }).del();
    emit('group.changed', { uuid: date.group_uuid });
  });
}
