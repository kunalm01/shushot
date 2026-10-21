import js from '@eslint/js';
import globals from 'globals';

// Flat config. Lint rules cover correctness only; Prettier owns all formatting.
export default [
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'docs/**',
      'test-results/**',
      'playwright-report/**',
      '.scratch/**',
    ],
  },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'prefer-const': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
  {
    // Detection logic runs in browsers, workers and Node tests, so it may use only globals
    // that all three share.
    files: ['src/lib/**/*.js'],
    languageOptions: {
      globals: { atob: 'readonly', TextEncoder: 'readonly', TextDecoder: 'readonly', Intl: 'readonly' },
    },
  },
  {
    files: ['src/app/**/*.js', 'src/ui/**/*.js', 'src/main.js', 'src/theme-boot.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['src/worker/**/*.js'],
    languageOptions: { globals: globals.worker },
  },
  {
    files: ['src/sw.js'],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    // Tooling and tests run under Node. Playwright callbacks passed to page.evaluate
    // execute in the browser, so they also see browser globals.
    files: ['scripts/**/*.js', 'test/**/*.js', 'eslint.config.js', 'playwright.config.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
