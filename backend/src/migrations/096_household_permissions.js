// Roles and permissions per household (domain/auth/permissions.ts).
//
// 1. A third role, 'limited' («Begrenset», for example for children), next to 'admin'
//    and 'member'. The role stays where it is: users.role at home and tenant_members.role
//    in other households (domain/auth/household.ts, roleIn). Only a value is added to
//    the two ENUMs; no row changes.
// 2. household_permissions: what members and limited members may do in one household,
//    when an admin has changed it from the defaults. No rows: the defaults in
//    shared/contracts/src/permissions.ts. Admins may always do everything, so they have
//    no rows.
export async function up(knex) {
  await knex.raw(
    "ALTER TABLE users MODIFY role ENUM('admin','member','limited') NOT NULL DEFAULT 'member'"
  );
  await knex.raw(
    "ALTER TABLE tenant_members MODIFY role ENUM('admin','member','limited') NULL DEFAULT 'member'"
  );

  if (await knex.schema.hasTable('household_permissions')) return;
  await knex.schema.createTable('household_permissions', (table) => {
    table.increments('id');
    table.integer('tenant_id').unsigned().notNullable()
      .references('id').inTable('tenants').onDelete('CASCADE');
    table.enum('role', ['member', 'limited']).notNullable();
    // An action in PERMISSION_ACTIONS, e.g. 'contacts.delete'.
    table.string('action', 40).notNullable();
    table.enum('scope', ['all', 'own', 'none']).notNullable();
    table.integer('updated_by').unsigned().nullable()
      .references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    table.unique(['tenant_id', 'role', 'action']);
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('household_permissions');
  await knex('tenant_members').where({ role: 'limited' }).update({ role: 'member' });
  await knex('users').where({ role: 'limited' }).update({ role: 'member' });
  await knex.raw("ALTER TABLE tenant_members MODIFY role ENUM('admin','member') NULL DEFAULT 'member'");
  await knex.raw("ALTER TABLE users MODIFY role ENUM('admin','member') NOT NULL DEFAULT 'member'");
}
