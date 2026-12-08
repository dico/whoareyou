// Groups tagged on a post («Fosen Utvikling var på julebord»): the group is on the post, not
// its members, so a large group is never turned into hundreds of people, and who was in it
// at the time is worked out from contact_companies' dates when asked
// (domain/posts/queries.ts). posts.company_id stays the group a post was written in.
// Only adds a table; v1 does not read it.
export async function up(knex) {
  if (await knex.schema.hasTable('post_groups')) return;
  await knex.schema.createTable('post_groups', (table) => {
    table.increments('id');
    table.integer('post_id').unsigned().notNullable()
      .references('id').inTable('posts').onDelete('CASCADE');
    table.integer('company_id').unsigned().notNullable()
      .references('id').inTable('companies').onDelete('CASCADE');
    table.integer('tenant_id').unsigned().notNullable()
      .references('id').inTable('tenants').onDelete('CASCADE');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.unique(['post_id', 'company_id']);
    table.index('company_id');
    table.index('tenant_id');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('post_groups');
}
