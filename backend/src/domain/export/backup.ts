// Reads one household's backup: every table in BACKUP_TABLES (./tables.ts), all columns but the
// secrets, for tables/<name>.json in the export ZIP. Reading only; the export route builds
// the ZIP and writes the export log.
import { db } from '../../db.js';
import { BACKUP_TABLES, LEFT_OUT, type BackupTable } from './tables.ts';

export type Row = Record<string, unknown>;

export type Backup = {
  /** The rows of each table, by table name, in BACKUP_TABLES order. */
  tables: Record<string, Row[]>;
  /** The last migration that has run, so a restore knows which schema the rows fit. */
  migration: string | null;
};

type ColumnRow = { table_name: string; column_name: string; data_type: string };

/** The columns of every table in the database, by table. */
export async function columnsByTable(): Promise<Map<string, { name: string; type: string }[]>> {
  const [rows] = (await db.raw(
    `SELECT table_name AS table_name, column_name AS column_name, data_type AS data_type
       FROM information_schema.columns
      WHERE table_schema = DATABASE()
      ORDER BY table_name, ordinal_position`
  )) as [ColumnRow[]];
  const byTable = new Map<string, { name: string; type: string }[]>();
  for (const row of rows) {
    const list = byTable.get(row.table_name) ?? [];
    list.push({ name: row.column_name, type: row.data_type });
    byTable.set(row.table_name, list);
  }
  return byTable;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A DATE column as the calendar day it holds. The driver reads it as midnight in the
 * server's time zone, so the day is read back the same way, never through UTC.
 */
function calendarDay(value: unknown): unknown {
  if (!(value instanceof Date)) return value;
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function rowsOf(table: string, spec: BackupTable, tenantId: number, ordered: boolean) {
  const query = db(table).select(`${table}.*`);
  const { scope } = spec;
  switch (scope.by) {
    case 'tenant':
      query.where('tenant_id', tenantId);
      break;
    case 'tenant-or-built-in':
      query.where((w) => w.where('tenant_id', tenantId).orWhereNull('tenant_id'));
      break;
    case 'household':
      query.where('id', tenantId);
      break;
    case 'members':
      query.where((w) =>
        w
          .whereIn('id', db('tenant_members').select('user_id').where('tenant_id', tenantId))
          .orWhere('tenant_id', tenantId)
      );
      break;
    case 'parent':
      query.whereIn(scope.column, db(scope.parent).select('id').where('tenant_id', tenantId));
      break;
  }
  if (ordered) query.orderBy('id');
  return query as Promise<Row[]>;
}

/** Every table in the backup for one household. */
export async function readBackup(tenantId: number): Promise<Backup> {
  const columns = await columnsByTable();
  const tables: Record<string, Row[]> = {};
  for (const [table, spec] of Object.entries(BACKUP_TABLES)) {
    const cols = columns.get(table) ?? [];
    const days = cols.filter((c) => c.type === 'date').map((c) => c.name);
    const omit = Object.keys(spec.omit ?? {});
    const rows = await rowsOf(table, spec, tenantId, cols.some((c) => c.name === 'id'));
    tables[table] = rows.map((row) => {
      const out: Row = { ...row };
      for (const name of omit) delete out[name];
      for (const name of days) out[name] = calendarDay(out[name]);
      return out;
    });
  }
  const last = (await db('knex_migrations').orderBy('id', 'desc').first('name')) as
    | { name: string }
    | undefined;
  return { tables, migration: last?.name ?? null };
}

/** What the manifest says about the tables: rows per table, and what is not in it and why. */
export function backupManifest(backup: Backup) {
  return {
    migration: backup.migration,
    tables: Object.fromEntries(Object.entries(backup.tables).map(([t, rows]) => [t, rows.length])),
    leftOut: LEFT_OUT,
    omittedColumns: Object.fromEntries(
      Object.entries(BACKUP_TABLES)
        .filter(([, spec]) => spec.omit)
        .map(([t, spec]) => [t, spec.omit])
    )
  };
}

/**
 * The files under /uploads that the backup's rows point at: photos of people and groups,
 * group logos and everything attached to posts, the trash included. Thumbnails and medium
 * sizes are left out, as in v1: they are made again from the originals.
 */
export function backupMedia(backup: Backup): string[] {
  const paths = new Set<string>();
  const add = (table: string, column: string) => {
    for (const row of backup.tables[table] ?? []) {
      const value = row[column];
      if (typeof value === 'string' && value) paths.add(value);
    }
  };
  add('contact_photos', 'file_path');
  add('company_photos', 'file_path');
  add('companies', 'logo_path');
  add('post_media', 'file_path');
  return [...paths];
}
