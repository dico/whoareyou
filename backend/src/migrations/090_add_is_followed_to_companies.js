// Groups can be followed in v2, like people (contacts.is_favorite, «Følg»).
// Members of a followed group count as close: they show under «Nære» and
// «Følger» (backend/src/domain/contacts/closeness.ts). Shared by the family,
// as is_favorite is.
export async function up(knex) {
  if (await knex.schema.hasColumn('companies', 'is_followed')) return;
  await knex.schema.alterTable('companies', (table) => {
    table.boolean('is_followed').notNullable().defaultTo(false);
  });
}

export async function down(knex) {
  if (!(await knex.schema.hasColumn('companies', 'is_followed'))) return;
  await knex.schema.alterTable('companies', (table) => {
    table.dropColumn('is_followed');
  });
}
