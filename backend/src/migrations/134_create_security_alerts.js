// Security alerts to the household's admins and the system admins (checklist S-08, S-12;
// domain/notifications/security-alerts.ts). One row per kind and target («a new country for
// this account», «failed logins from this address»): last_sent_at throttles each to one alert
// an hour, and the Pulse check reads which kinds fired in the last hour. The many-reads alert
// reads audit_log by action and time, which its index (action, created_at) from 081 serves.
export async function up(knex) {
  await knex.schema.createTable('security_alerts', (table) => {
    table.increments('id').primary();
    table.string('kind', 40).notNullable();
    // What it is about, with the household («12:user:7», «system:ip:203.0.113.9»)
    table.string('target', 191).notNullable();
    table.integer('tenant_id').unsigned().nullable().references('id').inTable('tenants').onDelete('CASCADE');
    table.integer('count').unsigned().notNullable().defaultTo(1);
    table.timestamp('last_sent_at').notNullable().defaultTo(knex.fn.now());
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.unique(['kind', 'target']);
    table.index(['last_sent_at']);
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('security_alerts');
}
