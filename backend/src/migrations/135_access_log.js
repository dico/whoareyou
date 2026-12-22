// The access log (docs/security.md «Access log», checklist S-10): one row per call with a
// login, an AI token or a portal guest: who, which household, method, the route's pattern
// and the ids in the address, status, how many rows a list held, address, country and
// browser. Never the body or the
// query string. Written in batches by platform/access-log.ts, kept for 12 months.
//
// No foreign keys: the log outlives the accounts, tokens and households it names, and a
// check on every insert buys nothing here. The ids stay as they were.
export async function up(knex) {
  await knex.schema.createTable('access_log', (table) => {
    table.bigIncrements('id').primary();
    table.timestamp('created_at').notNullable();
    table.integer('tenant_id').unsigned().nullable();
    table.integer('user_id').unsigned().nullable();
    table.integer('api_token_id').unsigned().nullable();
    table.integer('portal_guest_id').unsigned().nullable();
    table.string('method', 7).notNullable();
    table.string('route', 200).notNullable();
    table.json('params').nullable();
    table.smallint('status').unsigned().notNullable();
    table.integer('row_count').unsigned().nullable();
    table.string('ip_address', 45).nullable();
    // ISO code, LOCAL for the local network, null when not known (platform/geoip.ts)
    table.string('country', 5).nullable();
    table.string('device', 100).nullable();

    table.index(['created_at']);
    table.index(['user_id', 'created_at']);
    table.index(['api_token_id', 'created_at']);
    table.index(['portal_guest_id', 'created_at']);
    table.index(['tenant_id', 'created_at']);
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('access_log');
}
