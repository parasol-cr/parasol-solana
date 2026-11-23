// E10-S3: the protection page says "Transfer confirmed" only with the arbiter's transaction hash.
import type { ArbiterActionRecord, OutcomeRecord } from '@parasol/db';
import { describe, expect, it } from 'vitest';
import { settlementStatus, transferFor } from '../lib/settlement-status';

const outcome = { triggered: true, postedAt: 1 } as unknown as OutcomeRecord;
const action = (over: Partial<ArbiterActionRecord>): ArbiterActionRecord =>
  ({ id: 1n, requestId: 1n, escrowId: 'C1', purpose: 'payout', distributions: [], status: 'pending', createdAt: 1, ...over }) as ArbiterActionRecord;

describe('transferFor', () => {
  it('is pending until the arbiter submits, then confirmed with the hash; deposit splits are not payouts', () => {
    expect(transferFor('C1', [action({})])).toEqual({ state: 'pending' });
    expect(transferFor('C1', [action({ status: 'submitted', txHash: 'abc' })])).toEqual({ state: 'confirmed', txHash: 'abc' });
    expect(transferFor('C1', [action({ status: 'submitted' })])).toEqual({ state: 'pending' }); // no receipt, no confirmation
    expect(transferFor('C1', [action({ purpose: 'deposit_split', status: 'submitted', txHash: 'x' })])).toEqual({ state: 'none' });
    expect(transferFor(undefined, [action({})])).toEqual({ state: 'none' });
  });
});

describe('settlementStatus', () => {
  it('never says paid from a triggered outcome alone', () => {
    expect(settlementStatus({ disputes: [], actions: [], escrows: [] }).label).toBe('Not settled');
    expect(settlementStatus({ outcome, disputes: [], actions: [], escrows: [] }).label).toBe('Settlement pending');
    expect(settlementStatus({ outcome, disputes: [], actions: [action({})], escrows: [] }).label).toBe('Settlement pending');
    expect(
      settlementStatus({ outcome, disputes: [], actions: [action({ status: 'submitted', txHash: 'a' }), action({ escrowId: 'C2' })], escrows: [] }).label,
    ).toBe('Settlement pending');
    expect(settlementStatus({ outcome, disputes: [], actions: [action({ status: 'submitted', txHash: 'a' })], escrows: [] }).label).toBe('Transfer confirmed');
  });

  it('tells the two pending stages apart in the detail', () => {
    expect(settlementStatus({ outcome, disputes: [], actions: [], escrows: [] }).detail).toContain('dispute window');
    expect(settlementStatus({ outcome, disputes: [], actions: [action({})], escrows: [] }).detail).toContain("arbiter's signature");
  });

  it('waits on an open challenge', () => {
    expect(settlementStatus({ outcome, disputes: [{ status: 'open' } as never], actions: [], escrows: [] }).label).toBe('Challenged');
  });
});
