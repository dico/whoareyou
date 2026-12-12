// The refresh token moves to an httpOnly cookie (docs/security-auth.md, «Session cookie»), and
// with it two things the session row has to remember now that the browser keeps nothing but
// the cookie:
//
// previous_refresh_token_hash, refresh_rotated_at: every refresh swaps the token. The one
// before keeps working until the new one has been used once, so a refresh whose answer was
// lost, or two tabs refreshing at the same moment, do not sign anybody out.
//
// active_tenant_id: the household the session is in (null = the user's own). Switching
// household sets it, and a refresh gives an access token for it, so a reload stays in the
// household you switched to. Only adds.
export async function up(knex) {
  if (!(await knex.schema.hasColumn('sessions', 'previous_refresh_token_hash'))) {
    await knex.schema.alterTable('sessions', (table) => {
      table.string('previous_refresh_token_hash', 64).nullable().index();
      table.timestamp('refresh_rotated_at').nullable();
    });
  }
  if (!(await knex.schema.hasColumn('sessions', 'active_tenant_id'))) {
    await knex.schema.alterTable('sessions', (table) => {
      table.integer('active_tenant_id').unsigned().nullable()
        .references('id').inTable('tenants').onDelete('SET NULL');
    });
  }
}

export async function down(knex) {
  if (await knex.schema.hasColumn('sessions', 'active_tenant_id')) {
    await knex.schema.alterTable('sessions', (table) => {
      table.dropForeign(['active_tenant_id']);
      table.dropColumn('active_tenant_id');
    });
  }
  if (await knex.schema.hasColumn('sessions', 'previous_refresh_token_hash')) {
    await knex.schema.alterTable('sessions', (table) => {
      table.dropIndex(['previous_refresh_token_hash']);
      table.dropColumn('previous_refresh_token_hash');
      table.dropColumn('refresh_rotated_at');
    });
  }
}
