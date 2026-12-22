// What each guest of the family portal may do (docs/portal.md «Rights per guest»): write
// posts and comments (on, as before), see the wishlists of their people, keep their own
// wishes, and see the family tree around their people (all three off until an admin turns
// them on). A guest's own wish gets a product of its own, made by nobody in the household,
// and the guest's first wish may make their list: so `created_by` may be empty on both.
export async function up(knex) {
  await knex.schema.alterTable('portal_guests', (table) => {
    table.boolean('can_post').notNullable().defaultTo(true);
    table.boolean('see_wishlists').notNullable().defaultTo(false);
    table.boolean('edit_own_wishes').notNullable().defaultTo(false);
    table.boolean('see_tree').notNullable().defaultTo(false);
  });
  await knex.schema.alterTable('gift_products', (table) => {
    table.integer('created_by').unsigned().nullable().alter();
  });
  await knex.schema.alterTable('gift_wishlists', (table) => {
    table.integer('created_by').unsigned().nullable().alter();
  });
}

// created_by stays nullable: rows a guest made have no member to put back.
export async function down(knex) {
  await knex.schema.alterTable('portal_guests', (table) => {
    table.dropColumn('can_post');
    table.dropColumn('see_wishlists');
    table.dropColumn('edit_own_wishes');
    table.dropColumn('see_tree');
  });
}
