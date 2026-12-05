// ESLint rule: a table is written only by its owner (src/domain/ownership.ts).
//
// Looks at Knex chains that start at db, knex, tx or trx, name a table
// (db('posts'), trx.into('posts'), db.from('posts')) and call a write method
// (insert, update, del …). Reading is not checked.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OWNERS } from '../src/domain/ownership.ts';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const ROOTS = new Set(['db', 'knex', 'tx', 'trx']);
const TABLE_METHODS = new Set(['into', 'table', 'from']);
const WRITE_METHODS = new Set([
  'insert',
  'update',
  'del',
  'delete',
  'increment',
  'decrement',
  'truncate',
  'upsert',
  'merge'
]);

function stringArg(call) {
  const arg = call.arguments[0];
  return arg && arg.type === 'Literal' && typeof arg.value === 'string' ? arg.value : null;
}

/** Walks from the end of a chain to its start: table, methods and whether it is a Knex root. */
function readChain(top) {
  const chain = { table: null, methods: new Set(), fromRoot: false };
  let node = top;
  while (node) {
    if (node.type === 'CallExpression') {
      const callee = node.callee;
      if (callee.type === 'Identifier') {
        if (ROOTS.has(callee.name)) {
          chain.fromRoot = true;
          chain.table ??= stringArg(node);
        }
        break;
      }
      if (callee.type !== 'MemberExpression') break;
      if (!callee.computed && callee.property.type === 'Identifier') {
        const name = callee.property.name;
        chain.methods.add(name);
        if (TABLE_METHODS.has(name)) chain.table ??= stringArg(node);
      }
      node = callee.object;
    } else if (node.type === 'MemberExpression') {
      node = node.object;
    } else {
      if (node.type === 'Identifier' && ROOTS.has(node.name)) chain.fromRoot = true;
      break;
    }
  }
  return chain;
}

/** True when nothing continues the chain after this call (`.x` or `(...)` on it). */
function isChainEnd(node) {
  const parent = node.parent;
  return !(parent?.type === 'MemberExpression' && parent.object === node);
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Only the owning domain writes to a table (src/domain/ownership.ts)' },
    schema: [],
    messages: {
      notOwner: 'Writes to "{{table}}" belong in src/{{owner}}/ (see src/domain/ownership.ts).',
      noOwner: 'Table "{{table}}" has no owner in src/domain/ownership.ts.'
    }
  },
  create(context) {
    const file = path.relative(SRC, context.filename).split(path.sep).join('/');
    return {
      CallExpression(node) {
        if (!isChainEnd(node)) return;
        const chain = readChain(node);
        if (!chain.fromRoot || !chain.table) return;
        if (![...chain.methods].some((m) => WRITE_METHODS.has(m))) return;

        const owner = Object.hasOwn(OWNERS, chain.table) ? OWNERS[chain.table] : null;
        if (!owner) {
          context.report({ node, messageId: 'noOwner', data: { table: chain.table } });
        } else if (!file.startsWith(`${owner}/`)) {
          context.report({ node, messageId: 'notOwner', data: { table: chain.table, owner } });
        }
      }
    };
  }
};
