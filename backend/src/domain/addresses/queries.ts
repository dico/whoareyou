// Reading addresses. Writing goes through service.ts (the only writer of the
// address tables, see domain/ownership.ts).
import { db } from '../../db.js';
import type { AddressDetail, AddressMap, AddressSearch, AddressStay, MapAddress } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { requireMember, visibleContacts } from '../contacts/access.ts';

type MapRow = {
  address_id: number;
  street: string | null;
  postal_code: string | null;
  city: string | null;
  latitude: string | number;
  longitude: string | number;
  uuid: string;
  first_name: string;
  last_name: string | null;
  label: string | null;
};

/**
 * GET /api/addresses/map: every address with coordinates where someone the caller can
 * see lives now, with those people. Stricter than v1, which showed everyone's address.
 */
export async function addressMap(anyCtx: Ctx): Promise<AddressMap> {
  const ctx = requireMember(anyCtx);
  const rows = (await db('addresses')
    .join('contact_addresses', 'addresses.id', 'contact_addresses.address_id')
    .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
    .where('addresses.tenant_id', ctx.tenantId)
    .whereNotNull('addresses.latitude')
    .whereNotNull('addresses.longitude')
    .whereNull('contact_addresses.moved_out_at')
    .modify(visibleContacts(ctx))
    .select(
      'addresses.id as address_id',
      'addresses.street',
      'addresses.postal_code',
      'addresses.city',
      'addresses.latitude',
      'addresses.longitude',
      'contacts.uuid',
      'contacts.first_name',
      'contacts.last_name',
      'contact_addresses.label'
    )
    .orderBy(['addresses.street', 'contacts.first_name'])) as MapRow[];

  const byAddress = new Map<number, MapAddress>();
  for (const row of rows) {
    let address = byAddress.get(row.address_id);
    if (!address) {
      address = {
        address_id: row.address_id,
        street: row.street,
        postal_code: row.postal_code,
        city: row.city,
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
        contacts: []
      };
      byAddress.set(row.address_id, address);
    }
    address.contacts.push({ uuid: row.uuid, first_name: row.first_name, last_name: row.last_name, label: row.label });
  }
  return { addresses: [...byAddress.values()] };
}

type AddressRow = {
  id: number;
  street: string | null;
  street2: string | null;
  postal_code: string | null;
  city: string | null;
  country: string | null;
  latitude: string | number | null;
  longitude: string | number | null;
};

const coordinate = (value: string | number | null) => (value === null ? null : Number(value));

/**
 * GET /api/addresses/:id: the address, and who lives and lived there among the people the
 * caller can see. Moving dates are days (YYYY-MM-DD), not times. The address itself is the
 * household's, so anyone in it may see it (as in v1), also when nobody they see lives there.
 */
export async function addressDetail(anyCtx: Ctx, id: number): Promise<AddressDetail> {
  const ctx = requireMember(anyCtx);
  if (!Number.isInteger(id)) throw new NotFoundError('Address not found');
  const address = (await db('addresses').where({ id, tenant_id: ctx.tenantId }).first()) as
    | AddressRow
    | undefined;
  if (!address) throw new NotFoundError('Address not found');

  const residents = (await db('contact_addresses')
    .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
    .where({ 'contact_addresses.address_id': address.id, 'contact_addresses.tenant_id': ctx.tenantId })
    .modify(visibleContacts(ctx))
    .select(
      'contact_addresses.id as link_id',
      'contacts.uuid',
      'contacts.first_name',
      'contacts.last_name',
      'contact_addresses.label',
      db.raw("DATE_FORMAT(contact_addresses.moved_in_at, '%Y-%m-%d') as moved_in_at"),
      db.raw("DATE_FORMAT(contact_addresses.moved_out_at, '%Y-%m-%d') as moved_out_at"),
      db.raw(
        '(SELECT cp.thumbnail_path FROM contact_photos cp WHERE cp.contact_id = contacts.id AND cp.is_primary = true LIMIT 1) as avatar'
      )
    )) as AddressStay[];

  const byName = (a: AddressStay, b: AddressStay) =>
    a.first_name.localeCompare(b.first_name, 'nb') || (a.last_name ?? '').localeCompare(b.last_name ?? '', 'nb');
  // The last to move out first; the same day by moving in, then by name
  const byLeaving = (a: AddressStay, b: AddressStay) =>
    (b.moved_out_at ?? '').localeCompare(a.moved_out_at ?? '') ||
    (b.moved_in_at ?? '').localeCompare(a.moved_in_at ?? '') ||
    byName(a, b);

  return {
    address: {
      id: address.id,
      street: address.street,
      street2: address.street2,
      postal_code: address.postal_code,
      city: address.city,
      country: address.country,
      latitude: coordinate(address.latitude),
      longitude: coordinate(address.longitude)
    },
    currentResidents: residents.filter((r) => !r.moved_out_at).sort(byName),
    previousResidents: residents.filter((r) => r.moved_out_at).sort(byLeaving)
  };
}

/**
 * GET /api/addresses/search?q=: where people the caller can see live now, matched on the
 * street, postal code, town or a name of someone there (every word must match one of them).
 * At most 60 rows: a person per address.
 */
export async function searchAddresses(anyCtx: Ctx, q: string): Promise<AddressSearch> {
  const ctx = requireMember(anyCtx);
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return { results: [] };
  // % and _ in what was typed are letters, not wildcards
  const like = (w: string) => `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const results = (await db('addresses')
    .join('contact_addresses', 'addresses.id', 'contact_addresses.address_id')
    .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
    .where('addresses.tenant_id', ctx.tenantId)
    .whereNull('contact_addresses.moved_out_at')
    .modify(visibleContacts(ctx))
    .where((all) => {
      for (const word of words) {
        all.where((one) => {
          for (const column of [
            'addresses.street',
            'addresses.postal_code',
            'addresses.city',
            'contacts.first_name',
            'contacts.last_name'
          ]) {
            one.orWhere(column, 'like', like(word));
          }
        });
      }
    })
    .select(
      'addresses.id as address_id',
      'addresses.street',
      'addresses.postal_code',
      'addresses.city',
      'contacts.uuid',
      'contacts.first_name',
      'contacts.last_name',
      'contact_addresses.label'
    )
    .orderBy(['addresses.street', 'contacts.first_name'])
    .limit(60)) as AddressSearch['results'];
  return { results };
}
