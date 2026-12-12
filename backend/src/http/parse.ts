// Reads request input with a contract from shared/contracts (docs/conventions.md, Backend:
// routes parse with the contract, call one service function and answer).
import { ValidationError } from '../platform/errors.ts';

type Issue = { readonly path: readonly PropertyKey[]; readonly message: string };

/** What parse needs from a zod schema, so the backend does not import zod itself. */
type Schema<T> = {
  safeParse(
    input: unknown
  ): { success: true; data: T } | { success: false; error: { readonly issues: readonly Issue[] } };
};

/**
 * The parsed input, or a 400 with `fields` naming each bad input. The message
 * lists them too, because v1 shows only the message.
 */
export function parse<T>(schema: Schema<T>, input: unknown): T {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const name = issue.path.map(String).join('.') || '_';
    fields[name] ??= issue.message;
  }
  throw new ValidationError(`Invalid or missing: ${Object.keys(fields).join(', ')}`, fields);
}
