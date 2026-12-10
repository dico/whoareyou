// A note on each wishlist link («Delt med bestemor»), so the household knows who got which
// link and can stop the right one (the owner's wish, 2026-12-11). Only members see it; the
// link's public page does not.
export async function up(knex) {
  if (!(await knex.schema.hasColumn('wishlist_shares', 'note'))) {
    await knex.schema.alterTable('wishlist_shares', (table) => {
      table.string('note', 200).nullable();
    });
  }
}

export async function down(knex) {
  if (await knex.schema.hasColumn('wishlist_shares', 'note')) {
    await knex.schema.alterTable('wishlist_shares', (table) => {
      table.dropColumn('note');
    });
  }
}
