// Demo mode configuration (D36): the demo keys and which arbiter an escrow names. Server only.
// Kept apart from lib/demo.ts so the auction and arbiter code can read it without importing the demo routes.
import type { Keypair } from '@solana/web3.js';
import { keypairFromSecret } from '@parasol/escrow-solana';
import type { ProtectionRequestRecord } from '@parasol/db';
import { isSolana } from './chain';

/** The demo exists only on Solana devnet, with DEMO_MODE=1 and every demo key configured. */
export function demoAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    isSolana() &&
    env.SOLANA_CLUSTER === 'devnet' &&
    env.DEMO_MODE === '1' &&
    Boolean(env.DEMO_ARBITER_SECRET && env.DEMO_BUYER_SECRET && env.DEMO_BACKER_SECRETS)
  );
}

type DemoKeys = { arbiter: Keypair; buyer: Keypair; backers: [Keypair, Keypair] };
let cached: DemoKeys | undefined;

export function demoKeys(): DemoKeys {
  if (cached) return cached;
  const backers = (process.env.DEMO_BACKER_SECRETS ?? '').split(',').filter(Boolean).map(keypairFromSecret);
  if (backers.length < 2) throw new Error('DEMO_BACKER_SECRETS needs two comma-separated keys');
  cached = {
    arbiter: keypairFromSecret(process.env.DEMO_ARBITER_SECRET!),
    buyer: keypairFromSecret(process.env.DEMO_BUYER_SECRET!),
    backers: [backers[0]!, backers[1]!],
  };
  return cached;
}

/** Public addresses of the demo counterparties, labelled as automated wherever they appear. */
export function demoParticipants(): { arbiter: string; buyer: string; backers: string[] } | undefined {
  if (!demoAvailable()) return undefined;
  const k = demoKeys();
  return { arbiter: k.arbiter.publicKey.toBase58(), buyer: k.buyer.publicKey.toBase58(), backers: k.backers.map((b) => b.publicKey.toBase58()) };
}

/** The arbiter an escrow of this request names: the demo arbiter on a demo request, else the deployment's (D22). */
export function escrowArbiterFor(r: Pick<ProtectionRequestRecord, 'demo'>): { arbiter?: string } {
  if (!r.demo) return {};
  if (!demoAvailable()) throw new Error('demo requests need the demo mode configured (D36)');
  return { arbiter: demoKeys().arbiter.publicKey.toBase58() };
}

/** The wallet that must sign resolutions of this request's escrows. */
export function expectedArbiter(r: Pick<ProtectionRequestRecord, 'demo'>, deploymentArbiter: string): string {
  return r.demo ? (escrowArbiterFor(r).arbiter ?? deploymentArbiter) : deploymentArbiter;
}

