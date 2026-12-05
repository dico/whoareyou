// 060 and 075 asked for unique indexes whose generated names were longer than
// MySQL's 64 characters. CREATE TABLE ran, the ALTER for the index failed, and
// a re-run skipped the existing table, so databases from before the fix have
// no such index. Fresh databases get them from 060/075 (now with short names).
//
// This adds the missing indexes with the same names. It never deletes rows:
// if duplicates exist, it skips that index and logs a warning instead of
// failing (a failing migration would stop the container from starting).

const INDEXES = [
  {
    table: 'dismissed_suggestions',
    columns: ['tenant_id', 'contact1_id', 'contact2_id', 'suggested_type'],
    name: 'dismissed_suggestions_pair_unique',
  },
  {
    table: 'user_notification_overrides',
    columns: ['user_id', 'tenant_id', 'contact_id', 'type'],
    name: 'user_notification_overrides_unique',
  },
];

async function hasIndex(knex, table, name) {
  const [rows] = await knex.raw('SHOW INDEX FROM ?? WHERE Key_name = ?', [table, name]);
  return rows.length > 0;
}

export async function up(knex) {
  for (const { table, columns, name } of INDEXES) {
    if (!(await knex.schema.hasTable(table))) continue;
    if (await hasIndex(knex, table, name)) continue;
    const dupes = await knex(table)
      .select(columns)
      .count('* as n')
      .groupBy(columns)
      .having('n', '>', 1)
      .limit(1);
    if (dupes.length) {
      console.warn(`[migration 089] ${table} has duplicate rows; unique index ${name} not added`);
      continue;
    }
    await knex.schema.alterTable(table, (t) => t.unique(columns, { indexName: name }));
  }
}

export async function down(knex) {
  for (const { table, name } of INDEXES) {
    if (!(await knex.schema.hasTable(table))) continue;
    if (!(await hasIndex(knex, table, name))) continue;
    await knex.schema.alterTable(table, (t) => t.dropUnique([], name));
  }
}
