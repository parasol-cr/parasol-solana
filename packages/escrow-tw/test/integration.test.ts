// Testnet integration for TrustlessWorkEscrow (E2-S1..S3). Runs only with TW_INTEGRATION=1.
// Reads keys from the git-ignored .env.local (TW_ENV_FILE overrides the path, e.g. the main checkout's
// file when running from a worktree). Never prints secrets: only contract ids and tx hashes.
// Run: TW_INTEGRATION=1 TW_ENV_FILE=/path/to/.env.local corepack pnpm vitest run packages/escrow-tw/test/integration.test.ts
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import type { EscrowState, EscrowStatus } from '@parasol/core';
import { TrustlessWorkEscrow, trustlessWorkConfigFromEnv } from '../src';

const ENABLED = process.env.TW_INTEGRATION === '1';

function loadEnv(): Record<string, string> {
  const file = process.env.TW_ENV_FILE ?? join(dirname(fileURLToPath(import.meta.url)), '../../../.env.local');
  const env: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) env[m[1]!] = m[2]!.trim();
  }
  return env;
}

describe.skipIf(!ENABLED)('TrustlessWorkEscrow on testnet', () => {
  const env = ENABLED ? loadEnv() : {};
  const cfg = ENABLED ? trustlessWorkConfigFromEnv(env) : undefined;
  const tw = cfg ? new TrustlessWorkEscrow(cfg) : undefined;
  const AMOUNT = 1_000_000n; // 1 test USDC
  const log = (msg: string) => console.log(`[tw-integration] ${msg}`);

  async function until(id: string, status: EscrowStatus): Promise<EscrowState> {
    let last: unknown;
    for (let i = 0; i < 30; i++) {
      try {
        const e = await tw!.get(id);
        if (e.status === status) return e;
        last = e.status;
      } catch (err) {
        last = err; // the read may lag right after deploy
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    throw new Error(`escrow ${id} never reached ${status}; last: ${String(last)}`);
  }

  async function createAndFund(label: string, backerName: string): Promise<string> {
    const backer = Keypair.fromSecret(env[`${backerName}_SECRET`]!);
    const id = await tw!.create({
      engagementId: `bid:it-${label}-${Date.now()}`,
      kind: 'bid',
      receiver: backer.publicKey(),
      amount: AMOUNT,
      title: `Parasol E2 integration ${label}`,
    });
    log(`${label}: created escrow ${id}`);
    await until(id, 'created');
    const tx = await tw!.prepareFund(id, backer.publicKey(), AMOUNT);
    const signed = TransactionBuilder.fromXDR(tx.xdr, cfg!.networkPassphrase);
    signed.sign(backer); // stands in for the backer's wallet
    const hash = await tw!.submitSigned(tx, signed.toXDR());
    log(`${label}: fund tx ${hash}`);
    const funded = await until(id, 'funded');
    expect(funded.funded).toBe(AMOUNT);
    return id;
  }

  it('create → fund → release to the backer', async () => {
    const id = await createAndFund('release', 'BACKER1_TEST');
    const hash = await tw!.releaseToReceiver(id, 'sha256:e2-integration-not-triggered');
    log(`release: release tx ${hash}`);
    const e = await until(id, 'released');
    expect(e.funded).toBe(0n);
    expect(e.payouts).toEqual([{ to: env.BACKER1_TEST_ADDRESS, amount: AMOUNT }]);
  }, 240_000);

  it('create → fund → dispute → prepareResolve for the arbiter', async () => {
    const id = await createAndFund('dispute', 'BACKER2_TEST');
    const hash = await tw!.openDispute(id, 'sha256:e2-integration-triggered');
    log(`dispute: dispute tx ${hash}`);
    const e = await until(id, 'disputed');
    expect(e.evidenceRef).toBe('sha256:e2-integration-triggered');
    await expect(tw!.prepareResolve(id, [{ to: env.BUYER_TEST_ADDRESS!, amount: AMOUNT - 1n }])).rejects.toThrow(/Balance/);
    const tx = await tw!.prepareResolve(id, [
      { to: env.BUYER_TEST_ADDRESS!, amount: 600_000n },
      { to: env.BACKER2_TEST_ADDRESS!, amount: 400_000n },
    ]);
    expect(tx.signer).toBe(env.ARBITER_ADDRESS);
    const built = TransactionBuilder.fromXDR(tx.xdr, cfg!.networkPassphrase);
    expect('source' in built ? built.source : undefined).toBe(env.ARBITER_ADDRESS);
    log(`dispute: unsigned resolution built for the arbiter (escrow ${id}); left for the arbiter's wallet`);
  }, 240_000);
});
