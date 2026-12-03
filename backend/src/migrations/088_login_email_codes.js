// One-time login codes sent by email. Used as the second step when a user
// without an authenticator app (TOTP) logs in from outside the trusted
// network. One active code per user: a new login replaces it. Only a
// SHA-256 hash is stored, bound to the login challenge it was issued for.
export async function up(knex) {
  if (await knex.schema.hasColumn('users', 'email_otp_hash')) return;
  await knex.schema.alterTable('users', (table) => {
    table.string('email_otp_hash', 64).nullable();
    table.timestamp('email_otp_expires_at').nullable();
    table.timestamp('email_otp_sent_at').nullable();
    table.tinyint('email_otp_attempts').unsigned().notNullable().defaultTo(0);
    table.tinyint('email_otp_sends').unsigned().notNullable().defaultTo(0);
  });
}

export async function down(knex) {
  await knex.schema.alterTable('users', (table) => {
    table.dropColumn('email_otp_hash');
    table.dropColumn('email_otp_expires_at');
    table.dropColumn('email_otp_sent_at');
    table.dropColumn('email_otp_attempts');
    table.dropColumn('email_otp_sends');
  });
}
