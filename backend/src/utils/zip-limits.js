// A ZIP says in its own list how big each file gets when unpacked, and adm-zip never unpacks
// more than that. So the list is checked before anything is unpacked: a small ZIP that grows
// to fill the memory would otherwise stop the whole app.
import { AppError } from './errors.js';

const MB = 1024 * 1024;
export const ZIP_LIMITS = { files: 20_000, fileBytes: 500 * MB, totalBytes: 4096 * MB };

/** Throws a 413 when the ZIP has too many files, or unpacks to too much. */
export function checkZipSize(entries, limits = ZIP_LIMITS) {
  let total = 0;
  for (const entry of entries) {
    const size = entry.header.size;
    total += size;
    if (size > limits.fileBytes || total > limits.totalBytes) {
      throw new AppError('The ZIP file is too large when unpacked', 413);
    }
  }
  if (entries.length > limits.files) throw new AppError('The ZIP file has too many files', 413);
}
