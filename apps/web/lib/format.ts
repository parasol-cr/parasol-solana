// Display helpers for ops and protection pages. Integers only (SPEC §1).
import { formatScaled, USDC_DECIMALS } from './units';

export const usdc = (v: bigint): string => `${formatScaled(v, USDC_DECIMALS)} USDC`;
export const bpsPercent = (bps: number): string => `${formatScaled(BigInt(bps), 2)} %`;
export const utc = (unixSeconds: number): string => new Date(unixSeconds * 1000).toISOString().replace('.000Z', 'Z');
export const shortAddr = (a: string): string => (a.length > 12 ? `${a.slice(0, 5)}…${a.slice(-4)}` : a);

/** Stellar Expert link for a testnet contract (escrow) or transaction. */
export const explorerContract = (id: string): string => `https://stellar.expert/explorer/testnet/contract/${id}`;
export const explorerTx = (hash: string): string => `https://stellar.expert/explorer/testnet/tx/${hash}`;
/** In-memory ids (`mem-…`) have no explorer page. */
export const onChain = (id: string): boolean => /^C[A-Z2-7]{55}$/.test(id) || /^[0-9a-f]{64}$/.test(id);
