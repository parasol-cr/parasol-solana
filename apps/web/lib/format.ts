// Display helpers for ops and protection pages. Integers only (SPEC §1).
import { explorerLink, isOnChainId } from './chain';
import { formatScaled, USDC_DECIMALS } from './units';

export const usdc = (v: bigint): string => `${formatScaled(v, USDC_DECIMALS)} USDC`;
export const bpsPercent = (bps: number): string => `${formatScaled(BigInt(bps), 2)} %`;
export const utc = (unixSeconds: number): string => new Date(unixSeconds * 1000).toISOString().replace('.000Z', 'Z');
export const shortAddr = (a: string): string => (a.length > 12 ? `${a.slice(0, 5)}…${a.slice(-4)}` : a);

/** Explorer link for a test-network escrow (Stellar contract, Solana account) or transaction (lib/chain.ts). */
export const explorerContract = (id: string): string => explorerLink(id, 'contract');
export const explorerTx = (hash: string): string => explorerLink(hash, 'tx');
/** In-memory ids (`mem-…`) have no explorer page. */
export const onChain = (id: string): boolean => isOnChainId(id);
