// The order of a product's shops (drag and drop in «Butikklenker»). The first shop is the
// product's own link (gift_products.url), so this orders only the rest.
export async function up(knex) {
  await knex.schema.alterTable('gift_product_links', (table) => {
    table.integer('position').unsigned().notNullable().defaultTo(0);
  });
}

export async function down(knex) {
  await knex.schema.alterTable('gift_product_links', (table) => {
    table.dropColumn('position');
  });
}
