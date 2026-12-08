// A yearly reminder marked «Gjort» is done for that year only: completed_year holds the year
// of the occurrence that was ticked off, and the reminder comes back the year after.
// is_completed stays for one-off reminders, which end for good.
export async function up(knex) {
  if (await knex.schema.hasColumn('reminders', 'completed_year')) return;
  await knex.schema.alterTable('reminders', (table) => {
    table.smallint('completed_year').unsigned().nullable();
  });
}

export async function down(knex) {
  if (!(await knex.schema.hasColumn('reminders', 'completed_year'))) return;
  await knex.schema.alterTable('reminders', (table) => {
    table.dropColumn('completed_year');
  });
}
