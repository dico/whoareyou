// Reading addresses. Writing goes through service.ts (the only writer of the
// address tables, see domain/ownership.ts).
import { db } from '../../db.js';
import type { AddressMap, MapAddress } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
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
