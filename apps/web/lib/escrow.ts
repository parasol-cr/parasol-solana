// Single access point to the escrow port for the web app (D27). Every route and server action uses
// getEscrow(); nothing calls Trustless Work directly.
// - ESCROW_ADAPTER=memory (default): InMemoryEscrow, for tests and offline demos.
// - ESCROW_ADAPTER=trustless-work: TrustlessWorkEscrow from @parasol/escrow-tw (E2-S1..S3), test network only.
import { InMemoryEscrow, type EscrowPort } from '@parasol/core';
import { TrustlessWorkEscrow, trustlessWorkConfigFromEnv } from '@parasol/escrow-tw';

let instance: EscrowPort | undefined;

export function getEscrow(): EscrowPort {
  if (instance) return instance;
  const adapter = process.env.ESCROW_ADAPTER ?? 'memory';
  if (adapter === 'memory') {
    instance = new InMemoryEscrow(0, process.env.ARBITER_ADDRESS ?? 'arbiter');
    return instance;
  }
  if (adapter === 'trustless-work') {
    // Variables documented in .env.example; refuses anything but the test network (D18).
    instance = new TrustlessWorkEscrow(trustlessWorkConfigFromEnv(process.env));
    return instance;
  }
  throw new Error(`unknown escrow adapter "${adapter}" (use memory or trustless-work)`);
}

/** Tests only: replace the escrow port (e.g. a fresh InMemoryEscrow per test). */
export function setEscrowForTests(port: EscrowPort | undefined): void {
  instance = port;
}
