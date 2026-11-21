// Builds a TrustlessWorkConfig from environment variables (documented in .env.example).
// Test network only (D18): refuses anything but STELLAR_NETWORK=testnet.
import { Networks } from '@stellar/stellar-sdk';
import type { TrustlessWorkConfig } from './trustless-work';

const REQUIRED = [
  'TW_BASE_URL',
  'TW_API_KEY',
  'ADMIN_SECRET',
  'RESOLVER_SECRET',
  'ARBITER_ADDRESS',
  'PLATFORM_ADDRESS',
  'USDC_ISSUER',
] as const;

export function trustlessWorkConfigFromEnv(env: Record<string, string | undefined>): TrustlessWorkConfig {
  if (env.STELLAR_NETWORK !== 'testnet') throw new Error('Trustless Work adapter runs on the test network only: set STELLAR_NETWORK=testnet (D18)');
  const missing = REQUIRED.filter((k) => !env[k]);
  if (missing.length) throw new Error(`missing environment variables for Trustless Work: ${missing.join(', ')}`);
  return {
    baseUrl: env.TW_BASE_URL!,
    apiKey: env.TW_API_KEY!,
    adminSecret: env.ADMIN_SECRET!,
    resolverSecret: env.RESOLVER_SECRET!,
    arbiter: env.ARBITER_ADDRESS!,
    platform: env.PLATFORM_ADDRESS!,
    usdcIssuer: env.USDC_ISSUER!,
    networkPassphrase: Networks.TESTNET,
  };
}
