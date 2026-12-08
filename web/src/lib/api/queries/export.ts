// Export (admins): the encryption password, the two kinds of backup and the log. Under
// ['export']; every download is logged, so it makes the log stale.
import { queryOptions } from '@tanstack/svelte-query';
import { ExportEncryption, ExportJob, ExportJobStatus, ExportLog } from '#contracts';
import { apiDownload, apiGet, apiSend } from '../client.ts';
import { mutation } from '../mutations.ts';

/** Whether exports are encrypted with a password. */
export const exportEncryptionQuery = () =>
  queryOptions({
    queryKey: ['export', 'encryption'] as const,
    queryFn: ({ signal }) => apiGet('/export/encryption', ExportEncryption, { signal })
  });

/** Who exported what, newest first. */
export const exportLogQuery = () =>
  queryOptions({
    queryKey: ['export', 'log'] as const,
    queryFn: ({ signal }) => apiGet('/export/log', ExportLog, { signal })
  });

/** How far a full backup has come; asked every other second while it is made. */
export const exportJobQuery = (jobId: string) =>
  queryOptions({
    queryKey: ['export', 'job', jobId] as const,
    queryFn: ({ signal }) =>
      apiGet(`/export/status/${encodeURIComponent(jobId)}`, ExportJobStatus, { signal }),
    refetchInterval: (query) => (query.state.data?.status === 'running' ? 2000 : false)
  });

/** A new password for the exports, or '' to stop encrypting them. */
export const setExportPassword = mutation({
  fn: (v: { password: string }) => apiSend('PUT', '/export/encryption', v),
  invalidates: () => [['export', 'encryption']],
  silent: true
});

const skip = (skipEncryption: boolean) => (skipEncryption ? '?skip_encryption=true' : '');

/** The data as JSON in a ZIP, saved at once. Answers with the file name. */
export const downloadData = mutation({
  fn: (v: { skipEncryption: boolean }) =>
    apiDownload(`/export/data${skip(v.skipEncryption)}`, 'whoareyou-export.zip'),
  invalidates: () => [['export', 'log']]
});

/** Starts a full backup, pictures included, made in the background. */
export const startFullExport = mutation({
  fn: (v: { skipEncryption: boolean }) =>
    apiSend('POST', '/export/full', { skip_encryption: v.skipEncryption }, ExportJob),
  invalidates: () => [['export', 'log']]
});

/** Saves a finished full backup. It can be fetched once; the server then deletes it. */
export const downloadFull = mutation({
  fn: (v: { jobId: string }) =>
    apiDownload(`/export/download/${encodeURIComponent(v.jobId)}`, 'whoareyou-full-export.zip'),
  invalidates: () => [['export', 'log']]
});
