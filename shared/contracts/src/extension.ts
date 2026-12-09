import { z } from 'zod';

/** The Chrome extension's zip, made from extension/ (backend: platform/extension-package.ts). */
export const EXTENSION_ZIP_PATH = '/api/extension/whoareyou-utvidelse.zip';

/** GET /api/extension (no login): the version of the zip on offer, as in its manifest.json. */
export const ExtensionInfo = z.object({
  version: z.string().regex(/^\d{1,9}(?:\.\d{1,9}){0,3}$/)
});
export type ExtensionInfo = z.infer<typeof ExtensionInfo>;
