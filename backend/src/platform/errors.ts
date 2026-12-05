// The API's one error family. Throw these from services and routes; the error
// middleware (http/middleware/error.ts) turns them into a response.
//
// Response body: { error: message, code, fields? }
// `error` stays a plain string because v1 shows it as the message. `code` is
// what v2 branches on, and `fields` maps input names to messages for forms.
// (docs/v2-plan.md §4.2 and the decision log, 2026-12-05.)
// The codes and the body are defined in shared/contracts/src/errors.ts.
import type { ApiErrorBody, ErrorCode } from '../contracts.ts';

export type { ErrorCode };

export type FieldErrors = Readonly<Record<string, string>>;

/** What this backend sends: always with a code. */
export type ErrorBody = ApiErrorBody & { code: ErrorCode };

const CODE_BY_STATUS: Readonly<Record<number, ErrorCode>> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'too_large',
  429: 'rate_limited',
  502: 'upstream'
};

export function codeForStatus(status: number): ErrorCode {
  return CODE_BY_STATUS[status] ?? (status >= 500 ? 'internal' : 'bad_request');
}

type AppErrorOptions = { code?: ErrorCode; fields?: FieldErrors; cause?: unknown };

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly fields: FieldErrors | undefined;

  constructor(message: string, statusCode = 400, options: AppErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = options.code ?? codeForStatus(statusCode);
    this.fields = options.fields;
  }

  toBody(): ErrorBody {
    return this.fields
      ? { error: this.message, code: this.code, fields: this.fields }
      : { error: this.message, code: this.code };
  }
}

export class ValidationError extends AppError {
  constructor(message: string, fields?: FieldErrors) {
    super(message, 400, { code: 'validation', ...(fields ? { fields } : {}) });
    this.name = 'ValidationError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access denied') {
    super(message, 403);
    this.name = 'ForbiddenError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super(message, 404);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409);
    this.name = 'ConflictError';
  }
}
