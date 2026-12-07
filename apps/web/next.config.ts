import path from 'node:path';
import type { NextConfig } from 'next';

// The monorepo root: Vercel traces files from here, so workspace packages and data/ ship with the functions.
const repoRoot = path.resolve(process.cwd(), '../..');

const config: NextConfig = {
  // Workspace packages ship TypeScript source (D25); Next compiles them.
  transpilePackages: ['@parasol/core', '@parasol/db', '@parasol/escrow-solana', '@parasol/escrow-tw', '@parasol/resolver'],
  // PGlite loads its WASM and data files from its own package folder at runtime; pg is a Node driver.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  outputFileTracingRoot: repoRoot,
  // Read from disk at runtime, so file tracing cannot see them: the recorded source data the resolver
  // uses (lib/fixtures.ts) and the template list.
  outputFileTracingIncludes: {
    // Also the migrations the test view's in-memory sample market applies (lib/sample-market.ts, D34).
    '/**': ['../../data/**/*.json', '../../packages/db/drizzle/**'],
  },
};

export default config;
