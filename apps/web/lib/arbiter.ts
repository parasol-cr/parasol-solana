// The arbiter's side of D22/D27: a queued resolution is re-checked and built at the moment of signing
// (unsigned XDR expires within minutes), signed in the arbiter's own wallet, then submitted. The server
// never holds the arbiter key.
import { assertDistributions, type EscrowPort, type UnsignedTx } from '@parasol/core';
import {
  getArbiterAction,
  getEscrow as getEscrowRow,
  listShares,
  markArbiterActionSubmitted,
  updateEscrow,
  type Db,
} from '@parasol/db';
import { logEvent } from './log';
import { allowedRecipients, refreshProtectionStatus, statusAfterResolution } from './settlement';

/**
 * Builds the unsigned resolution for a pending action. Re-checks the recipients and the sum against the
 * escrow's current balance first (SPEC §13), so a stale or tampered queue entry cannot be signed.
 */
export async function prepareArbiterAction(db: Db, escrow: EscrowPort, actionId: bigint): Promise<UnsignedTx> {
  const action = await getArbiterAction(db, actionId);
  if (!action || action.status !== 'pending') throw new Error(`arbiter action ${actionId} is not pending`);
  const esc = await getEscrowRow(db, action.escrowId);
  if (!esc) throw new Error(`escrow ${action.escrowId} is not recorded`);
  const state = await escrow.get(action.escrowId);
  if (state.status !== 'disputed') throw new Error(`escrow ${action.escrowId} is ${state.status}, not disputed`);
  const backers = (await listShares(db, action.requestId)).map((s) => s.backer);
  assertDistributions(action.distributions, state.funded, allowedRecipients(esc, backers));
  return escrow.prepareResolve(action.escrowId, action.distributions);
}

/** Submits the transaction the arbiter signed and records the result. Returns the transaction hash. */
export async function submitArbiterAction(db: Db, escrow: EscrowPort, actionId: bigint, tx: UnsignedTx, signedXdr: string): Promise<string> {
  const action = await getArbiterAction(db, actionId);
  if (!action || action.status !== 'pending') throw new Error(`arbiter action ${actionId} is not pending`);
  if (tx.action !== 'resolve' || tx.escrowId !== action.escrowId) throw new Error('the signed transaction does not belong to this action');
  const esc = await getEscrowRow(db, action.escrowId);
  if (!esc) throw new Error(`escrow ${action.escrowId} is not recorded`);
  const txHash = await escrow.submitSigned(tx, signedXdr);
  await markArbiterActionSubmitted(db, actionId, txHash);
  logEvent('arbiter.resolved', { protectionId: action.requestId, actionId, escrowId: action.escrowId, txHash, evidenceRef: action.evidenceRef });
  // Record what the escrow actually paid, as the port reports it, not what was queued.
  const after = await escrow.get(action.escrowId);
  const paid = after.payouts.length > 0 ? after.payouts : action.distributions;
  await updateEscrow(db, action.escrowId, { status: statusAfterResolution(esc, paid), funded: after.funded });
  await refreshProtectionStatus(db, action.requestId);
  return txHash;
}
