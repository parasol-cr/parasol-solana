// Config for `corepack pnpm eval:brief` only: the eval calls the real model, so it is kept out of `pnpm test`.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['apps/web/lib/ai/evals/**/*.eval.ts'],
    testTimeout: 600_000,
  },
});
