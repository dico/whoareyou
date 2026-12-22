// The only code that writes addresses and who lives where (domain/ownership.ts).
// An address is shared by everyone who lives there; contact_addresses links a
// person to it, with their own label and moving dates.
//
// Addresses are part of a person, so every change is «Endre personer» ('contacts.edit',
// domain/auth/permissions.ts) for each person it changes: the one person for their own link
// and label, and everyone linked to the address when the address itself changes.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type { AddressInput, AddressLink, AddressPatch, AddressStayPatch } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, NotFoundError, ValidationError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { geocodeAddress } from '../../services/geocoding.js';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember, type MemberCtx } from '../contacts/access.ts';
import { findContact } from '../contacts/detail.ts';

type AddressRow = {
  id: number;
  street: string | null;
  street2: string | null;
  postal_code: string | null;
  city: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
};

/** Coordinates for the map, or nulls. Never fails a save: the map can wait. */
async function coordinatesOf(a: Pick<AddressRow, 'street' | 'postal_code' | 'city' | 'country'>) {
  try {
    const coords = (await geocodeAddress(a.street, a.postal_code, a.city, a.country)) as {
      latitude: number;
      longitude: number;
    } | null;
    if (coords) return { latitude: coords.latitude, longitude: coords.longitude, geocoded_at: db.fn.now() };
  } catch {
    // offline or rate limited
  }
  return null;
}

async function findAddress(ctx: MemberCtx, id: number): Promise<AddressRow> {
  const address = (await db('addresses').where({ id, tenant_id: ctx.tenantId }).first()) as
    | AddressRow
    | undefined;
  if (!address) throw new NotFoundError('Address not found');
  return address;
}

/** Everyone linked to the address, for the event. */
async function residentsOf(ctx: MemberCtx, addressId: number): Promise<string[]> {
  const rows = (await db('contact_addresses')
    .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
    .where({ 'contact_addresses.address_id': addressId, 'contact_addresses.tenant_id': ctx.tenantId })
    .distinct('contacts.uuid')) as { uuid: string }[];
  return rows.map((r) => r.uuid);
}

/**
 * 'contacts.edit' for everyone linked to the address, also those who moved out and those the
 * caller cannot see: the address is theirs too. An address nobody lives at asks in general.
 */
async function requireEditAddress(ctx: MemberCtx, addressId: number): Promise<void> {
  const people = (await db('contact_addresses')
    .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
    .where({ 'contact_addresses.address_id': addressId, 'contact_addresses.tenant_id': ctx.tenantId })
    .distinct('contacts.id', 'contacts.created_by')) as { id: number; created_by: number | null }[];
  if (!people.length) return requirePermission(ctx, 'contacts.edit');
  for (const person of people) await requirePermission(ctx, 'contacts.edit', person);
}

/**
 * One main home per person: the other addresses of theirs stop being primary. Called in the
 * transaction that makes `linkId` the primary one.
 */
async function onlyPrimary(tx: Knex.Transaction, ctx: MemberCtx, contactId: number, linkId: number) {
  await tx('contact_addresses')
    .where({ contact_id: contactId, tenant_id: ctx.tenantId })
    .whereNot('id', linkId)
    .update({ is_primary: false });
}

/** POST /api/addresses: a new address where the person lives. */
export async function addAddress(anyCtx: Ctx, input: AddressInput) {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, input.contact_uuid);
  await requirePermission(ctx, 'contacts.edit', contact);
  const fields = {
    street: input.street,
    street2: input.street2 ?? null,
    postal_code: input.postal_code ?? null,
    city: input.city ?? null,
    country: input.country ?? null
  };
  const coords = await coordinatesOf(fields);
  return withTx(ctx, async (tx, emit) => {
    const [id] = (await tx('addresses').insert({
      tenant_id: ctx.tenantId,
      ...fields,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      geocoded_at: coords?.geocoded_at ?? null
    })) as [number];
    const primary = input.is_primary ?? true;
    const [linkId] = (await tx('contact_addresses').insert({
      contact_id: contact.id,
      address_id: id,
      tenant_id: ctx.tenantId,
      label: input.label ?? 'Home',
      is_primary: primary,
      moved_in_at: input.moved_in_at ?? null
    })) as [number];
    if (primary) await onlyPrimary(tx, ctx, contact.id, linkId);
    emit('address.changed', { addressId: id, uuids: [contact.uuid] });
    return {
      id,
      street: fields.street,
      city: fields.city,
      postal_code: fields.postal_code,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null
    };
  });
}

/**
 * PUT /api/addresses/:addressId: the address for everyone who lives there,
 * and the person's own label when contact_uuid is sent.
 */
export async function updateAddress(anyCtx: Ctx, addressId: number, patch: AddressPatch): Promise<void> {
  const ctx = requireMember(anyCtx);
  const address = await findAddress(ctx, addressId);
  const changes: Record<string, unknown> = {};
  for (const key of ['street', 'street2', 'postal_code', 'city', 'country'] as const) {
    if (patch[key] !== undefined) changes[key] = patch[key];
  }
  const moved = ['street', 'postal_code', 'city', 'country'].some((k) => k in changes);
  const coords = moved ? await coordinatesOf({ ...address, ...changes }) : null;
  if (coords) Object.assign(changes, coords);
  const contact =
    patch.label !== undefined && patch.contact_uuid ? await findContact(ctx, patch.contact_uuid) : null;
  if (!Object.keys(changes).length && !contact) return;
  if (contact) await requirePermission(ctx, 'contacts.edit', contact);
  if (Object.keys(changes).length) await requireEditAddress(ctx, address.id);

  await withTx(ctx, async (tx, emit) => {
    if (Object.keys(changes).length) await tx('addresses').where({ id: address.id }).update(changes);
    if (contact) {
      await tx('contact_addresses')
        .where({ contact_id: contact.id, address_id: address.id, tenant_id: ctx.tenantId })
        .update({ label: patch.label });
    }
    emit('address.changed', { addressId: address.id, uuids: await residentsOf(ctx, address.id) });
  });
}

/** Moving out comes after moving in (either may be unknown). */
function checkStay(movedIn: string | null | undefined, movedOut: string | null | undefined): void {
  if (movedIn && movedOut && movedOut < movedIn) {
    throw new ValidationError('Moved out before moving in', { moved_out_at: 'Before moving in' });
  }
}

/**
 * POST /api/addresses/link: the person lives at an address that is already there, or lived
 * there before (`moved_out_at`). Only one stay at a time can be where they live now.
 */
export async function linkAddress(anyCtx: Ctx, input: AddressLink) {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, input.contact_uuid);
  await requirePermission(ctx, 'contacts.edit', contact);
  const address = await findAddress(ctx, input.address_id);
  checkStay(input.moved_in_at, input.moved_out_at);
  const movedOut = input.moved_out_at ?? null;
  return withTx(ctx, async (tx, emit) => {
    const existing = movedOut
      ? null
      : await tx('contact_addresses')
          .where({ contact_id: contact.id, address_id: address.id })
          .whereNull('moved_out_at')
          .first('id');
    if (existing) throw new AppError('Contact already linked to this address', 409);
    const primary = !movedOut && (input.is_primary ?? true);
    const [linkId] = (await tx('contact_addresses').insert({
      contact_id: contact.id,
      address_id: address.id,
      tenant_id: ctx.tenantId,
      label: input.label ?? 'Home',
      is_primary: primary,
      moved_in_at: input.moved_in_at ?? null,
      moved_out_at: movedOut
    })) as [number];
    if (primary) await onlyPrimary(tx, ctx, contact.id, linkId);
    emit('address.changed', { addressId: address.id, uuids: [contact.uuid] });
    return {
      street: address.street,
      city: address.city,
      postal_code: address.postal_code,
      latitude: address.latitude,
      longitude: address.longitude
    };
  });
}

/**
 * Moving out (a date, today when left out), moving back in (null), or
 * removing the link altogether. 404 when there is nothing to change.
 */
async function changeLink(
  anyCtx: Ctx,
  contactUuid: string,
  addressId: number,
  change: { movedOutAt: string | null } | 'remove'
): Promise<void> {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, contactUuid);
  await requirePermission(ctx, 'contacts.edit', contact);
  await withTx(ctx, async (tx, emit) => {
    const link = tx('contact_addresses').where({
      contact_id: contact.id,
      address_id: addressId,
      tenant_id: ctx.tenantId
    });
    let n: number;
    if (change === 'remove') {
      n = await link.del();
      if (!n) throw new NotFoundError('Link not found');
    } else if (change.movedOutAt === null) {
      n = await link.whereNotNull('moved_out_at').update({ moved_out_at: null });
      if (!n) throw new NotFoundError('Link not found or not moved out');
    } else {
      n = await link.whereNull('moved_out_at').update({ moved_out_at: change.movedOutAt });
      if (!n) throw new NotFoundError('Link not found or already moved out');
    }
    emit('address.changed', { addressId, uuids: [contact.uuid] });
  });
}

/**
 * PATCH /api/addresses/residents/:linkId: when the person moved in and out of the address
 * (the address page and the person's address sheet), their label (the kind: «Hytte»), and
 * making it their main home. Moving back in a second time to the same address is refused like
 * linking it twice.
 */
export async function changeResident(anyCtx: Ctx, linkId: number, patch: AddressStayPatch): Promise<void> {
  const ctx = requireMember(anyCtx);
  if (!Number.isInteger(linkId)) throw new NotFoundError('Link not found');
  const link = (await db('contact_addresses')
    .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
    .where({ 'contact_addresses.id': linkId, 'contact_addresses.tenant_id': ctx.tenantId })
    .first(
      'contact_addresses.address_id',
      'contacts.uuid',
      db.raw("DATE_FORMAT(contact_addresses.moved_in_at, '%Y-%m-%d') as moved_in_at"),
      db.raw("DATE_FORMAT(contact_addresses.moved_out_at, '%Y-%m-%d') as moved_out_at")
    )) as
    | { address_id: number; uuid: string; moved_in_at: string | null; moved_out_at: string | null }
    | undefined;
  if (!link) throw new NotFoundError('Link not found');
  // Someone the caller cannot see is not there for them
  const contact = await findContact(ctx, link.uuid);
  await requirePermission(ctx, 'contacts.edit', contact);

  const changes: Record<string, unknown> = {};
  if (patch.moved_in_at !== undefined) changes.moved_in_at = patch.moved_in_at;
  if (patch.moved_out_at !== undefined) changes.moved_out_at = patch.moved_out_at;
  if (patch.label !== undefined) changes.label = patch.label;
  if (patch.is_primary) changes.is_primary = true;
  if (!Object.keys(changes).length) return;
  const movedIn = patch.moved_in_at !== undefined ? patch.moved_in_at : link.moved_in_at;
  const movedOut = patch.moved_out_at !== undefined ? patch.moved_out_at : link.moved_out_at;
  checkStay(movedIn, movedOut);
  // The main home is where they live now
  if (patch.is_primary && movedOut) {
    throw new ValidationError('Moved out, so not the main home', { is_primary: 'Moved out' });
  }

  await withTx(ctx, async (tx, emit) => {
    if (patch.is_primary) await onlyPrimary(tx, ctx, contact.id, linkId);
    if (patch.moved_out_at === null && link.moved_out_at) {
      const living = await tx('contact_addresses')
        .where({ contact_id: contact.id, address_id: link.address_id })
        .whereNull('moved_out_at')
        .whereNot('id', linkId)
        .first('id');
      if (living) throw new AppError('Contact already linked to this address', 409);
    }
    await tx('contact_addresses').where({ id: linkId }).update(changes);
    emit('address.changed', { addressId: link.address_id, uuids: [contact.uuid] });
  });
}

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' });

/** PATCH /api/addresses/contact/:contactUuid/:addressId/move-out */
export function moveOut(ctx: Ctx, contactUuid: string, addressId: number, movedOutAt?: string | null) {
  return changeLink(ctx, contactUuid, addressId, { movedOutAt: movedOutAt ?? today() });
}

/** PATCH /api/addresses/contact/:contactUuid/:addressId/move-in: undoes moving out. */
export function moveIn(ctx: Ctx, contactUuid: string, addressId: number) {
  return changeLink(ctx, contactUuid, addressId, { movedOutAt: null });
}

/** DELETE /api/addresses/contact/:contactUuid/:addressId */
export function unlinkAddress(ctx: Ctx, contactUuid: string, addressId: number) {
  return changeLink(ctx, contactUuid, addressId, 'remove');
}

/**
 * Moves a person away from every address, in the caller's transaction (deleted for good,
 * domain/contacts/bin.ts). The addresses stay for the others who live there.
 */
export async function unlinkAllAddresses(tx: Knex.Transaction, contactId: number): Promise<void> {
  await tx('contact_addresses').where({ contact_id: contactId }).del();
}
