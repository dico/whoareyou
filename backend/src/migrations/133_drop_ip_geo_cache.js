// Countries are looked up in a local copy of DB-IP's country database (platform/geoip.ts,
// security checklist S-14), so no address is sent to ipgeolocation.io any more: its cache and
// API key go.
export async function up(knex) {
  await knex.schema.dropTableIfExists('ip_geo_cache');
  await knex('system_settings').where({ key: 'ipgeo_api_key' }).del();
}

export async function down(knex) {
  await knex.schema.createTable('ip_geo_cache', (table) => {
    table.string('ip', 45).primary();
    table.string('country_code', 5).notNullable();
    table.string('country_name', 100).nullable();
    table.string('city', 100).nullable();
    table.string('isp', 200).nullable();
    table.json('raw_data').nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
}
