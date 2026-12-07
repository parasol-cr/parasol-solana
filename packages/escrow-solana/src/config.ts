// Builds a SolanaEscrowConfig from environment variables (documented in .env.example).
// Test network only (D18): refuses anything but SOLANA_CLUSTER=devnet (or localnet for local tests).
import { Connection, Keypair, PublicKey, clusterApiUrl } from '@solana/web3.js';
import bs58 from 'bs58';
import type { SolanaEscrowConfig } from './solana-escrow';

/** Circle's test USDC on Solana devnet (faucet.circle.com). */
export const DEVNET_USDC_MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';

const REQUIRED = ['SOLANA_PROGRAM_ID', 'SOLANA_ADMIN_SECRET', 'SOLANA_RESOLVER_SECRET', 'ARBITER_ADDRESS', 'PLATFORM_ADDRESS'] as const;

export function solanaConfigFromEnv(env: Record<string, string | undefined>): SolanaEscrowConfig {
  const cluster = env.SOLANA_CLUSTER;
  if (cluster !== 'devnet' && cluster !== 'localnet') {
    throw new Error('Solana adapter runs on a test network only: set SOLANA_CLUSTER=devnet (D18)');
  }
  const missing = REQUIRED.filter((k) => !env[k]);
  if (missing.length) throw new Error(`missing environment variables for Solana: ${missing.join(', ')}`);
  const url = env.SOLANA_RPC_URL || (cluster === 'devnet' ? clusterApiUrl('devnet') : 'http://127.0.0.1:8899');
  if (/mainnet/i.test(url)) throw new Error('SOLANA_RPC_URL points at mainnet; the Solana adapter runs on devnet only (D18)');
  return {
    rpc: new Connection(url, 'confirmed'),
    programId: new PublicKey(env.SOLANA_PROGRAM_ID!),
    mint: new PublicKey(env.SOLANA_USDC_MINT || DEVNET_USDC_MINT),
    admin: keypairFromSecret(env.SOLANA_ADMIN_SECRET!),
    resolver: keypairFromSecret(env.SOLANA_RESOLVER_SECRET!),
    arbiter: new PublicKey(env.ARBITER_ADDRESS!),
    platform: new PublicKey(env.PLATFORM_ADDRESS!),
    ...(env.DEMO_ARBITER_SECRET ? { demoArbiter: keypairFromSecret(env.DEMO_ARBITER_SECRET).publicKey } : {}),
  };
}

/** Accepts a base58 secret key (Phantom export) or the JSON byte array `solana-keygen` writes. */
export function keypairFromSecret(secret: string): Keypair {
  const s = secret.trim();
  const bytes = s.startsWith('[') ? Uint8Array.from(JSON.parse(s) as number[]) : bs58.decode(s);
  if (bytes.length !== 64) throw new Error('a Solana secret key must be 64 bytes');
  return Keypair.fromSecretKey(bytes);
}
