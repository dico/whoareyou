// A ZIP is judged by what it says it unpacks to, before anything is unpacked, and adm-zip
// never gives more than that (utils/zip-limits.js).
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { checkZipSize } from '../../src/utils/zip-limits.js';

const zipOf = (...sizes: number[]) => {
  const zip = new AdmZip();
  sizes.forEach((size, i) => zip.addFile(`f${i}.txt`, Buffer.alloc(size)));
  return new AdmZip(zip.toBuffer());
};
const limits = { files: 3, fileBytes: 1000, totalBytes: 2500 };

describe('checkZipSize', () => {
  it('takes an ordinary backup', () => {
    expect(() => checkZipSize(zipOf(1000, 1000, 500).getEntries(), limits)).not.toThrow();
    expect(() => checkZipSize(zipOf(1000, 1000).getEntries())).not.toThrow();
  });

  it('refuses one large file, much in all, and too many files', () => {
    for (const sizes of [[1001], [1000, 1000, 501], [1, 1, 1, 1]]) {
      expect(() => checkZipSize(zipOf(...sizes).getEntries(), limits)).toThrow(
        expect.objectContaining({ statusCode: 413 })
      );
    }
  });

  it('cannot be fooled by a ZIP that says less than it holds', () => {
    const [entry] = zipOf(5000).getEntries() as [AdmZip.IZipEntry];
    entry.header.size = 10;
    let unpacked = 0;
    try {
      unpacked = entry.getData().length;
    } catch {
      // Refused altogether: as good
    }
    expect(unpacked).toBeLessThanOrEqual(10);
  });
});
