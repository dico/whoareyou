// The one error middleware. Mounted last in app.js.
// Known errors get their status and { error, code, fields? }; anything else is
// logged and answered with a 500 that says nothing about the cause.
import type { ErrorRequestHandler } from 'express';
import { AppError, type ErrorBody } from '../../platform/errors.ts';

type MaybeLibError = { code?: unknown; type?: unknown };

function bodyFor(err: unknown): { status: number; body: ErrorBody } | null {
  if (err instanceof AppError) return { status: err.statusCode, body: err.toBody() };
  if (typeof err !== 'object' || err === null) return null;
  const { code, type } = err as MaybeLibError;

  // Multer upload limits. 400 (not 413) because v1 expects that.
  if (code === 'LIMIT_FILE_SIZE') {
    return { status: 400, body: { error: 'File too large', code: 'too_large' } };
  }
  if (code === 'LIMIT_UNEXPECTED_FILE' || code === 'LIMIT_FILE_COUNT') {
    return { status: 400, body: { error: 'Too many files (max 50)', code: 'too_large' } };
  }
  if (typeof code === 'string' && code.startsWith('LIMIT_')) {
    return { status: 400, body: { error: 'Upload limit exceeded', code: 'too_large' } };
  }

  // express.json() could not parse the body
  if (type === 'entity.parse.failed') {
    return { status: 400, body: { error: 'Invalid JSON', code: 'bad_request' } };
  }
  return null;
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // A streaming response (SSE, file) already sent its headers: let Express
  // close the connection instead of writing a second response.
  if (res.headersSent) return next(err);

  const known = bodyFor(err);
  if (known) {
    res.status(known.status).json(known.body);
    return;
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error', code: 'internal' } satisfies ErrorBody);
};
