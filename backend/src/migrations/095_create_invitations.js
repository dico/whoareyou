// Invitations to a household by link (domain/auth/invitations.ts): the admin chooses how
// long the link lasts (or no expiry), and can send it again or withdraw it. The invited
// member is a users row without a usable password until they accept and choose one.
// Only an addition: v1 neither reads nor writes it, and its own invitations (a password
// in the welcome e-mail) work as before.
export async function up(knex) {
  if (await knex.schema.hasTable('invitations')) return;
  await knex.schema.createTable('invitations', (table) => {
    table.increments('id');
    table.string('uuid', 36).notNullable().unique();
    table.integer('tenant_id').unsigned().notNullable()
      .references('id').inTable('tenants').onDelete('CASCADE');
    table.integer('user_id').unsigned().notNullable()
      .references('id').inTable('users').onDelete('CASCADE');
    // sha256 of the token in the link; the token itself is never stored.
    table.string('token_hash', 64).notNullable().unique();
    // NULL: the link does not expire.
    table.timestamp('expires_at').nullable();
    table.integer('invited_by').unsigned().nullable()
      .references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('sent_at').nullable();
    table.timestamp('accepted_at').nullable();
    table.timestamp('revoked_at').nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    // One invitation per member and household: sending it again replaces the link.
    table.unique(['tenant_id', 'user_id']);
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('invitations');
}
