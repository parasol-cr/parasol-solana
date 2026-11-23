// E13-T1: one flat config for every app, package and script in the monorepo.
import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      '**/.vercel/**',
      '**/next-env.d.ts',
      '**/.data/**',
      '**/.local-data/**',
      '.claude/**',
      'data/**',
      'packages/db/drizzle/**', // generated migrations
      'apps/web/public/**', // static assets and the copied map worker
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: { globals: globals.node },
  },
  // The plugins behind eslint-config-next, used directly: that preset must resolve `next`,
  // which is a dependency of apps/web and not of the workspace root.
  {
    files: ['apps/web/**/*.{js,jsx,mjs,ts,tsx}'],
    plugins: { '@next/next': nextPlugin, 'react-hooks': reactHooks },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
    settings: { next: { rootDir: 'apps/web' } },
  },
  {
    rules: {
      // A leading underscore marks a parameter kept on purpose for its callers.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Untyped JSON from outside the code: test and operator scripts read API responses, and the
    // Trustless Work adapter checks each field at run time before using it.
    files: ['scripts/**/*.ts', '**/test/**/*.{ts,tsx}', 'packages/escrow-tw/src/trustless-work.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
);
