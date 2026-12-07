// A group's own dates (v2's group page): «Juleavslutning 17. desember kl. 17, i
// gymsalen». Shown under «Kommer» and in «Hendelser» next to the birthdays. A new
// table only: v1 neither reads nor writes it. The tables are still called companies.
export async function up(knex) {
  if (!(await knex.schema.hasTable('group_dates'))) {
    await knex.schema.createTable('group_dates', (table) => {
      table.increments('id');
      table.integer('tenant_id').unsigned().notNullable()
        .references('id').inTable('tenants').onDelete('CASCADE');
      table.integer('company_id').unsigned().notNullable()
        .references('id').inTable('companies').onDelete('CASCADE');
      table.string('title', 200).notNullable();
      table.date('date').notNullable();
      table.time('time').nullable();
      table.string('note', 500).nullable();
      table.integer('created_by').unsigned().nullable()
        .references('id').inTable('users').onDelete('SET NULL');
      table.timestamps(true, true);
      table.index(['tenant_id', 'company_id', 'date']);
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('group_dates');
}
