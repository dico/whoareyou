// A database error in the log says what went wrong and where, never the values written
// (platform/db-errors.ts, hooked in db.js).
import { describe, expect, it } from 'vitest';
import { withoutQuoted, withoutValues } from '../../src/platform/db-errors.ts';

describe('withoutQuoted', () => {
  it.each([
    ["Duplicate entry 'kari@x.no' for key 'users.email'", "Duplicate entry '…' for key 'users.email'"],
    ["Duplicate entry 'it's 'k' for key 'x'' for key 'users.email'", "Duplicate entry '…' for key 'users.email'"],
    ["Incorrect integer value: 'hemmelig' for column 'n' at row 1", "Incorrect integer value: '…' for column 'n' at row 1"],
    ["Unknown column 'foo' in 'field list'", "Unknown column 'foo' in 'field list'"]
  ])('%s', (message, expected) => {
    expect(withoutQuoted(message)).toBe(expected);
  });
});

describe('withoutValues', () => {
  it('takes the values out of the message, the stack and the query, and keeps the code', () => {
    const err = Object.assign(new Error("insert into `users` values ('kari@x.no') - Duplicate entry 'kari@x.no' for key 'e'"), {
      code: 'ER_DUP_ENTRY',
      sql: "insert into `users` values ('kari@x.no')",
      sqlMessage: "Duplicate entry 'kari@x.no' for key 'e'"
    });
    withoutValues(err);
    expect(err.code).toBe('ER_DUP_ENTRY');
    expect(err.message).toBe("ER_DUP_ENTRY: Duplicate entry '…' for key 'e'");
    expect(err.stack).toMatch(/\n\s+at /);
    expect(`${err.message}${err.stack}${JSON.stringify(err)}`).not.toContain('kari@');
  });
});
