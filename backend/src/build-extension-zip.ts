// Makes the Chrome extension's zip when the image is built (Dockerfile, stage «extension»):
//   node backend/src/build-extension-zip.ts <extension folder> <out folder>
// The backend serves <out folder>/whoareyou-utvidelse.zip (platform/extension-package.ts).
import fs from 'node:fs';
import path from 'node:path';
import { EXTENSION_ZIP_NAME, extensionFiles, zipExtension } from './platform/extension-package.ts';

const [dir, out] = process.argv.slice(2);
if (!dir || !out) {
  console.error('usage: node build-extension-zip.ts <extension folder> <out folder>');
  process.exit(2);
}

const { version, zip } = zipExtension(dir);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, EXTENSION_ZIP_NAME), zip);
const names = extensionFiles(dir).map((f) => f.name);
console.log(`${EXTENSION_ZIP_NAME}: version ${version}, ${zip.length} bytes, ${names.join(' ')}`);
