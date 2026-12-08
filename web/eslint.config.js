import prettier from 'eslint-config-prettier';
import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

export default defineConfig(
  includeIgnoreFile(gitignorePath),
  js.configs.recommended,
  ts.configs.recommendedTypeChecked,
  svelte.configs.recommended,
  prettier,
  svelte.configs.prettier,
  {
    languageOptions: {
      parserOptions: { projectService: true },
      globals: { ...globals.browser, ...globals.node }
    },
    rules: {
      // TypeScript checks undefined names; see typescript-eslint's FAQ.
      'no-undef': 'off',
      // Plan §5.1: data goes through lib/api, dialogs through ConfirmDialog/Sheet.
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'Use lib/api (queries and mutations), not fetch.' },
        { name: 'confirm', message: 'Use ConfirmDialog.' },
        { name: 'alert', message: 'Use Toast or ConfirmDialog.' }
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'fetch', message: 'Use lib/api, not fetch.' },
        { object: 'window', property: 'confirm', message: 'Use ConfirmDialog.' },
        { object: 'window', property: 'alert', message: 'Use Toast or ConfirmDialog.' }
      ]
    }
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        extraFileExtensions: ['.svelte'],
        parser: ts.parser
      }
    }
  },
  {
    // The one place allowed to call fetch.
    files: ['src/lib/api/**'],
    rules: { 'no-restricted-globals': 'off', 'no-restricted-properties': 'off' }
  },
  {
    // lib/ui components are generic: they get hrefs that the caller already resolved.
    files: ['src/lib/ui/**'],
    rules: { 'svelte/no-navigation-without-resolve': 'off' }
  },
  {
    // The service worker (static/sw.js) is served as it is: plain JS, outside the TS project.
    files: ['static/**/*.js'],
    extends: [ts.configs.disableTypeChecked],
    languageOptions: { globals: globals.serviceworker }
  },
  {
    // Config files run in Node, outside the app.
    files: ['*.config.js', '*.config.ts'],
    rules: { 'no-restricted-globals': 'off' }
  }
);
