// Moved: the error classes live in platform/errors.ts and the middleware in
// http/middleware/error.ts. Existing imports keep working through this file.
export { AppError } from '../platform/errors.ts';
export { errorHandler } from '../http/middleware/error.ts';
