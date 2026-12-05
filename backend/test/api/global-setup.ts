// Creates a fresh test database and runs every migration before the API tests.
// Refuses to run unless NODE_ENV=test and the database name ends in _test, so it
// can never drop a real database.
import knex from 'knex';

export default async function setup(): Promise<void> {
  const name = process.env.DB_NAME ?? '';
  if (process.env.NODE_ENV !== 'test' || !name.endsWith('_test')) {
    throw new Error(`API tests need NODE_ENV=test and a DB_NAME ending in _test (got "${name}")`);
  }
  const connection = {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? ''
  };

  const admin = knex({ client: 'mysql2', connection });
  for (let attempt = 1; ; attempt++) {
    try {
      await admin.raw('SELECT 1');
      break;
    } catch (err) {
      if (attempt >= 30) throw err;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  await admin.raw('DROP DATABASE IF EXISTS ??', [name]);
  await admin.raw('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci', [name]);
  await admin.destroy();

  const { default: knexConfig } = await import('../../knexfile.js');
  const db = knex(knexConfig);
  await db.migrate.latest();
  await db.destroy();
}
