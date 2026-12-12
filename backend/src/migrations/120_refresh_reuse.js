// Reuse detection for the refresh token (domain/auth/sessions.ts, docs/security-auth.md «Session
// cookie»). A refresh token that has been swapped out and is presented again is a sign it was
// copied: the session is ended.
//
// sessions.refresh_previous_at: when the token before the current one was swapped out. It may
// get a new cookie (the answer that carried the current one was lost) only shortly after that.
//
// retired_refresh_tokens: every token a session swapped out for good, so that one turning up
// again is recognised. They go with the session (cleanExpiredSessions, deleting a household).
export async function up(knex) {
  if (!(await knex.schema.hasColumn('sessions', 'refresh_previous_at'))) {
    await knex.schema.alterTable('sessions', (table) => {
      table.timestamp('refresh_previous_at').nullable();
    });
  }
  if (!(await knex.schema.hasTable('retired_refresh_tokens'))) {
    await knex.schema.createTable('retired_refresh_tokens', (table) => {
      table.string('token_hash', 64).primary();
      table.integer('session_id').unsigned().notNullable()
        .references('id').inTable('sessions').onDelete('CASCADE');
      table.timestamp('retired_at').notNullable().defaultTo(knex.fn.now());
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('retired_refresh_tokens');
  if (await knex.schema.hasColumn('sessions', 'refresh_previous_at')) {
    await knex.schema.alterTable('sessions', (table) => {
      table.dropColumn('refresh_previous_at');
    });
  }
}
