// An API token can be locked to addresses (docs/security-auth.md «API tokens»): IPv4
// addresses, IPv4 ranges (CIDR) and single IPv6 addresses, comma-separated, read with the
// same matching as trusted networks (utils/ip.js). NULL lets the token in from anywhere.
export async function up(knex) {
  await knex.schema.alterTable('api_tokens', (table) => {
    table.text('allowed_ips').nullable();
  });
}

export async function down(knex) {
  await knex.schema.alterTable('api_tokens', (table) => {
    table.dropColumn('allowed_ips');
  });
}
