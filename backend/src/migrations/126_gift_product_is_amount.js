// «Gaven er et beløp»: money, a gift card. The gift is shown with its amount («Penger (1 000 kr)»),
// each gift has its own amount (no «Sist betalt»), and «Penger 1000» in «Fått» is the product
// with that amount (the owner, 2026-12-20). The products already called so are marked.
export async function up(knex) {
  await knex.schema.alterTable('gift_products', (table) => {
    table.boolean('is_amount').notNullable().defaultTo(false);
  });
  await knex('gift_products')
    .whereRaw("LOWER(TRIM(name)) IN ('penger', 'kontanter')")
    .orWhereRaw("LOWER(name) LIKE 'gavekort%'")
    .orWhereRaw("LOWER(name) LIKE '% gavekort%'")
    .update({ is_amount: true });
}

export async function down(knex) {
  await knex.schema.alterTable('gift_products', (table) => {
    table.dropColumn('is_amount');
  });
}
