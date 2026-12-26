import knex from 'knex';
import knexConfig from '../knexfile.js';
import { withoutValues } from './platform/db-errors.ts';

export const db = knex(knexConfig);

// A failed query's error says the whole query with its values (names, notes, addresses). It
// ends up in the log and in job status, so the values are taken out here, once, before any
// code sees the error (transactions' queries come here too).
db.on('query-error', withoutValues);
