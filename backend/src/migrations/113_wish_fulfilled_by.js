// Who marked a wish as got (gift_wishlist_items.is_fulfilled). The one whose wish it is sees
// the mark only when they made it themselves, or when the gift that fulfilled it is no longer
// a secret for them (domain/gifts/access.ts, docs/security-access.md «Gifts are secret from their
// recipients»). Older marks have no one and stay hidden from the wish's owner.
export async function up(knex) {
  if (await knex.schema.hasColumn('gift_wishlist_items', 'fulfilled_by')) return;
  await knex.schema.alterTable('gift_wishlist_items', (table) => {
    table.integer('fulfilled_by').unsigned().nullable()
      .references('id').inTable('users').onDelete('SET NULL');
  });
}

export async function down(knex) {
  if (!(await knex.schema.hasColumn('gift_wishlist_items', 'fulfilled_by'))) return;
  await knex.schema.alterTable('gift_wishlist_items', (table) => {
    table.dropForeign(['fulfilled_by']);
    table.dropColumn('fulfilled_by');
  });
}
