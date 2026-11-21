'use server';
// Server side of /ops/arbiter (E1-S5, D22, D27). The resolution is built when the arbiter clicks "sign",
// because unsigned XDR expires within minutes; the arbiter signs in Varial and the signed XDR comes back here.
import { InMemoryEscrow, type UnsignedTx } from '@parasol/core';
import { prepareArbiterAction, submitArbiterAction } from '../../../lib/arbiter';
import { getDb } from '../../../lib/db';
import { getEscrow } from '../../../lib/escrow';
import { escrowAdapterName, isResolverToken } from '../../../lib/ops-config';

export type ActionResult = { ok: boolean; message: string; tx?: UnsignedTx; txHash?: string };

function idOf(actionId: string): bigint {
  if (!/^\d+$/.test(actionId)) throw new Error('bad action id');
  return BigInt(actionId);
}

/** Builds a fresh unsigned resolution for the arbiter's wallet. */
export async function prepareResolution(actionId: string): Promise<ActionResult> {
  try {
    const tx = await prepareArbiterAction(await getDb(), getEscrow(), idOf(actionId));
    return { ok: true, message: 'built', tx };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

/** Submits the resolution the arbiter signed in their own wallet. */
export async function submitResolution(actionId: string, tx: UnsignedTx, signedXdr: string): Promise<ActionResult> {
  try {
    const txHash = await submitArbiterAction(await getDb(), getEscrow(), idOf(actionId), tx, signedXdr);
    return { ok: true, message: `submitted: tx ${txHash}`, txHash };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

/**
 * In-memory adapter only (offline demos and tests): stands in for the wallet signature. Requires the resolver
 * token so the page alone cannot move test balances. Refused for any real escrow adapter.
 */
export async function simulateSignature(actionId: string, token: string): Promise<ActionResult> {
  if (escrowAdapterName() !== 'memory') return { ok: false, message: 'only available with the in-memory escrow adapter' };
  if (!isResolverToken(token)) return { ok: false, message: 'resolver token required' };
  const built = await prepareResolution(actionId);
  if (!built.ok || !built.tx) return built;
  return submitResolution(actionId, built.tx, InMemoryEscrow.sign(built.tx, built.tx.signer));
}
