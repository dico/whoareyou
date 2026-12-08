// Two small things for Opprydding and the family tree:
//
// relationships.created_by: who added the relationship. Anyone who can see both people may add
// one; changing or removing it is for whoever added it, or anyone with «Endre personer» for
// all (domain/relationships/service.ts). Rows from before have no maker (null), so only full
// edit rights can change them.
//
// dismissed_group_duplicates: two groups with the same name that are not the same group
// (Opprydding → Like grupper), as dismissed_duplicates is for people. Only adds.
export async function up(knex) {
  if (!(await knex.schema.hasColumn('relationships', 'created_by'))) {
    await knex.schema.alterTable('relationships', (table) => {
      table.integer('created_by').unsigned().nullable()
        .references('id').inTable('users').onDelete('SET NULL');
    });
  }
  if (!(await knex.schema.hasTable('dismissed_group_duplicates'))) {
    await knex.schema.createTable('dismissed_group_duplicates', (table) => {
      table.increments('id');
      table.integer('tenant_id').unsigned().notNullable()
        .references('id').inTable('tenants').onDelete('CASCADE');
      table.integer('company1_id').unsigned().notNullable()
        .references('id').inTable('companies').onDelete('CASCADE');
      table.integer('company2_id').unsigned().notNullable()
        .references('id').inTable('companies').onDelete('CASCADE');
      table.integer('dismissed_by').unsigned().nullable()
        .references('id').inTable('users').onDelete('SET NULL');
      table.timestamp('created_at').defaultTo(knex.fn.now());

      table.unique(['tenant_id', 'company1_id', 'company2_id'], { indexName: 'dismissed_group_duplicates_pair' });
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('dismissed_group_duplicates');
  if (await knex.schema.hasColumn('relationships', 'created_by')) {
    await knex.schema.alterTable('relationships', (table) => {
      table.dropForeign(['created_by']);
      table.dropColumn('created_by');
    });
  }
}
