import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const restrict = (groups, message) => ({
  'no-restricted-imports': ['error', { patterns: [{ group: groups, message }] }],
});

export default defineConfig(
  { ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**', '**/.angular/**'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ['*.js', '*.ts'],
          defaultProject: './tsconfig.base.json',
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  { files: ['**/*.js', '**/*.mjs'], extends: [tseslint.configs.disableTypeChecked] },
  {
    // Node scripts
    files: ['**/scripts/**/*.mjs'],
    languageOptions: { globals: { console: 'readonly', process: 'readonly', URL: 'readonly' } },
  },

  // Layer boundaries (also enforced by package dependencies + TS project references).
  {
    files: ['packages/core/**'],
    rules: restrict(
      ['@sprachzoo/*', '**/lang-*/**', '**/theme-*/**', '**/apps/**'],
      'core must not depend on language packs, theme packs or apps.',
    ),
  },
  {
    files: ['packages/lang-*/**'],
    rules: restrict(
      ['@sprachzoo/theme-*', '@sprachzoo/lang-*', '**/theme-*/**', '**/apps/**'],
      'language packs may only depend on core.',
    ),
  },
  {
    files: ['packages/theme-*/**'],
    rules: restrict(['**/apps/**', '@sprachzoo/web'], 'theme packs must not depend on apps.'),
  },

  prettier,
);
