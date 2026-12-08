// Whether a wish is on the wishlist's shared links (/w/{token}, routes/public-wishlists.js).
// Families keep dearer wishes for the household that they do not send to the grandparents;
// those are «bare hjemme» and the public page leaves them out. Every wish starts on the links.
export async function up(knex) {
  if (await knex.schema.hasColumn('gift_wishlist_items', 'on_shared_links')) return;
  await knex.schema.alterTable('gift_wishlist_items', (table) => {
    table.boolean('on_shared_links').notNullable().defaultTo(true);
  });
}

export async function down(knex) {
  if (!(await knex.schema.hasColumn('gift_wishlist_items', 'on_shared_links'))) return;
  await knex.schema.alterTable('gift_wishlist_items', (table) => {
    table.dropColumn('on_shared_links');
  });
}
