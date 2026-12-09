// The Chrome extension for download (GET /api/extension and its zip): no login needed, the
// version as the contract says, and the zip as a download with the extension's files only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EXTENSION_ZIP_PATH, ExtensionInfo } from '../../../shared/contracts/src/index.ts';
import { app, db } from './helpers.ts';

let root: string;

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'way-ext-api-'));
  const dir = path.join(root, 'extension');
  fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ version: '1.4.2' }));
  fs.writeFileSync(path.join(dir, 'bridge.js'), '// bridge');
  fs.writeFileSync(path.join(dir, 'package.json'), '{}');
  fs.writeFileSync(path.join(dir, 'test', 'bridge.test.mjs'), '// test');
  process.env.EXTENSION_ZIP = path.join(root, 'no-such.zip');
  process.env.EXTENSION_DIR = dir;
});

afterAll(async () => {
  delete process.env.EXTENSION_ZIP;
  delete process.env.EXTENSION_DIR;
  fs.rmSync(root, { recursive: true, force: true });
  await db.destroy();
});

describe('GET /api/extension', () => {
  it('says the version on offer, without a login', async () => {
    const res = await request(app).get('/api/extension').expect(200);
    expect(ExtensionInfo.parse(res.body)).toEqual({ version: '1.4.2' });
  });

  it('gives the zip as a download, with only what the extension runs on', async () => {
    const res = await request(app)
      .get(EXTENSION_ZIP_PATH)
      .responseType('blob') // the body as a Buffer
      .expect(200);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toBe('attachment; filename="whoareyou-utvidelse.zip"');
    const names = new AdmZip(res.body as Buffer).getEntries().map((e) => e.entryName).sort();
    expect(names).toEqual(['bridge.js', 'manifest.json']);
  });

  it('is not found when there is no extension here', async () => {
    const dir = process.env.EXTENSION_DIR;
    process.env.EXTENSION_DIR = path.join(root, 'missing');
    try {
      const info = await request(app).get('/api/extension').expect(404);
      expect(info.body.code).toBe('not_found');
      await request(app).get(EXTENSION_ZIP_PATH).expect(404);
    } finally {
      process.env.EXTENSION_DIR = dir;
    }
  });
});
