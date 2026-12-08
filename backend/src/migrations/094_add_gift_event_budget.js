// A budget per occasion (v2's plan: «Brukt 648 kr av 9 000 kr»). Only adds a
// column: no budget (NULL) is what every occasion has until someone sets one.
// Numbered 094 so it does not clash with 092 and 093 on other branches.
export async function up(knex) {
  if (await knex.schema.hasColumn('gift_events', 'budget')) return;
  await knex.schema.alterTable('gift_events', (table) => {
    table.decimal('budget', 10, 2).nullable();
  });
}

export async function down(knex) {
  if (!(await knex.schema.hasColumn('gift_events', 'budget'))) return;
  await knex.schema.alterTable('gift_events', (table) => {
    table.dropColumn('budget');
  });
}
