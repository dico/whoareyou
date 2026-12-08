// The only code that writes addresses and who lives where (domain/ownership.ts).
// An address is shared by everyone who lives there; contact_addresses links a
// person to it, with their own label and moving dates.
//
// Addresses are part of a person, so every change is «Endre personer» ('contacts.edit',
// domain/auth/permissions.ts) for each person it changes: the one person for their own link
// and label, and everyone linked to the address when the address itself changes.
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type { AddressInput, AddressLink, AddressPatch } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, NotFoundError } from '../../platform/errors.ts';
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
    await tx('contact_addresses').insert({
      contact_id: contact.id,
      address_id: id,
      tenant_id: ctx.tenantId,
      label: input.label ?? 'Home',
      is_primary: true
    });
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

/** POST /api/addresses/link: the person lives at an address that is already there. */
export async function linkAddress(anyCtx: Ctx, input: AddressLink) {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, input.contact_uuid);
  await requirePermission(ctx, 'contacts.edit', contact);
  const address = await findAddress(ctx, input.address_id);
  return withTx(ctx, async (tx, emit) => {
    const existing = await tx('contact_addresses')
      .where({ contact_id: contact.id, address_id: address.id })
      .whereNull('moved_out_at')
      .first('id');
    if (existing) throw new AppError('Contact already linked to this address', 409);
    await tx('contact_addresses').insert({
      contact_id: contact.id,
      address_id: address.id,
      tenant_id: ctx.tenantId,
      label: input.label ?? 'Home',
      is_primary: true
    });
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
