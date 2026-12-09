// «Hent fra profil»: who here has a LinkedIn or Facebook profile as a contact field. The app
// asks with the profile's link and the links of the family it lists (Facebook), and gets the
// people whose field is the same profile, however the link was written
// (profileLinkKey in shared/contracts/src/profile-links.ts). Only people the caller may see.
import { db } from '../../db.js';
import { profileLinkKey, type ProfileLinkMatches, type ProfileLinkPerson } from '../../contracts.ts';
import type { Ctx } from '../../platform/ctx.ts';
import { requireMember, visibleContacts } from './access.ts';
import { avatarColumn } from './queries.ts';

type FieldRow = {
  value: string;
  type: string;
  uuid: string;
  first_name: string;
  last_name: string | null;
  avatar: string | null;
};

/** The people with each link, in the order asked for. */
export async function findByProfileLinks(anyCtx: Ctx, urls: readonly string[]): Promise<ProfileLinkMatches> {
  const ctx = requireMember(anyCtx);
  const keys = urls.map((url) => profileLinkKey(url));
  const wanted = new Set(keys.filter((k): k is string => k !== null));
  const byKey = new Map<string, ProfileLinkPerson[]>();

  if (wanted.size) {
    // A link can sit under its own type, or as a website; a household has few of these.
    const rows = (await db('contact_fields')
      .join('contact_field_types', 'contact_field_types.id', 'contact_fields.field_type_id')
      .join('contacts', 'contacts.id', 'contact_fields.contact_id')
      .modify(visibleContacts(ctx))
      .where('contact_fields.tenant_id', ctx.tenantId)
      .where((w) =>
        w
          .whereIn('contact_field_types.name', ['linkedin', 'facebook'])
          .orWhere('contact_fields.value', 'like', '%linkedin.%')
          .orWhere('contact_fields.value', 'like', '%facebook.%')
          .orWhere('contact_fields.value', 'like', '%fb.com%')
      )
      .select(
        'contact_fields.value',
        'contact_field_types.name as type',
        'contacts.uuid',
        'contacts.first_name',
        'contacts.last_name',
        avatarColumn()
      )
      .orderBy('contact_fields.id')) as FieldRow[];

    for (const row of rows) {
      const key = profileLinkKey(row.value, row.type);
      if (!key || !wanted.has(key)) continue;
      const people = byKey.get(key) ?? [];
      if (!people.some((p) => p.uuid === row.uuid)) {
        people.push({ uuid: row.uuid, first_name: row.first_name, last_name: row.last_name, avatar: row.avatar });
      }
      byKey.set(key, people);
    }
  }

  return { links: urls.map((url, i) => ({ url, people: byKey.get(keys[i] ?? '') ?? [] })) };
}
