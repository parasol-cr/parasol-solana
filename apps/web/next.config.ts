import type { NextConfig } from 'next';

const config: NextConfig = {
  // Workspace packages ship TypeScript source (D25); Next compiles them.
  transpilePackages: ['@parasol/core'],
};

export default config;
