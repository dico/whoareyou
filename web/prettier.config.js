/** @type {import("prettier").Config} */
const config = {
  singleQuote: true,
  trailingComma: 'none',
  printWidth: 100,
  // The repo is edited on Windows over an SMB share and built on Linux.
  endOfLine: 'auto',
  plugins: ['prettier-plugin-svelte'],
  overrides: [{ files: '*.svelte', options: { parser: 'svelte' } }]
};

export default config;
