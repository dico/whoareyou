// What a database error may say in a log: what went wrong and where, never the values.
type DbError = Error & { code?: string; sql?: string; sqlMessage?: string };

/**
 * MySQL's own words without what was written: «Duplicate entry 'kari@…' for key 'users.email'»
 * → «Duplicate entry '…' for key 'users.email'». The names of keys and columns stay.
 */
export function withoutQuoted(message: string): string {
  return message
    .replace(/(entry) '[\s\S]*'(?= for key )/i, "$1 '…'")
    .replace(/(value:?) ['"][\s\S]*['"](?= for (?:column|function) )/i, "$1 '…'")
    .replace(/(value:?) ['"][\s\S]*['"]$/i, "$1 '…'")
    .replace(/(near) '[\s\S]*'(?= at line )/i, "$1 '…'");
}

/** Takes the query and its values out of the error, in place (knex's `query-error`). */
export function withoutValues(err: DbError): void {
  const message = `${err.code ?? 'Database error'}: ${withoutQuoted(err.sqlMessage ?? 'the query failed')}`;
  const frames = (err.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line));
  err.message = message;
  err.stack = [`${err.name}: ${message}`, ...frames].join('\n');
  if (err.sqlMessage !== undefined) err.sqlMessage = withoutQuoted(err.sqlMessage);
  delete err.sql;
}
