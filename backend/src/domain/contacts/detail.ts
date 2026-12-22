// One person and everything around them: photos, fields, labels, relationships,
// addresses, household and groups. v1's GET /api/contacts/:uuid sends it as it is
// (ContactDetail); v2's profile (profile.ts) builds on the same loaders.
//
// People next to the person (relationships, household) follow the same rule as
// everyone else: only those the caller may see (access.ts).
import type { Knex } from 'knex';
import { db } from '../../db.js';
import type {
  ContactAddress,
  ContactDetail,
  ContactField,
  ContactGroupLink,
  ContactPhoto,
  ContactRelationship
} from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { NotFoundError } from '../../platform/errors.ts';
import { requireMember, visibleContacts, type MemberCtx } from './access.ts';
import { avatarColumn } from './queries.ts';

/** A contacts row as stored. */
export type ContactRow = {
  id: number;
  uuid: string;
  tenant_id: number;
  created_by: number;
  first_name: string;
  last_name: string | null;
  nickname: string | null;
  birth_day: number | null;
  birth_month: number | null;
  birth_year: number | null;
  deceased_date: Date | null;
  how_we_met: string | null;
  notes: string | null;
  is_favorite: number | boolean;
  visibility: 'shared' | 'family' | 'private';
  is_sensitive: number | boolean;
  last_contacted_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type Row<T> = { [K in keyof T]: unknown };
const rows = <T>(query: Knex.QueryBuilder) => query as unknown as Promise<Row<T>[]>;

/** The person, if the caller may see them; otherwise 404 (never 403, so nothing leaks). */
export async function findContact(ctx: MemberCtx, uuid: string): Promise<ContactRow> {
  const contact = (await db('contacts')
    .modify(visibleContacts(ctx))
    .where('contacts.uuid', uuid)
    .first()) as ContactRow | undefined;
  if (!contact) throw new NotFoundError('Contact not found');
  return contact;
}

export function photosOf(ctx: MemberCtx, contactId: number) {
  return rows<ContactPhoto>(
    db('contact_photos').where({ contact_id: contactId, tenant_id: ctx.tenantId }).orderBy('sort_order')
  );
}

export function fieldsOf(ctx: MemberCtx, contactId: number) {
  return rows<ContactField>(
    db('contact_fields')
      .join('contact_field_types', 'contact_fields.field_type_id', 'contact_field_types.id')
      .where({ 'contact_fields.contact_id': contactId, 'contact_fields.tenant_id': ctx.tenantId })
      .select(
        'contact_fields.id',
        'contact_fields.value',
        'contact_fields.label',
        'contact_field_types.name as type',
        'contact_field_types.icon',
        'contact_field_types.protocol'
      )
      .orderBy('contact_fields.sort_order')
  );
}

export function labelsOf(contactId: number) {
  return db('labels')
    .join('contact_labels', 'labels.id', 'contact_labels.label_id')
    .where('contact_labels.contact_id', contactId)
    .select('labels.id', 'labels.name', 'labels.color', 'labels.category');
}

/**
 * The person's relationships from their side: rows pointing out (what the other is to
 * them by the type's name) first, then rows pointing in (by the inverse name).
 */
export async function relationshipsOf(ctx: MemberCtx, contactId: number) {
  const side = (inverse: boolean) =>
    db('relationships')
      .join('contacts as other', `relationships.${inverse ? 'contact_id' : 'related_contact_id'}`, 'other.id')
      .join('relationship_types', 'relationships.relationship_type_id', 'relationship_types.id')
      .where('relationships.tenant_id', ctx.tenantId)
      .where(`relationships.${inverse ? 'related_contact_id' : 'contact_id'}`, contactId)
      .modify(visibleContacts(ctx, 'other'))
      .select(
        'relationships.id as relationship_id',
        'other.uuid',
        'other.first_name',
        'other.last_name',
        'other.is_sensitive as related_is_sensitive',
        `relationship_types.${inverse ? 'inverse_name' : 'name'} as relationship`,
        'relationship_types.name as stored_type',
        'relationship_types.id as relationship_type_id',
        'relationship_types.category',
        'relationships.notes',
        'relationships.start_date',
        'relationships.end_date',
        db.raw(`${inverse ? 1 : 0} as is_inverse`),
        db.raw('IF(relationships.created_by = ?, 1, 0) as mine', [ctx.userId]),
        avatarColumn('other')
      )
      .orderBy('relationships.id');
  const [out, into] = await Promise.all([
    rows<ContactRelationship>(side(false)),
    rows<ContactRelationship>(side(true))
  ]);
  return [...out, ...into];
}

export function addressesOf(ctx: MemberCtx, contactId: number) {
  return rows<ContactAddress>(
    db('contact_addresses')
      .join('addresses', 'contact_addresses.address_id', 'addresses.id')
      .where({ 'contact_addresses.contact_id': contactId, 'contact_addresses.tenant_id': ctx.tenantId })
      .select(
        'contact_addresses.id as link_id',
        'addresses.id as address_id',
        'addresses.street',
        'addresses.street2',
        'addresses.postal_code',
        'addresses.city',
        'addresses.country',
        'addresses.latitude',
        'addresses.longitude',
        'contact_addresses.label',
        'contact_addresses.is_primary',
        // Days, as the address page sends them (a DATE read as a Date would shift by the zone)
        db.raw("DATE_FORMAT(contact_addresses.moved_in_at, '%Y-%m-%d') as moved_in_at"),
        db.raw("DATE_FORMAT(contact_addresses.moved_out_at, '%Y-%m-%d') as moved_out_at")
      )
      // Current first, the primary first; then earlier ones, the last to end first
      .orderByRaw(
        'contact_addresses.moved_out_at IS NOT NULL, contact_addresses.is_primary DESC, ' +
          'contact_addresses.moved_out_at DESC, contact_addresses.moved_in_at DESC, contact_addresses.id DESC'
      )
  );
}

/** Others who live at one of the person's current addresses. */
export async function householdOf(
  ctx: MemberCtx,
  contactId: number,
  addresses: readonly { address_id: unknown; moved_out_at: unknown }[]
) {
  const current = addresses.filter((a) => !a.moved_out_at && a.address_id).map((a) => a.address_id);
  if (!current.length) return [];
  return db('contact_addresses')
    .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
    .join('addresses', 'contact_addresses.address_id', 'addresses.id')
    .whereIn('contact_addresses.address_id', current as number[])
    .where('contact_addresses.tenant_id', ctx.tenantId)
    .where('contacts.id', '!=', contactId)
    .whereNull('contact_addresses.moved_out_at')
    .modify(visibleContacts(ctx))
    .select(
      'contacts.uuid',
      'contacts.first_name',
      'contacts.last_name',
      'contacts.is_sensitive',
      'addresses.id as address_id',
      'addresses.street',
      'contact_addresses.label',
      avatarColumn()
    )
    .groupBy('contacts.id', 'addresses.id', 'addresses.street', 'contact_addresses.label');
}

/**
 * Where the closest family live now (one current address each, the primary first), for the
 * person page's «Samme adresse som …» and «Bor … her også?». Relations are visible already.
 */
export async function homesOf(ctx: MemberCtx, uuids: readonly string[]) {
  if (!uuids.length) return new Map<string, Record<string, unknown>>();
  const found = await db('contact_addresses')
    .join('contacts', 'contact_addresses.contact_id', 'contacts.id')
    .join('addresses', 'contact_addresses.address_id', 'addresses.id')
    .where('contact_addresses.tenant_id', ctx.tenantId)
    .whereIn('contacts.uuid', uuids as string[])
    .whereNull('contact_addresses.moved_out_at')
    .select(
      'contacts.uuid',
      'addresses.id as address_id',
      'addresses.street',
      'addresses.postal_code',
      'addresses.city'
    )
    .orderBy('contact_addresses.is_primary', 'desc');
  const homes = new Map<string, Record<string, unknown>>();
  for (const row of found as Record<string, unknown>[]) {
    if (!homes.has(String(row.uuid))) homes.set(String(row.uuid), row);
  }
  return homes;
}

/** Groups the person is or was in, current ones first. */
export function groupLinksOf(ctx: MemberCtx, contactId: number) {
  return rows<ContactGroupLink>(
    db('contact_companies')
      .join('companies', 'contact_companies.company_id', 'companies.id')
      .where({ 'contact_companies.contact_id': contactId, 'contact_companies.tenant_id': ctx.tenantId })
      .select(
        'contact_companies.id as link_id',
        'contact_companies.title',
        'contact_companies.start_date',
        'contact_companies.end_date',
        'companies.uuid as company_uuid',
        'companies.name as company_name',
        'companies.logo_path as company_logo',
        'companies.type as company_type'
      )
      .orderByRaw('contact_companies.end_date IS NOT NULL, contact_companies.start_date DESC')
  );
}

/** GET /api/contacts/:uuid: the person as v1's person page wants them. */
export async function contactDetail(anyCtx: Ctx, uuid: string): Promise<{ id: number; body: ContactDetail }> {
  const ctx = requireMember(anyCtx);
  const contact = await findContact(ctx, uuid);
  const [photos, fields, labels, relationships, addresses, companies] = await Promise.all([
    photosOf(ctx, contact.id),
    fieldsOf(ctx, contact.id),
    labelsOf(contact.id),
    relationshipsOf(ctx, contact.id),
    addressesOf(ctx, contact.id),
    groupLinksOf(ctx, contact.id)
  ]);
  const household = await householdOf(ctx, contact.id, addresses);

  const body = {
    contact: {
      uuid: contact.uuid,
      first_name: contact.first_name,
      last_name: contact.last_name,
      nickname: contact.nickname,
      birth_day: contact.birth_day,
      birth_month: contact.birth_month,
      birth_year: contact.birth_year,
      deceased_date: contact.deceased_date,
      how_we_met: contact.how_we_met,
      notes: contact.notes,
      is_favorite: Boolean(contact.is_favorite),
      visibility: contact.visibility,
      is_sensitive: Boolean(contact.is_sensitive),
      last_contacted_at: contact.last_contacted_at,
      created_at: contact.created_at,
      photos,
      fields,
      labels,
      relationships,
      addresses,
      household,
      companies
    }
  };
  // Dates go out as ISO strings through res.json; the contract describes the wire format.
  return { id: contact.id, body: body as unknown as ContactDetail };
}
