// Writes that may be sent twice (platform/idempotency.ts). The composer gives a post and each of
// its photos a key of its own (the Idempotency-Key header); when the network fails and it
// sends them again, the answer to the first one comes back instead of a second post or photo.
//
// idempotency_keys: one row per key and user, with the answer once there is one (status and
// body; both empty while the first request runs). Kept for a day, then taken away.
export async function up(knex) {
  if (await knex.schema.hasTable('idempotency_keys')) return;
  await knex.schema.createTable('idempotency_keys', (table) => {
    table.increments('id').primary();
    table.integer('tenant_id').unsigned().notNullable()
      .references('id').inTable('tenants').onDelete('CASCADE');
    table.integer('user_id').unsigned().notNullable()
      .references('id').inTable('users').onDelete('CASCADE');
    table.string('idem_key', 100).notNullable();
    /** The request the key was first used for («POST /api/posts»). */
    table.string('route', 200).notNullable();
    table.smallint('status').nullable();
    table.text('body', 'mediumtext').nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.unique(['tenant_id', 'user_id', 'idem_key']);
    table.index(['created_at']);
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('idempotency_keys');
}
