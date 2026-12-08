// Export (admins): a backup of the whole household as a ZIP, with or without the pictures,
// optionally encrypted with a password, and a log of who exported what. v1's routes
// (backend/src/routes/export.js); what the ZIP holds is in docs/export.md.
import { z } from 'zod';
import { Flag, Timestamp } from './common.ts';

/** GET /api/export/encryption: whether exports are encrypted (a password is set). */
export const ExportEncryption = z.object({ configured: z.boolean() });
export type ExportEncryption = z.infer<typeof ExportEncryption>;

/** PUT /api/export/encryption: a new password, or '' to stop encrypting. */
export const ExportPasswordInput = z.object({ password: z.string().max(200) });
export type ExportPasswordInput = z.infer<typeof ExportPasswordInput>;

/** started → ready (a full backup waiting to be fetched) → downloaded, or failed. */
export const ExportLogStatus = z.enum(['started', 'ready', 'downloaded', 'failed']);
export type ExportLogStatus = z.infer<typeof ExportLogStatus>;

/** One export in GET /api/export/log, newest first (the last 50). */
export const ExportLogEntry = z.object({
  /** 'data' (JSON only) or 'full' (with pictures) */
  export_type: z.string(),
  status: ExportLogStatus,
  encrypted: Flag,
  ip_address: z.string().nullable(),
  country_code: z.string().nullable(),
  filename: z.string().nullable(),
  file_size: z.number().int().nullable(),
  created_at: Timestamp,
  user_first: z.string(),
  user_last: z.string().nullable()
});
export type ExportLogEntry = z.infer<typeof ExportLogEntry>;

export const ExportLog = z.object({ logs: z.array(ExportLogEntry) });
export type ExportLog = z.infer<typeof ExportLog>;

/** POST /api/export/full: a full backup is made in the background; ask for its status. */
export const ExportJob = z.object({
  jobId: z.string(),
  status: z.literal('running'),
  progress: z.number()
});
export type ExportJob = z.infer<typeof ExportJob>;

/** GET /api/export/status/:jobId: how far it is (0–100), and whether the file is encrypted. */
export const ExportJobStatus = z.object({
  status: z.enum(['running', 'complete', 'failed']),
  progress: z.number(),
  encrypted: z.boolean()
});
export type ExportJobStatus = z.infer<typeof ExportJobStatus>;
