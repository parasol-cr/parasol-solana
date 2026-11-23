// What the protection page may say about money moving (E10-S3). The price comes from clearing; a transfer is
// "confirmed" only when the arbiter's transaction for that escrow was submitted and its hash is stored. A triggered
// outcome by itself never means paid.
import type { ArbiterActionRecord, DisputeRecord, EscrowRecord, OutcomeRecord } from '@parasol/db';

export type Transfer = { state: 'confirmed'; txHash: string } | { state: 'pending' } | { state: 'none' };

/** The payout transfer for one escrow: the arbiter's signed resolution, if any (deposit splits are not payouts). */
export function transferFor(escrowId: string | undefined, actions: readonly ArbiterActionRecord[]): Transfer {
  if (!escrowId) return { state: 'none' };
  const a = actions.find((x) => x.escrowId === escrowId && x.purpose !== 'deposit_split');
  if (!a) return { state: 'none' };
  if (a.status === 'submitted' && a.txHash) return { state: 'confirmed', txHash: a.txHash };
  return { state: 'pending' };
}

export type SettlementStatus = { label: string; detail: string; tone: 'neutral' | 'info' | 'warn' | 'ok' };

export function settlementStatus(input: {
  outcome?: OutcomeRecord;
  disputes: readonly DisputeRecord[];
  actions: readonly ArbiterActionRecord[];
  escrows: readonly (EscrowRecord | undefined)[];
}): SettlementStatus {
  const { outcome, disputes, actions, escrows } = input;
  if (!outcome) return { label: 'Not settled', detail: 'No result published yet. Nothing has moved.', tone: 'neutral' };
  if (disputes.some((d) => d.status === 'open')) {
    return { label: 'Challenged', detail: "The result is challenged; settlement waits for the arbiter's decision.", tone: 'warn' };
  }
  const payouts = actions.filter((a) => a.purpose !== 'deposit_split');
  if (payouts.length > 0 && payouts.every((a) => a.status === 'submitted' && a.txHash)) {
    const n = payouts.length;
    return { label: 'Transfer confirmed', detail: `${n} testnet ${n === 1 ? 'transfer' : 'transfers'} signed by the arbiter, with transaction links below.`, tone: 'ok' };
  }
  if (payouts.some((a) => a.status !== 'submitted' || !a.txHash)) {
    return { label: 'Settlement pending', detail: "Result published. Waiting for the arbiter's signature on the testnet payout.", tone: 'warn' };
  }
  const bids = escrows.filter((e): e is EscrowRecord => e !== undefined);
  if (!outcome.triggered && bids.length > 0 && bids.every((e) => e.status === 'released_to_backer')) {
    return { label: 'Returned to backers', detail: 'No trigger. The escrows were released back to the backers.', tone: 'neutral' };
  }
  return { label: 'Settlement pending', detail: 'Result published. Settlement starts after the dispute window closes.', tone: 'info' };
}
