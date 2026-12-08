// The gift note about a person or a group («Gavenotat»: sizes, what they like, what they have),
// kept apart from the contact's own notes. It belongs to the person, not to an occasion, so it
// follows them from year to year, and only the gift pages show it (domain/gifts/notes.ts).
// One row per person or group; exactly one of contact_id and company_id is set.
export async function up(knex) {
  if (await knex.schema.hasTable('gift_notes')) return;
  await knex.schema.createTable('gift_notes', (table) => {
    table.increments('id');
    table.integer('tenant_id').unsigned().notNullable()
      .references('id').inTable('tenants').onDelete('CASCADE');
    table.integer('contact_id').unsigned().nullable()
      .references('id').inTable('contacts').onDelete('CASCADE');
    table.integer('company_id').unsigned().nullable()
      .references('id').inTable('companies').onDelete('CASCADE');
    table.text('note').notNullable();
    table.integer('updated_by').unsigned().nullable()
      .references('id').inTable('users').onDelete('SET NULL');
    table.timestamps(true, true);

    table.unique(['contact_id']);
    table.unique(['company_id']);
    table.index('tenant_id');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('gift_notes');
}
