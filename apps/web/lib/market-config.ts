// Parasol's own addresses and the protocol fee, read from the environment (server only).
// Defaults are placeholder names that only make sense with the in-memory escrow adapter.

export type MarketConfig = {
  /** Receives the protocol fee at clearing (D12); the `platform` role in every escrow. */
  platform: string;
  /** The resolver service key (`serviceProviders`, `approvers`, `releaseSigners`). */
  resolver: string;
  /** Holds `disputeResolvers` and signs resolutions in their own wallet (D22). */
  arbiter: string;
  /** Protocol fee in bps of the price (D12, default 500 = 5 %). */
  feeBps: number;
  /** Which EscrowPort adapter is wired (see lib/escrow.ts). The page uses it to pick the signer. */
  escrowAdapter: string;
};

export function marketConfig(): MarketConfig {
  const feeBps = Number(process.env.PROTOCOL_FEE_BPS ?? '500');
  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 10_000) throw new Error('PROTOCOL_FEE_BPS must be an integer from 0 to 10000');
  return {
    platform: process.env.PLATFORM_ADDRESS ?? 'platform',
    resolver: process.env.RESOLVER_ADDRESS ?? 'resolver',
    arbiter: process.env.ARBITER_ADDRESS ?? 'arbiter',
    feeBps,
    escrowAdapter: process.env.ESCROW_ADAPTER ?? 'memory',
  };
}
