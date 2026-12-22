// The same address stored more than once (Innstillinger → Opprydding → Adresser): the same
// street, postcode and town, letter case and spaces aside. Merging moves everyone linked to
// the copies to the one that is kept and deletes the copies; someone linked to both keeps
// their link to the kept one. Residents the caller may not see are counted, not named.
import { db } from '../../db.js';
import type { AddressDuplicateGroup, AddressMerged, AddressMergeInput, AddressResident } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { AppError, NotFoundError } from '../../platform/errors.ts';
import { withTx } from '../../platform/tx.ts';
import { requirePermission } from '../auth/permissions.ts';
import { requireMember, visibleContacts } from '../contacts/access.ts';
import { toIso } from '../contacts/queries.ts';

type AddressRow = {
  id: number;
  street: string | null;
  postal_code: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
};

const sameKey = (a: AddressRow) =>
  [(a.street ?? '').trim().toLowerCase(), (a.postal_code ?? '').trim(), (a.city ?? '').trim().toLowerCase()].join('|');

/** GET /api/addresses/duplicates */
export async function addressDuplicates(anyCtx: Ctx): Promise<{ duplicates: AddressDuplicateGroup[]; total: number }> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const all = (await db('addresses')
    .where({ tenant_id: ctx.tenantId })
    .select('id', 'street', 'postal_code', 'city', 'latitude', 'longitude')
    .orderBy('id')) as AddressRow[];
  const groups = new Map<string, AddressRow[]>();
  for (const a of all) {
    if (!(a.street ?? '').trim()) continue;
    groups.set(sameKey(a), [...(groups.get(sameKey(a)) ?? []), a]);
  }
  const twice = [...groups.values()].filter((g) => g.length > 1);
  const ids = twice.flat().map((a) => a.id);
  if (!ids.length) return { duplicates: [], total: 0 };

  const [visible, linked] = await Promise.all([
    db('contact_addresses')
      .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
      .whereIn('contact_addresses.address_id', ids)
      .where('contact_addresses.tenant_id', ctx.tenantId)
      .modify(visibleContacts(ctx))
      .select(
        'contact_addresses.address_id',
        'contacts.uuid',
        'contacts.first_name',
        'contacts.last_name',
        'contact_addresses.moved_out_at'
      )
      .orderBy('contacts.first_name') as Promise<(Omit<AddressResident, 'moved_out_at'> & { moved_out_at: Date | string | null })[]>,
    db('contact_addresses')
      .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
      .whereIn('contact_addresses.address_id', ids)
      .where('contact_addresses.tenant_id', ctx.tenantId)
      .whereNull('contacts.deleted_at')
      .groupBy('contact_addresses.address_id')
      .select('contact_addresses.address_id', db.raw('COUNT(*) as n')) as Promise<{ address_id: number; n: number | string }[]>
  ]);
  const residents = new Map<number, AddressResident[]>();
  for (const r of visible) {
    const list = residents.get(r.address_id) ?? [];
    list.push({ ...r, moved_out_at: r.moved_out_at === null ? null : toIso(r.moved_out_at) });
    residents.set(r.address_id, list);
  }
  const total = new Map(linked.map((l) => [l.address_id, Number(l.n)]));

  const duplicates = twice.map((group) => ({
    street: group[0]!.street,
    postal_code: group[0]!.postal_code,
    city: group[0]!.city,
    addresses: group.map((a) => {
      const contacts = residents.get(a.id) ?? [];
      return {
        id: a.id,
        has_coords: Boolean(a.latitude && a.longitude),
        contacts,
        others: Math.max(0, (total.get(a.id) ?? 0) - contacts.length)
      };
    })
  }));
  return { duplicates, total: duplicates.length };
}

/** POST /api/addresses/merge (admins): `merge_ids` become `keep_id`. */
export async function mergeAddresses(anyCtx: Ctx, input: AddressMergeInput): Promise<AddressMerged> {
  const ctx = requireMember(anyCtx);
  await requirePermission(ctx, 'cleanup');
  const mergeIds = [...new Set(input.merge_ids)].filter((id) => id !== input.keep_id);
  if (!mergeIds.length) throw new AppError('Nothing to merge', 400);
  const found = (await db('addresses')
    .where({ tenant_id: ctx.tenantId })
    .whereIn('id', [input.keep_id, ...mergeIds])
    .select('id')) as { id: number }[];
  if (found.length !== mergeIds.length + 1) throw new NotFoundError('Address not found');

  return withTx(ctx, async (tx, emit) => {
    let moved = 0;
    let dropped = 0;
    const uuids = new Set<string>();
    const links = (await tx('contact_addresses')
      .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
      .whereIn('contact_addresses.address_id', [input.keep_id, ...mergeIds])
      .where('contact_addresses.tenant_id', ctx.tenantId)
      .select('contact_addresses.id', 'contact_addresses.contact_id', 'contact_addresses.address_id', 'contacts.uuid')) as {
      id: number;
      contact_id: number;
      address_id: number;
      uuid: string;
    }[];
    const atKept = new Set(links.filter((l) => l.address_id === input.keep_id).map((l) => l.contact_id));
    for (const link of links) {
      uuids.add(link.uuid);
      if (link.address_id === input.keep_id) continue;
      if (atKept.has(link.contact_id)) {
        dropped += await tx('contact_addresses').where({ id: link.id }).del();
      } else {
        moved += await tx('contact_addresses').where({ id: link.id }).update({ address_id: input.keep_id });
        atKept.add(link.contact_id);
      }
    }
    const removed = await tx('addresses').where({ tenant_id: ctx.tenantId }).whereIn('id', mergeIds).del();
    emit('address.changed', { addressId: input.keep_id, uuids: [...uuids] });
    return { message: `Merged ${removed} addresses into ${input.keep_id}`, moved, dropped, removed };
  });
}
