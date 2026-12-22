// An info screen can be locked to where it is shown from (docs/security-public.md «Signage»):
// `allowed_ips` takes IPv4 addresses, IPv4 ranges (CIDR) and single IPv6 addresses, and
// `allowed_countries` two-letter codes, both comma-separated and read by the same rule as the
// system's IP and country whitelists (utils/ip.js decideAccess). NULL: from anywhere.
export async function up(knex) {
  await knex.schema.alterTable('signage_screens', (table) => {
    table.text('allowed_ips').nullable();
    table.text('allowed_countries').nullable();
  });
}

export async function down(knex) {
  await knex.schema.alterTable('signage_screens', (table) => {
    table.dropColumn('allowed_ips');
    table.dropColumn('allowed_countries');
  });
}
