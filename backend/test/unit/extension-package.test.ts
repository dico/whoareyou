// The Chrome extension as a zip (platform/extension-package.ts): only the files it runs on,
// never tests, package.json, dot-files or links out of the folder; the version from its
// manifest; the zip made with the image first, the folder (dev) otherwise.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  extensionFiles,
  extensionPackage,
  manifestVersion,
  zipExtension
} from '../../src/platform/extension-package.ts';

let root: string;
let dir: string;

function write(file: string, text = 'x') {
  const at = path.join(dir, file);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, text);
}

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'way-ext-'));
  dir = path.join(root, 'extension');
  write('manifest.json', JSON.stringify({ manifest_version: 3, version: '1.2.0' }));
  for (const f of ['background.js', 'bridge.js', 'options.html', 'icons/16.png', 'icons/128.png']) write(f);
  // Not needed to run it
  for (const f of ['package.json', 'README.md', 'test/bridge.test.mjs', 'test/fixtures/page.html']) write(f);
  for (const f of ['.env', '.git/config', 'notes.txt', 'extract.test.js', 'node_modules/x/index.js']) write(f);
  fs.writeFileSync(path.join(root, 'secret.js'), 'outside');
  try {
    fs.symlinkSync(path.join(root, 'secret.js'), path.join(dir, 'linked.js'));
    fs.symlinkSync(root, path.join(dir, 'up'));
  } catch {
    // No symlinks on this file system: the rest still holds.
  }
});

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

afterEach(() => {
  delete process.env.EXTENSION_ZIP;
  delete process.env.EXTENSION_DIR;
});

const SHIPPED = [
  'background.js',
  'bridge.js',
  'icons/128.png',
  'icons/16.png',
  'manifest.json',
  'options.html'
];

describe('extensionFiles', () => {
  it('takes what Chrome loads, and leaves out tests, package files, dot-files and links', () => {
    expect(extensionFiles(dir).map((f) => f.name).sort()).toEqual(SHIPPED);
  });
});

describe('manifestVersion', () => {
  it('reads a version Chrome takes, and refuses anything else', () => {
    expect(manifestVersion('{"version":"1.2.0"}')).toBe('1.2.0');
    expect(manifestVersion('{"version":"2"}')).toBe('2');
    for (const bad of ['{}', '{"version":"1.2.0-beta"}', '{"version":1}', '{"version":"1.2.3.4.5"}']) {
      expect(() => manifestVersion(bad)).toThrow();
    }
  });
});

describe('zipExtension', () => {
  it('puts the files at the top of the zip, as they are', () => {
    const { version, zip } = zipExtension(dir);
    expect(version).toBe('1.2.0');
    const entries = new AdmZip(zip).getEntries().filter((e) => !e.isDirectory);
    expect(entries.map((e) => e.entryName).sort()).toEqual(SHIPPED);
    expect(new AdmZip(zip).readAsText('manifest.json')).toContain('"1.2.0"');
  });
});

describe('the manifest in the zip', () => {
  it('lets no plain-http page talk to the extension, and keeps the rest', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'way-ext-real-'));
    const manifest = {
      manifest_version: 3,
      version: '1.0.0',
      host_permissions: ['https://*/*', 'http://*/*'],
      content_scripts: [
        { matches: ['https://way.example.com/*', 'http://192.168.1.2:7600/*', 'http://localhost/*'], js: ['bridge.js'] }
      ]
    };
    fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(manifest));
    const zipped = JSON.parse(new AdmZip(zipExtension(folder).zip).readAsText('manifest.json'));
    fs.rmSync(folder, { recursive: true });
    expect(zipped).toEqual({
      ...manifest,
      content_scripts: [{ matches: ['https://way.example.com/*'], js: ['bridge.js'] }]
    });
  });
});

describe('extensionPackage', () => {
  it('uses the zip made with the image when there is no folder (prod)', () => {
    const out = path.join(root, 'downloads');
    fs.mkdirSync(out, { recursive: true });
    const other = new AdmZip();
    other.addFile('manifest.json', Buffer.from(JSON.stringify({ version: '1.3.0' })));
    fs.writeFileSync(path.join(out, 'whoareyou-utvidelse.zip'), other.toBuffer());
    process.env.EXTENSION_ZIP = path.join(out, 'whoareyou-utvidelse.zip');
    process.env.EXTENSION_DIR = path.join(root, 'nothing');
    const offered = extensionPackage();
    expect(offered?.version).toBe('1.3.0');
    expect(new AdmZip(offered?.zip()).getEntries().map((e) => e.entryName)).toEqual(['manifest.json']);
  });

  it('makes it from the folder where there is one (dev), and again after a change', () => {
    process.env.EXTENSION_ZIP = path.join(root, 'downloads', 'whoareyou-utvidelse.zip');
    process.env.EXTENSION_DIR = dir;
    const offered = extensionPackage();
    expect(offered?.version).toBe('1.2.0');
    expect(new AdmZip(offered?.zip()).readAsText('bridge.js')).toBe('x');
    write('bridge.js', 'changed');
    expect(new AdmZip(extensionPackage()?.zip()).readAsText('bridge.js')).toBe('changed');
  });

  it('is null when there is neither', () => {
    process.env.EXTENSION_ZIP = path.join(root, 'none.zip');
    process.env.EXTENSION_DIR = path.join(root, 'nothing');
    expect(extensionPackage()).toBeNull();
  });
});
