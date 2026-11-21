import type { NextConfig } from 'next';

const config: NextConfig = {
  // Workspace packages ship TypeScript source (D25); Next compiles them.
  transpilePackages: ['@parasol/core', '@parasol/db', '@parasol/escrow-tw', '@parasol/resolver'],
  // PGlite loads its WASM and data files from its own package folder at runtime.
  serverExternalPackages: ['@electric-sql/pglite'],
};

export default config;
