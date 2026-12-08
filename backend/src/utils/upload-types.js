// What uploaded files are stored as, and how /uploads serves them (app.js).
//
// A file's extension decides the Content-Type it is served with, so it is never taken
// from the name the client sent (which could be page.html): it follows from the allowed
// type. Pictures and videos are shown in the page, and so are PDFs and plain text, which
// v1 previews in a frame (post-list.js) and which run no script on the app's origin
// (always with nosniff). Everything else is a download (Content-Disposition: attachment),
// and anything that is not a known document is sent as bytes (application/octet-stream),
// so an .html, .svg or .js that got in some other way (or before this) never runs here.
import path from 'path';

const EXTENSION_OF = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'video/x-msvideo': '.avi',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'text/plain': '.txt',
  'text/csv': '.csv',
};

/** The extension to store a video or document under, from its (allowed) type. */
export function storedExtension(mimetype) {
  return EXTENSION_OF[mimetype] ?? '.bin';
}

/** Shown in the page: raster pictures, videos, PDFs and plain text. */
const INLINE = new Set([
  '.webp', '.jpg', '.jpeg', '.png', '.gif', '.avif', '.heic', '.heif',
  '.mp4', '.webm', '.mov', '.m4v', '.avi',
  '.pdf', '.txt',
]);
/** Downloaded with their own type. */
const DOCUMENTS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.txt', '.csv']);

/** Headers for a file under /uploads, by its extension on disk. */
export function uploadHeaders(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const headers = { 'X-Content-Type-Options': 'nosniff' };
  if (INLINE.has(ext)) return headers;
  headers['Content-Disposition'] = 'attachment';
  if (!DOCUMENTS.has(ext)) headers['Content-Type'] = 'application/octet-stream';
  return headers;
}
