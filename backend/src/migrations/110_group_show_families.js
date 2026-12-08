// Whether a group's page shows its families (children with their parents). null follows the
// group's kind: on for a class or a team, off for a workplace (domain/groups/families.ts).
// v1 does not read it.
export async function up(knex) {
  if (await knex.schema.hasColumn('companies', 'show_families')) return;
  await knex.schema.alterTable('companies', (table) => {
    table.boolean('show_families').nullable();
  });
}

export async function down(knex) {
  if (!(await knex.schema.hasColumn('companies', 'show_families'))) return;
  await knex.schema.alterTable('companies', (table) => {
    table.dropColumn('show_families');
  });
}
