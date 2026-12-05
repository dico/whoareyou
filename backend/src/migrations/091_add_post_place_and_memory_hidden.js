// v2's composer can say where a post happened («Hytta, Oppdal»), and a memory
// can be hidden with «Ikke vis igjen» (per user) so it is never picked again.
// Both are additions only: v1 neither reads nor writes them.
export async function up(knex) {
  if (!(await knex.schema.hasColumn('posts', 'place'))) {
    await knex.schema.alterTable('posts', (table) => {
      table.string('place', 200).nullable();
    });
  }
  if (!(await knex.schema.hasTable('memory_hidden'))) {
    await knex.schema.createTable('memory_hidden', (table) => {
      table.increments('id');
      table.integer('tenant_id').unsigned().notNullable()
        .references('id').inTable('tenants').onDelete('CASCADE');
      table.integer('user_id').unsigned().notNullable()
        .references('id').inTable('users').onDelete('CASCADE');
      table.integer('post_id').unsigned().notNullable()
        .references('id').inTable('posts').onDelete('CASCADE');
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.unique(['user_id', 'post_id']);
      table.index(['tenant_id', 'user_id']);
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('memory_hidden');
  if (await knex.schema.hasColumn('posts', 'place')) {
    await knex.schema.alterTable('posts', (table) => {
      table.dropColumn('place');
    });
  }
}
