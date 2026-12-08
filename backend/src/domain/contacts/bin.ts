// The bin for people (Papirkurv): who is in it, back again, or gone for good. A person
// goes to the bin with v1's DELETE /api/contacts/:uuid (deleted_at). Only people the
// caller could see before they were deleted are listed, restored or deleted
// (access.ts, contactsInBin). Deleting for good removes the person, their photos and
// fields, and their links in the other areas through those areas' own services; the
// posts and addresses stay. Files on disk go after the commit. The bin is clean-up
// (domain/auth/permissions.ts, 'cleanup'): admins, and whoever they let.
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../../config/index.js';
import { db } from '../../db.js';
import type { TrashedContact } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { unlinkAllAddresses } from '../addresses/service.ts';
import { requirePermission } from '../auth/permissions.ts';
import { leaveAllGroups } from '../groups/service.ts';
import { removeAllLabels } from '../labels/service.ts';
import { untagEverywhere } from '../posts/service.ts';
import { removeAllRelationships } from '../relationships/service.ts';
import { contactsInBin, requireMember, type MemberCtx } from './access.ts';
import { avatarColumn, toIso } from './queries.ts';

type Binned = { id: number; uuid: string };

/** GET /api/contacts/tools/trash: the newest first. */
export async function listBin(anyCtx: Ctx): Promise<{ contacts: TrashedContact[] }> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const rows = (await db('contacts')
    .modify(contactsInBin(ctx))
    .select('uuid', 'first_name', 'last_name', 'deleted_at', avatarColumn())
    .orderBy('deleted_at', 'desc')) as (Omit<TrashedContact, 'deleted_at'> & { deleted_at: Date | string })[];
  return { contacts: rows.map((r) => ({ ...r, deleted_at: toIso(r.deleted_at) })) };
}

async function findInBin(ctx: MemberCtx, uuid: string): Promise<Binned> {
  const contact = (await db('contacts').modify(contactsInBin(ctx)).where('contacts.uuid', uuid).first('id', 'uuid')) as
    | Binned
    | undefined;
  if (!contact) throw new NotFoundError('Contact not found');
  return contact;
}

/** POST /api/contacts/tools/restore/:uuid */
export async function restoreContact(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const contact = await findInBin(ctx, uuid);
  await withTx(ctx, async (tx, emit) => {
    await tx('contacts').where({ id: contact.id }).update({ deleted_at: null });
    emit('contact.restored', { uuid });
  });
}

/** DELETE /api/contacts/tools/permanent/:uuid */
export async function purgeContact(anyCtx: Ctx, uuid: string): Promise<void> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  await purge(ctx, await findInBin(ctx, uuid));
}

/** DELETE /api/contacts/tools/empty-trash: everyone in the bin the caller may see. Returns how many. */
export async function emptyBin(anyCtx: Ctx): Promise<number> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const binned = (await db('contacts').modify(contactsInBin(ctx)).select('id', 'uuid')) as Binned[];
  for (const contact of binned) await purge(ctx, contact);
  return binned.length;
}

async function purge(ctx: MemberCtx, contact: Binned): Promise<void> {
  await withTx(ctx, async (tx, emit) => {
    await tx('contact_photos').where({ contact_id: contact.id }).del();
    await tx('contact_fields').where({ contact_id: contact.id }).del();
    await removeAllLabels(tx, contact.id);
    await leaveAllGroups(tx, contact.id);
    await unlinkAllAddresses(tx, contact.id);
    await removeAllRelationships(tx, contact.id);
    await untagEverywhere(tx, contact.id);
    await tx('contacts').where({ id: contact.id }).del();
    emit('contact.purged', { uuid: contact.uuid });
  });
  await removeFolder(contact.uuid);
}

/** The person's photos on disk (uploads/contacts/<uuid>), never outside the uploads folder. */
async function removeFolder(uuid: string): Promise<void> {
  const root = path.resolve(config.uploads?.dir || '/app/uploads');
  const folder = path.resolve(root, 'contacts', uuid);
  if (!folder.startsWith(root + path.sep)) return;
  await fs.rm(folder, { recursive: true, force: true }).catch((err: Error) => {
    console.error(`[contacts] could not remove ${folder}:`, err.message);
  });
}
