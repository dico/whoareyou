// The security log outlives what it is about (docs/security.md «Audit log», checklist S-09):
// deleting a household or an account no longer deletes its rows. tenant_id and user_id are
// set to NULL instead of cascading; before the delete, domain/auth/system.ts writes the
// account's e-mail and the household's name into the rows' details (utils/audit.js
// keepWhoInAudit), so a row still says who.
export async function up(knex) {
  await knex.schema.alterTable('audit_log', (table) => {
    table.dropForeign(['tenant_id']);
    table.dropForeign(['user_id']);
  });
  await knex.schema.alterTable('audit_log', (table) => {
    table.foreign('tenant_id').references('id').inTable('tenants').onDelete('SET NULL');
    table.foreign('user_id').references('id').inTable('users').onDelete('SET NULL');
  });
}

export async function down(knex) {
  await knex.schema.alterTable('audit_log', (table) => {
    table.dropForeign(['tenant_id']);
    table.dropForeign(['user_id']);
  });
  await knex.schema.alterTable('audit_log', (table) => {
    table.foreign('tenant_id').references('id').inTable('tenants').onDelete('CASCADE');
    table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
  });
}
