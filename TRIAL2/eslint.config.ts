import js from '@eslint/js';
import type { Linter } from 'eslint';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const forbid = (...folders: string[]): Linter.RulesRecord => ({
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          regex: `(^|/)(${folders.join('|')})(/|\\.js$|$)`,
          message: 'Business logic must not depend on outer layers (docs/02-architecture.md).',
        },
      ],
    },
  ],
});

export default defineConfig(
  { ignores: ['dist', 'coverage', 'node_modules', 'playwright-report', 'test-results'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json', './web/tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Fastify handlers are async by convention, even without an await.
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-confusing-void-expression': 'off',
    },
  },
  // The dependency rule: domain knows nothing, app knows only domain.
  { files: ['src/domain/**'], rules: forbid('app', 'adapters', 'config', 'fastify', 'pg', 'jose') },
  { files: ['src/app/**'], rules: forbid('adapters', 'config', 'fastify', 'pg', 'jose') },
);
