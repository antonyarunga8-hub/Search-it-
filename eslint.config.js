import js from '@eslint/js';
import ts from 'typescript-eslint';
export default ts.config(
  { ignores: ['**/dist/**', '**/.next/**', '**/node_modules/**', '**/target/**', '**/gen/**', '**/generated/**', '**/.expo/**', '**/build/**', '**/next-env.d.ts', '.local/**', 'tests/test-results/**', 'apps/mobile/{android,ios}/**'] },
  js.configs.recommended, ...ts.configs.recommended,
  { languageOptions: { globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly', URL: 'readonly', setInterval: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', fetch: 'readonly', document: 'readonly', window: 'readonly', localStorage: 'readonly', require: 'readonly', module: 'writable', __dirname: 'readonly' } },
    rules: { '@typescript-eslint/no-explicit-any': 'off', '@typescript-eslint/no-non-null-assertion': 'off', '@typescript-eslint/no-unused-expressions': 'off', '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }], eqeqeq: ['error', 'always', { null: 'ignore' }], 'no-eval': 'error', 'no-implied-eval': 'error', 'no-new-func': 'error' } },
  { files: ['**/*.config.js', 'apps/mobile/*.js'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
);
