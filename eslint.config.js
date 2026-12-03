// eslint.config.js (repo root)
// ESLint 9 flat config for the Express API and its tests (CommonJS, Node >= 18).
// The client is not covered (it has no ESLint setup yet).
//
// ESLint ignores files outside the config's base path, so this lives at the repo root to cover
// both server/ and tests/. `server/eslint.config.js` re-exports it, so `cd server && npm run lint` works,
// and the root `npm run lint` lints server + tests together.

const path = require('path');

// ESLint is installed in server/node_modules; resolve @eslint/js from there.
const js = require(require.resolve('@eslint/js', { paths: [path.join(__dirname, 'server')] }));

const nodeGlobals = {
  require: 'readonly',
  module: 'writable',
  exports: 'writable',
  __dirname: 'readonly',
  __filename: 'readonly',
  process: 'readonly',
  console: 'readonly',
  Buffer: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  setImmediate: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  fetch: 'readonly',
  AbortController: 'readonly',
  structuredClone: 'readonly',
};

module.exports = [
  { ignores: ['**/node_modules/**', 'client/**', 'coverage/**', 'tools/**', 'public/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: nodeGlobals,
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  {
    files: ['tests/e2e/**/*.cjs'],
    languageOptions: {
      globals: {
        ...nodeGlobals,
        document: 'readonly',
        window: 'readonly',
        navigator: 'readonly',
        caches: 'readonly',
        innerWidth: 'readonly',
      },
    },
  },
];
