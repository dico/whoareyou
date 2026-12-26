// The export as a backup: every table in the database is either in it or left out with a
// reason (so a new migration cannot fall out of the backup unnoticed), secrets are never in
// it, and the ZIP holds the household's rows, the newer tables included, and no one else's.
// Also: admins only, a password per household, and the log, read with strict contracts.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ExportEncryption,
  ExportLog,
  ExportLogEntry
} from '../../../shared/contracts/src/index.ts';
import { config } from '../../src/config/index.js';
import { columnsByTable, type Row } from '../../src/domain/export/backup.ts';
import { BACKUP_TABLES, LEFT_OUT } from '../../src/domain/export/tables.ts';
import { cleanupOldExports } from '../../src/routes/export.js';
import { app, as, createFamily, db, type Member } from './helpers.ts';

let ola: Member, kari: Member, per: Member;
let tenantId: number;

beforeAll(async () => {
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  tenantId = family.tenantId;
  [per] = (await createFamily(['Per'])).members as [Member];
});

afterAll(async () => {
  await db.destroy();
});

async function download(member: Member, query = '?skip_encryption=true') {
  const res = await request(app)
    .get(`/api/export/data${query}`)
    .set('Authorization', `Bearer ${member.token}`)
    .responseType('blob') // the body as a Buffer
    .expect(200);
  return { body: res.body as Buffer, disposition: String(res.headers['content-disposition']) };
}

function readZip(buffer: Buffer) {
  const zip = new AdmZip(buffer);
  const file = (name: string): unknown => {
    const entry = zip.getEntry(name);
    if (!entry) throw new Error(`${name} is not in the ZIP`);
    return JSON.parse(entry.getData().toString('utf8'));
  };
  return { names: zip.getEntries().map((e) => e.entryName), file, table: (t: string) => file(`tables/${t}.json`) as Row[] };
}

/** Secret-looking columns: none of these may be in a backed-up table unless omitted. */
const SECRET = /_hash$|secret|^token$|^password$|backup_codes/;

describe('what the backup holds', () => {
  it('has every table in the database, or says why it is left out', async () => {
    const inDatabase = [...(await columnsByTable()).keys()].sort();
    const accounted = new Set([...Object.keys(BACKUP_TABLES), ...Object.keys(LEFT_OUT)]);
    // A table here was added by a migration: put it in BACKUP_TABLES or LEFT_OUT (tables.ts).
    expect(inDatabase.filter((t) => !accounted.has(t))).toEqual([]);
    // A table here is named in tables.ts but not in the database.
    expect([...accounted].filter((t) => !inDatabase.includes(t)).sort()).toEqual([]);
    expect(Object.keys(BACKUP_TABLES).filter((t) => t in LEFT_OUT)).toEqual([]);
    for (const reason of Object.values(LEFT_OUT)) expect(reason.length).toBeGreaterThan(10);
  });

  it('finds each table’s rows by columns that exist, and leaves every secret out', async () => {
    const columns = await columnsByTable();
    const has = (table: string, column: string) =>
      (columns.get(table) ?? []).some((c) => c.name === column);
    for (const [table, spec] of Object.entries(BACKUP_TABLES)) {
      const { scope } = spec;
      if (scope.by === 'tenant' || scope.by === 'tenant-or-built-in') {
        expect(has(table, 'tenant_id'), `${table}.tenant_id`).toBe(true);
      }
      if (scope.by === 'parent') {
        expect(has(table, scope.column), `${table}.${scope.column}`).toBe(true);
        expect(has(scope.parent, 'tenant_id'), `${scope.parent}.tenant_id`).toBe(true);
      }
      for (const column of Object.keys(spec.omit ?? {})) {
        expect(has(table, column), `${table}.${column} is omitted but does not exist`).toBe(true);
      }
      const secrets = (columns.get(table) ?? [])
        .map((c) => c.name)
        .filter((c) => SECRET.test(c) && !(spec.omit && c in spec.omit));
      expect(secrets, `secret columns in ${table}`).toEqual([]);
    }
  });
});

describe('the export', () => {
  it('holds the household’s rows, the newer tables included, and nobody else’s', async () => {
    // Data in the newer tables: a group's date, a post with a place hidden as a memory,
    // a circle, a label, a gift event with two honorees.
    const contact = async (first_name: string) =>
      (await as(ola).post('/api/contacts').send({ first_name, last_name: 'Nabo' }).expect(201)).body.contact
        .uuid as string;
    const marte = await contact('Marte');
    const leif = await contact('Leif');
    const group = (await as(ola).post('/api/companies').send({ name: '3B', type: 'class' }).expect(201)).body
      .company.uuid as string;
    await as(ola)
      .post(`/api/companies/${group}/dates`)
      .send({ title: 'Juleavslutning', date: '2026-12-17', time: '17:00', note: 'I gymsalen' })
      .expect(201);
    const post = (
      await as(ola)
        .post('/api/posts')
        .send({ body: 'Påske på hytta', post_date: '2025-04-20', place: 'Hytta, Oppdal', contact_uuids: [marte] })
        .expect(201)
    ).body.post.uuid as string;
    await as(ola).post(`/api/posts/${post}/hide-memory`).expect(204);
    await as(ola).post('/api/circles').send({ name: 'Foreldre', user_uuids: [ola.uuid, kari.uuid] }).expect(201);
    const label = (await as(ola).post('/api/labels').send({ name: 'Naboer', color: '#34C759' }).expect(201)).body
      .label.id as number;
    await as(ola).post(`/api/labels/${label}/contacts`).send({ contact_uuid: marte }).expect(201);
    await as(ola)
      .post('/api/gifts/events')
      .send({ name: 'Bryllup', event_type: 'wedding', honoree_contact_uuids: [marte, leif] })
      .expect(201);

    // Another household's rows must not come along.
    await as(per).post('/api/posts').send({ body: 'Pers hemmelige innlegg' }).expect(201);
    await as(per).post('/api/companies').send({ name: 'Pers klubb', type: 'club' }).expect(201);

    const { body, disposition } = await download(ola);
    expect(disposition).toMatch(/whoareyou-export-\d{4}-\d{2}-\d{2}\.zip"$/);
    const zip = readZip(body);

    // v1's readable files are still there, next to the tables.
    for (const name of ['manifest.json', 'contacts.json', 'posts.json', 'gifts.json']) {
      expect(zip.names).toContain(name);
    }
    const manifest = zip.file('manifest.json') as Record<string, unknown>;
    expect(manifest.version).toBe('2.0');
    expect(manifest.migration).toMatch(/^\d{3}_.+\.js$/);
    expect(manifest.leftOut).toEqual(LEFT_OUT);
    expect(Object.keys(manifest.tables as object)).toEqual(Object.keys(BACKUP_TABLES));
    for (const table of Object.keys(BACKUP_TABLES)) expect(zip.names).toContain(`tables/${table}.json`);

    const posts = zip.table('posts');
    const easter = posts.find((p) => p.uuid === post);
    expect(easter?.place).toBe('Hytta, Oppdal');
    expect(zip.table('memory_hidden').map((h) => h.post_id)).toEqual([easter?.id]);
    expect(zip.table('post_contacts').map((pc) => pc.post_id)).toContain(easter?.id);
    expect(zip.table('group_dates').map((d) => [d.title, d.date, d.time])).toEqual([
      ['Juleavslutning', '2026-12-17', '17:00:00']
    ]);
    expect(zip.table('visibility_circles').map((c) => c.name)).toEqual(['Foreldre']);
    expect(zip.table('visibility_circle_members')).toHaveLength(2);
    expect(zip.table('labels').map((l) => l.name)).toEqual(['Naboer']);
    expect(zip.table('contact_labels')).toHaveLength(1);
    expect(zip.table('gift_events').map((e) => e.name)).toEqual(['Bryllup']);
    expect(zip.table('gift_event_honorees')).toHaveLength(2);

    // The accounts, without their secrets.
    const users = zip.table('users');
    expect(users.map((u) => u.first_name).sort()).toEqual(['Kari', 'Ola']);
    for (const user of users) {
      for (const secret of Object.keys(BACKUP_TABLES.users?.omit ?? {})) expect(user).not.toHaveProperty(secret);
    }

    // Nothing from Per's household: every row with a tenant is this one (or built in).
    for (const table of Object.keys(BACKUP_TABLES)) {
      for (const row of zip.table(table)) {
        if (table === 'tenants') expect(row.id).toBe(tenantId);
        else if ('tenant_id' in row && table !== 'users') expect([tenantId, null]).toContain(row.tenant_id);
      }
    }
    expect(JSON.stringify(posts)).not.toContain('Pers hemmelige');
    expect(zip.table('companies').map((c) => c.name)).toEqual(['3B']);
  });

  it('is for admins only, and logs every download', async () => {
    await as(kari).get('/api/export/data').expect(403);
    await as(kari).post('/api/export/full').send({}).expect(403);
    await as(kari).get('/api/export/encryption').expect(403);
    await as(kari).get('/api/export/log').expect(403);

    const log = ExportLog.extend({ logs: ExportLogEntry.strict().array() })
      .strict()
      .parse((await as(ola).get('/api/export/log').expect(200)).body);
    const last = log.logs[0];
    expect(last).toMatchObject({ export_type: 'data', status: 'downloaded', encrypted: false, user_first: 'Ola' });
    expect(last?.filename).toMatch(/^whoareyou-export-.+\.zip$/);
    expect(last?.file_size).toBeGreaterThan(0);
  });

  it('is encrypted with the household’s own password, which no other household changes', async () => {
    const status = async (member: Member) =>
      ExportEncryption.strict().parse((await as(member).get('/api/export/encryption').expect(200)).body).configured;
    expect(await status(ola)).toBe(false);
    await as(ola).put('/api/export/encryption').send({ password: 'hemmelig-passord' }).expect(200);
    expect(await status(ola)).toBe(true);
    expect(await status(per)).toBe(false);
    await as(per).put('/api/export/encryption').send({ password: '' }).expect(200);
    expect(await status(ola)).toBe(true);

    // AES-256-GCM: salt (16) + iv (12) + tag (16) + data, the key from PBKDF2 (docs/export.md).
    const { body, disposition } = await download(ola, '');
    expect(disposition).toMatch(/\.zip\.enc"$/);
    const key = crypto.pbkdf2Sync('hemmelig-passord', body.subarray(0, 16), 310000, 32, 'sha256');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, body.subarray(16, 28));
    decipher.setAuthTag(body.subarray(28, 44));
    const plain = Buffer.concat([decipher.update(body.subarray(44)), decipher.final()]);
    expect(readZip(plain).names).toContain('tables/posts.json');

    await as(ola).put('/api/export/encryption').send({ password: '' }).expect(200);
    expect(await status(ola)).toBe(false);
  });
});

describe('downloads left behind', () => {
  it('are removed when they are over an hour old, by the job, whether or not anyone exports again', () => {
    const temp = path.join(config.uploads.dir, 'temp');
    fs.mkdirSync(temp, { recursive: true });
    const [old, fresh, other] = ['export-old.zip', 'export-new.zip', 'annet.zip'].map((f) => path.join(temp, f)) as [string, string, string];
    for (const file of [old, fresh, other]) fs.writeFileSync(file, 'x');
    const past = new Date(Date.now() - 2 * 3_600_000);
    fs.utimesSync(old, past, past);
    fs.utimesSync(other, past, past);
    cleanupOldExports();
    expect([old, fresh, other].map((f) => fs.existsSync(f))).toEqual([false, true, true]);
    fs.rmSync(fresh);
    fs.rmSync(other);
  });
});
