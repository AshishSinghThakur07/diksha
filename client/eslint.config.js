// client/eslint.config.js
// ESLint 9 flat config for DIKSHA React + Vite client (JavaScript / JSX, ES Modules).

import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';

// Marks JSX component references (e.g. <Button />, <UI.Card />) as used for ESLint's core `no-unused-vars`
// rule without disabling or weakening unused-variable checks on components or imports.
const jsxUsesVarsRule = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const sourceCode = context.sourceCode;
    return {
      JSXOpeningElement(node) {
        let target = node.name;
        while (target && target.type === 'JSXMemberExpression') {
          target = target.object;
        }
        if (target && target.type === 'JSXIdentifier') {
          if (/^[A-Z$_]/.test(target.name)) {
            sourceCode.markVariableAsUsed(target.name, node);
          }
        }
      },
      JSXElement(node) {
        sourceCode.markVariableAsUsed('React', node);
      },
      JSXFragment(node) {
        sourceCode.markVariableAsUsed('React', node);
      },
    };
  },
};

const browserGlobals = {
  window: 'readonly',
  document: 'readonly',
  navigator: 'readonly',
  localStorage: 'readonly',
  sessionStorage: 'readonly',
  location: 'readonly',
  history: 'readonly',
  fetch: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  FormData: 'readonly',
  Blob: 'readonly',
  Headers: 'readonly',
  Request: 'readonly',
  Response: 'readonly',
  AbortController: 'readonly',
  console: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  requestAnimationFrame: 'readonly',
  cancelAnimationFrame: 'readonly',
  CustomEvent: 'readonly',
  Event: 'readonly',
  HTMLElement: 'readonly',
  structuredClone: 'readonly',
  indexedDB: 'readonly',
  caches: 'readonly',
  Notification: 'readonly',
  PushManager: 'readonly',
};

export default [
  { ignores: ['dist/**', 'dev-dist/**', 'node_modules/**', 'public/**'] },
  js.configs.recommended,
  {
    files: ['src/**/*.{js,jsx}', 'eslint.config.js'],
    plugins: {
      'diksha-jsx': {
        rules: {
          'jsx-uses-vars': jsxUsesVarsRule,
        },
      },
      'react-hooks': reactHooks,
    },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
      globals: browserGlobals,
    },
    rules: {
      'diksha-jsx/jsx-uses-vars': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^React$', caughtErrors: 'none' }],
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
];
