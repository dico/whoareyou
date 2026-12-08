// Who made a group, a label, a circle, a wish or a product link, so «Egne» can be offered
// for them in the household's permissions (domain/auth/permissions.ts, can). Only columns
// are added; no row is written. Rows from before have no maker (null) and are nobody's own.
const TABLES = ['companies', 'labels', 'visibility_circles', 'gift_wishlist_items', 'gift_product_links'];

export async function up(knex) {
  for (const name of TABLES) {
    if (await knex.schema.hasColumn(name, 'created_by')) continue;
    await knex.schema.alterTable(name, (table) => {
      table.integer('created_by').unsigned().nullable()
        .references('id').inTable('users').onDelete('SET NULL');
    });
  }
}

export async function down(knex) {
  for (const name of TABLES) {
    if (!(await knex.schema.hasColumn(name, 'created_by'))) continue;
    await knex.schema.alterTable(name, (table) => {
      table.dropForeign(['created_by']);
      table.dropColumn('created_by');
    });
  }
}
