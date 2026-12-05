import { z } from 'zod';

/** What v2 branches on. The backend's AppError family uses the same list. */
export const ErrorCode = z.enum([
  'bad_request',
  'validation',
  'unauthorized',
  'forbidden',
  'not_found',
  'conflict',
  'too_large',
  'rate_limited',
  'upstream',
  'internal'
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/**
 * Every error response: { error: message, code, fields? }.
 * `error` stays a plain string because v1 shows it as the message.
 * `code` is missing on the few responses that bypass the error middleware
 * (rate limits, "No tenant context"); treat that as the HTTP status.
 * `fields` maps input names to messages, for forms.
 */
export const ApiErrorBody = z.object({
  error: z.string(),
  code: ErrorCode.optional(),
  fields: z.record(z.string(), z.string()).optional()
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;
