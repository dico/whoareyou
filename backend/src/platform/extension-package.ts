// The Chrome extension (extension/) as a zip for the family to download from the app
// (Innstillinger → Chrome-utvidelse in web/), and its version, so the app can tell when the
// one installed in Chrome is older than the one offered.
//
// In the image the zip is made when the image is built (Dockerfile, stage «extension», with
// build-extension-zip.ts) and lies at /app/downloads/whoareyou-utvidelse.zip, so it always
// matches the deployed app (the image has no extension folder). On dev there is no image
// build: docker-compose.yml mounts extension/ at /app/extension, and the zip is made from the
// folder when asked, so it follows the folder as it changes; the folder wins over a zip left
// in a dev image. Both ways use extensionFiles() below: only what the extension runs
// on, never its tests, package.json, README, dot-files or links out of the folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';

export const EXTENSION_ZIP_NAME = 'whoareyou-utvidelse.zip';

/** /app in the image (backend/src/platform → three up), the repo root in a checkout. */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Where to look; EXTENSION_ZIP and EXTENSION_DIR override (the API tests use them). */
function sources() {
  return {
    zip: process.env.EXTENSION_ZIP || path.join(ROOT, 'downloads', EXTENSION_ZIP_NAME),
    dir: process.env.EXTENSION_DIR || path.join(ROOT, 'extension')
  };
}

/** Folders and files the extension does not need to run. */
const LEFT_OUT_DIRS = new Set(['test', 'tests', 'fixtures', 'node_modules']);
const LEFT_OUT_FILES = new Set(['package.json', 'package-lock.json', 'README.md']);
/** What Chrome loads: scripts, the manifest, pages, styles and icons. */
const KINDS = /\.(?:js|json|html|css|png|svg)$/i;
const MAX_FILES = 200;
const MAX_BYTES = 10 * 1024 * 1024;

export type ExtensionFile = { name: string; file: string };

/**
 * The files of the extension in `dir`, by their path in the zip («icons/16.png»), sorted.
 * Links (symlinks) are skipped, so nothing outside the folder can end up in the zip.
 */
export function extensionFiles(dir: string): ExtensionFile[] {
  const found: ExtensionFile[] = [];
  let bytes = 0;
  const walk = (folder: string, prefix: string) => {
    const entries = fs.readdirSync(folder, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const file = path.join(folder, entry.name);
      const name = prefix + entry.name;
      if (entry.isDirectory()) {
        if (!LEFT_OUT_DIRS.has(entry.name)) walk(file, `${name}/`);
        continue;
      }
      if (!entry.isFile() || LEFT_OUT_FILES.has(entry.name) || !KINDS.test(entry.name)) continue;
      if (/\.test\.[a-z]+$/i.test(entry.name)) continue;
      bytes += fs.statSync(file).size;
      found.push({ name, file });
      if (found.length > MAX_FILES || bytes > MAX_BYTES) {
        throw new Error(`extension: more than ${MAX_FILES} files or ${MAX_BYTES} bytes in ${dir}`);
      }
    }
  };
  walk(dir, '');
  return found;
}

/** The version in a manifest.json («1.2.0»); throws when it has none Chrome would take. */
export function manifestVersion(text: string): string {
  const version: unknown = (JSON.parse(text) as { version?: unknown }).version;
  if (typeof version !== 'string' || !/^\d{1,9}(?:\.\d{1,9}){0,3}$/.test(version)) {
    throw new Error('extension: manifest.json has no valid version');
  }
  return version;
}

/**
 * The manifest for the zip people install: the bridge (bridge.js) runs on https pages only.
 * The plain-http addresses in the folder's manifest are for dev: any program on the user's own
 * machine could serve a page on them, and ask the extension to open addresses as the user.
 */
function releaseManifest(text: string): string {
  const manifest = JSON.parse(text) as { content_scripts?: { matches: string[] }[] };
  for (const script of manifest.content_scripts ?? []) {
    script.matches = script.matches.filter((match) => match.startsWith('https://'));
  }
  manifest.content_scripts = manifest.content_scripts?.filter((script) => script.matches.length);
  return JSON.stringify(manifest, null, 2);
}

/** The extension in `dir` as a zip, with its files at the top (manifest.json beside the rest). */
export function zipExtension(dir: string): { version: string; zip: Buffer } {
  const files = extensionFiles(dir);
  const manifest = files.find((f) => f.name === 'manifest.json');
  if (!manifest) throw new Error(`extension: no manifest.json in ${dir}`);
  const text = fs.readFileSync(manifest.file, 'utf8');
  const version = manifestVersion(text);
  const zip = new AdmZip();
  for (const f of files) zip.addFile(f.name, f === manifest ? Buffer.from(releaseManifest(text)) : fs.readFileSync(f.file));
  return { version, zip: zip.toBuffer() };
}

export type ExtensionPackage = { version: string; zip: () => Buffer };

let built: { key: string; version: string; zip: Buffer } | null = null;

/** A key that changes when the file (or one of the folder's files) does. */
function stamp(files: string[]): string {
  return files
    .map((file) => {
      const s = fs.statSync(file);
      return `${file}:${s.size}:${s.mtimeMs}`;
    })
    .join('|');
}

/**
 * The zip on offer and its version: made from the extension folder where there is one (dev,
 * a checkout), or else the one made with the image. Null when there is neither. Kept until
 * the files change.
 */
export function extensionPackage(): ExtensionPackage | null {
  const { zip, dir } = sources();
  if (fs.existsSync(path.join(dir, 'manifest.json'))) {
    // Its version at once; the zip only when it is downloaded, and again after a change.
    const version = manifestVersion(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    return {
      version,
      zip: () => {
        const key = stamp(extensionFiles(dir).map((f) => f.file));
        if (built?.key !== key) built = { key, ...zipExtension(dir) };
        return built.zip;
      }
    };
  }
  if (fs.existsSync(zip)) {
    const key = stamp([zip]);
    if (built?.key !== key) {
      const buffer = fs.readFileSync(zip);
      const manifest = new AdmZip(buffer).getEntry('manifest.json');
      if (!manifest) throw new Error(`extension: no manifest.json in ${zip}`);
      built = { key, version: manifestVersion(manifest.getData().toString('utf8')), zip: buffer };
    }
    const ready = built;
    return { version: ready.version, zip: () => ready.zip };
  }
  return null;
}
