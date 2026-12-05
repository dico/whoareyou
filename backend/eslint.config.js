// Backend lint (`npm run lint`).
// - New TypeScript: the recommended rules.
// - Everything in src/: the architecture rules from docs/v2-plan.md §5.2.
//   table-ownership warns for now, since v1's routes still write directly;
//   it becomes an error when the areas have moved into domain/.
// v1's JavaScript is not held to the recommended rules; it is replaced, not tidied.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import tableOwnership from './eslint/table-ownership.js';

export default defineConfig(
  {
    ignores: [
      'node_modules/',
      'src/migrations/',
      // one-off import and maintenance scripts
      'src/migrate-monica.js',
      'src/migrate-monica-photos.js',
      'src/geocode-all.js'
    ]
  },
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' }
  },
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended]
  },
  {
    files: ['src/**/*.{js,ts}'],
    plugins: { local: { rules: { 'table-ownership': tableOwnership } } },
    rules: {
      'local/table-ownership': 'warn',
      'no-restricted-globals': [
        'error',
        {
          name: 'setInterval',
          message: 'Timed jobs go in src/jobs.ts and run through platform/scheduler.ts.'
        }
      ]
    }
  },
  {
    files: ['src/platform/scheduler.ts'],
    rules: { 'no-restricted-globals': 'off' }
  }
);
