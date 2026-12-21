// A link stored as the wrong network: an import put instagram.com links in Facebook fields, so
// the person page said «Facebook» under an Instagram link (the owner, 2026-12-21). Each network
// link moves to the field type its address belongs to. The hosts are those of
// web/src/lib/domain/contact-info.ts (NETWORKS) when this was written.
const NETWORKS = {
  facebook: ['facebook.com', 'fb.com', 'fb.me', 'messenger.com'],
  instagram: ['instagram.com', 'instagr.am'],
  linkedin: ['linkedin.com', 'lnkd.in'],
  x: ['x.com', 'twitter.com'],
  snapchat: ['snapchat.com'],
  youtube: ['youtube.com', 'youtu.be'],
  tiktok: ['tiktok.com'],
};

export async function up(knex) {
  const types = await knex('contact_field_types').whereNull('tenant_id').whereIn('name', Object.keys(NETWORKS)).select('id', 'name');
  const idOf = new Map(types.map((t) => [t.name, t.id]));
  const networkIds = types.map((t) => t.id);
  for (const [name, hosts] of Object.entries(NETWORKS)) {
    const id = idOf.get(name);
    if (!id) continue;
    await knex('contact_fields')
      .whereIn('field_type_id', networkIds.filter((other) => other !== id))
      .where((w) => {
        for (const host of hosts) {
          for (const prefix of ['https://', 'http://', '']) {
            for (const sub of ['', 'www.', 'm.']) {
              w.orWhere('value', 'like', `${prefix}${sub}${host}/%`).orWhere('value', `${prefix}${sub}${host}`);
            }
          }
        }
      })
      .update({ field_type_id: id });
  }
}

export async function down() {
  // The wrong types are not put back.
}
