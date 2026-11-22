// Repository tests for the generic arbiter queue (D22, D27) and the outcome's dispute window.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cancelArbiterAction, createArbiterAction, createEscrow, createProtection, createRequest, getArbiterAction, getOutcome,
  listArbiterActions, listPendingArbiterActions, markArbiterActionSubmitted, postOutcome, type Db,
} from '../src/index';
import { openPgliteDb } from '../src/pglite';

let db: Db;
let client: PGlite;

beforeAll(async () => {
  ({ db, client } = await openPgliteDb());
}, 60_000);
afterAll(async () => client.close());

async function seed(): Promise<bigint> {
  const r = await createRequest(db, {
    buyer: 'GBUYER', templateId: 'wildfire.perimeter', templateVersion: 1, latMicro: 34_045_000, lonMicro: -118_535_000,
    params: { radiusM: 100 }, limit: 10n, minFill: 10n, maxRateBps: 500, termStart: 1_000, termEnd: 2_000, auctionEnd: 500,
    depositEscrowId: null, exposure: { kind: 'home', declaredValue: 10n },
  });
  await createProtection(db, { requestId: r.id, filledLimit: 10n, clearingRateBps: 420, price: 1n, shares: [] });
  await createEscrow(db, { contractId: `C-${r.id}`, kind: 'deposit', requestId: r.id, funder: 'GBUYER', buyer: 'GBUYER', resolver: 'R', platform: 'P', amount: 10n });
  return r.id;
}

describe('arbiter actions', () => {
  it('queues, lists, submits and keeps one pending action per escrow', async () => {
    const id = await seed();
    const a = await createArbiterAction(db, { purpose: 'clearing_split', requestId: id, escrowId: `C-${id}`, distributions: [{ to: 'P', amount: 1n }, { to: 'GBUYER', amount: 9n }], evidenceRef: 'cleared' });
    expect(a).toMatchObject({ status: 'pending', purpose: 'clearing_split', distributions: [{ to: 'P', amount: 1n }, { to: 'GBUYER', amount: 9n }] });
    await expect(createArbiterAction(db, { purpose: 'payout', requestId: id, escrowId: `C-${id}`, distributions: [{ to: 'GBUYER', amount: 10n }], evidenceRef: 'x' })).rejects.toThrow();
    expect((await listPendingArbiterActions(db)).map((x) => x.id)).toContain(a.id);

    const done = await markArbiterActionSubmitted(db, a.id, 'txhash');
    expect(done).toMatchObject({ status: 'submitted', txHash: 'txhash' });
    expect(done.submittedAt).toBeTypeOf('number');
    await expect(markArbiterActionSubmitted(db, a.id, 'again')).rejects.toThrow();

    const b = await createArbiterAction(db, { purpose: 'payout', requestId: id, escrowId: `C-${id}`, distributions: [{ to: 'GBUYER', amount: 10n }], evidenceRef: 'x' });
    expect((await cancelArbiterAction(db, b.id)).status).toBe('cancelled');
    expect((await getArbiterAction(db, b.id))?.status).toBe('cancelled');
    expect(await listArbiterActions(db, { requestId: id })).toHaveLength(2);
  });

  it('stores the dispute window end with the outcome', async () => {
    const id = await seed();
    await postOutcome(db, id, { triggered: true, evidenceRef: 'f', dataVersion: 'v', dataSha256: 'h', retrievedAtUtc: 't', postedAt: 3_000 }, 3_600);
    expect(await getOutcome(db, id)).toMatchObject({ postedAt: 3_000, disputeWindowEndsAt: 3_600 });
  });
});
