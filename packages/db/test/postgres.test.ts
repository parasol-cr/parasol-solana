// The hosted-Postgres driver (D26) against a real server. Skipped unless PARASOL_TEST_DATABASE_URL points
// at an empty, migrated database (`DATABASE_URL=… node packages/db/scripts/migrate.ts`); never production.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createArbiterAction, createEscrow, createRequest, getRequest, listArbiterActions, withLock, type Db } from '../src/index';
import { openPostgresDb, type PostgresDb } from '../src/postgres';

const url = process.env.PARASOL_TEST_DATABASE_URL;

describe.skipIf(!url)('hosted Postgres driver', () => {
  let h: PostgresDb;
  let db: Db;

  beforeAll(async () => {
    h = openPostgresDb(url!);
    db = h.db;
    await db.execute('truncate table arbiter_actions, outcomes, shares, clearing_results, escrows, protections, bids, requests restart identity cascade');
  });
  afterAll(async () => h?.pool.end());

  const request = () =>
    createRequest(db, {
      buyer: 'GBUYER', templateId: 'wildfire.perimeter', templateVersion: 1, latMicro: 34_045_000, lonMicro: -118_535_000,
      params: { radiusM: 100 }, limit: 100_000_000_000n, minFill: 100_000_000_000n, maxRateBps: 500, termStart: 2_000_000_000,
      termEnd: 2_031_536_000, auctionEnd: 1_998_000_000, depositEscrowId: null, exposure: { kind: 'home', declaredValue: 450_000_000_000n },
    });

  it('round-trips a request with bigint money and unix times', async () => {
    const r = await request();
    expect(await getRequest(db, r.id)).toMatchObject({ limit: 100_000_000_000n, termEnd: 2_031_536_000, exposure: { declaredValue: 450_000_000_000n } });
  });

  it('serialises concurrent work under withLock (advisory transaction lock)', async () => {
    const order: string[] = [];
    const slow = (name: string) =>
      withLock(db, 'same-key', async () => {
        order.push(`${name}:start`);
        await new Promise((r) => setTimeout(r, 100));
        order.push(`${name}:end`);
      });
    await Promise.all([slow('a'), slow('b')]);
    expect(order).toEqual([order[0], order[0]!.replace('start', 'end'), order[2], order[2]!.replace('start', 'end')]);
  });

  it('keeps one pending arbiter action per escrow', async () => {
    const r = await request();
    await createEscrow(db, { contractId: `C-${r.id}`, kind: 'deposit', requestId: r.id, funder: 'GBUYER', buyer: 'GBUYER', resolver: 'R', platform: 'P', amount: 10n });
    await createArbiterAction(db, { purpose: 'deposit_split', requestId: r.id, escrowId: `C-${r.id}`, distributions: [{ to: 'P', amount: 10n }], evidenceRef: 'x' });
    await expect(
      createArbiterAction(db, { purpose: 'payout', requestId: r.id, escrowId: `C-${r.id}`, distributions: [{ to: 'GBUYER', amount: 10n }], evidenceRef: 'y' }),
    ).rejects.toThrow();
    expect(await listArbiterActions(db, { requestId: r.id })).toHaveLength(1);
  });
});
