// The Chrome extension for download (platform/extension-package.ts): its version, which the
// app compares with the one installed, and the zip. No login: the zip holds no secrets, only
// the extension's own files, and the guide in the app (Innstillinger → Chrome-utvidelse)
// links to it. Mounted in app.js behind the access control and the API's rate limit.
import type { RequestHandler } from 'express';
import { NotFoundError } from '../../platform/errors.ts';
import { EXTENSION_ZIP_NAME, extensionPackage } from '../../platform/extension-package.ts';

function offered() {
  const found = extensionPackage();
  if (!found) throw new NotFoundError('The extension is not available here');
  return found;
}

/** GET /api/extension → { version } */
export const extensionInfoRoute: RequestHandler = (_req, res, next) => {
  try {
    res.set('Cache-Control', 'no-cache').json({ version: offered().version });
  } catch (err) {
    next(err);
  }
};

/** GET /api/extension/whoareyou-utvidelse.zip */
export const extensionZipRoute: RequestHandler = (_req, res, next) => {
  try {
    const zip = offered().zip();
    res
      .set({
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${EXTENSION_ZIP_NAME}"`,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff'
      })
      .send(zip);
  } catch (err) {
    next(err);
  }
};
