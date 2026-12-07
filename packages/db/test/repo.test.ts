import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '../src/schema';
import {
  canonicalJson,
  createArbiterAction,
  createBid,
  createEscrow,
  createProtection,
  createRequest,
  getArbiterAction,
  getBid,
  getEscrowByBid,
  getClearingResult,
  getEscrow,
  getOutcome,
  getProtection,
  getRequest,
  listActiveLimitsByBuyer,
  listActiveLimitsByTemplate,
  listArbiterActions,
  listBids,
  listEscrows,
  listRequestsByStatus,
  markArbiterActionSubmitted,
  postOutcome,
  saveClearingResult,
  setDepositEscrowId,
  sha256Hex,
  updateEscrow,
  updateProtectionStatus,
  updateRequestStatus,
  withLock,
  type Db,
  type NewProtectionRequest,
  type Outcome,
} from '../src/repo';

const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));

// Larger than Number.MAX_SAFE_INTEGER: any float conversion would lose the last digits.
const HUGE = 9_007_199_254_740_993n; // 2^53 + 1
const MAX_BIGINT = 9_223_372_036_854_775_807n; // Postgres bigint max

let db: Db;
let client: PGlite;

// One in-process Postgres per file (migrations run once); every test starts from empty tables.
beforeAll(async () => {
  client = new PGlite();
  const pg = drizzle(client, { schema });
  await migrate(pg, { migrationsFolder });
  db = pg;
}, 60_000);

beforeEach(async () => {
  await client.exec(
    'truncate table outcomes, shares, clearing_results, escrows, protections, bids, requests restart identity cascade',
  );
});

const T0 = 1_780_000_000; // unix seconds

const baseRequest = (over: Partial<NewProtectionRequest> = {}): NewProtectionRequest => ({
  buyer: 'GBUYER',
  templateId: 'rain.rolling_max',
  templateVersion: 1,
  latMicro: 4_123_456,
  lonMicro: -74_654_321,
  params: { windowHours: 72 },
  threshold: 1500,
  limit: 1_000_000_000n,
  minFill: 500_000_000n,
  maxRateBps: 1200,
  termStart: T0,
  termEnd: T0 + 90 * 86_400,
  auctionEnd: T0 - 3600,
  depositEscrowId: 'CDEPOSIT1',
  exposure: { kind: 'farm', declaredValue: 2_000_000_000n },
  ...over,
});

async function seedRequestWithBids() {
  const req = await createRequest(db, baseRequest());
  const b1 = await createBid(db, { requestId: req.id, backer: 'GBACKER1', capacity: 600_000_000n, rateBps: 800, placedAt: T0 - 7200 });
  const b2 = await createBid(db, { requestId: req.id, backer: 'GBACKER2', capacity: 600_000_000n, rateBps: 900, placedAt: T0 - 7000 });
  return { req, b1, b2 };
}

describe('migrations', () => {
  it('create every table', async () => {
    const res = await client.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' order by table_name",
    );
    expect(res.rows.map((r) => r.table_name)).toEqual(
      expect.arrayContaining(['bids', 'clearing_results', 'escrows', 'outcomes', 'protections', 'requests', 'shares']),
    );
  });

  it('store money, rates and measured values in integer columns only', async () => {
    const res = await client.query<{ data_type: string }>(
      "select distinct data_type from information_schema.columns where table_schema = 'public'",
    );
    const types = res.rows.map((r) => r.data_type);
    expect(types).not.toContain('real');
    expect(types).not.toContain('double precision');
    expect(types).not.toContain('numeric');
  });
});

describe('requests', () => {
  it('round-trips create, read and status update', async () => {
    const input = baseRequest();
    const created = await createRequest(db, input);
    expect(created).toEqual({ ...input, id: created.id, status: 'open', replay: false, demo: false });
    expect(await getRequest(db, created.id)).toEqual(created);

    const cleared = await updateRequestStatus(db, created.id, 'cleared');
    expect(cleared.status).toBe('cleared');
    expect(await getRequest(db, created.id)).toEqual({ ...created, status: 'cleared' });
    expect(await listRequestsByStatus(db, 'open')).toEqual([]);
    expect(await listRequestsByStatus(db, 'cleared')).toEqual([cleared]);
  });

  it('keeps an absent threshold absent and an L1 attestation intact', async () => {
    const input = baseRequest({
      templateId: 'wildfire.perimeter',
      threshold: undefined,
      params: { radiusM: 100 },
      exposure: {
        kind: 'home',
        declaredValue: 300_000_000_000n,
        attestation: { verifier: 'GVERIFIER', level: 1, capValue: 250_000_000_000n, expiresAt: T0 + 365 * 86_400, sig: 'sig-abc' },
      },
    });
    delete input.threshold;
    const created = await createRequest(db, input);
    const read = await getRequest(db, created.id);
    expect(read).toEqual({ ...input, id: created.id, status: 'open', replay: false, demo: false });
    expect(read).not.toHaveProperty('threshold');
  });

  it('rejects non-integer measured values', async () => {
    await expect(createRequest(db, baseRequest({ threshold: 15.5 }))).rejects.toThrow(/integer/);
    await expect(createRequest(db, baseRequest({ latMicro: 4.1 }))).rejects.toThrow(/integer/);
  });

  it('returns undefined for an unknown id', async () => {
    expect(await getRequest(db, 999n)).toBeUndefined();
  });
});

describe('bids', () => {
  it('round-trips create and read, listed in placement order', async () => {
    const { req, b1, b2 } = await seedRequestWithBids();
    expect(b1).toEqual({ id: b1.id, requestId: req.id, backer: 'GBACKER1', capacity: 600_000_000n, rateBps: 800, placedAt: T0 - 7200 });
    expect(await getBid(db, b2.id)).toEqual(b2);
    expect(await listBids(db, req.id)).toEqual([b1, b2]);
  });

  it('requires an existing request', async () => {
    await expect(createBid(db, { requestId: 42n, backer: 'G', capacity: 1n, rateBps: 1, placedAt: T0 })).rejects.toThrow();
  });
});

describe('protections and shares', () => {
  it('round-trips create, read and status update with shares', async () => {
    const { req, b1, b2 } = await seedRequestWithBids();
    const created = await createProtection(db, {
      requestId: req.id,
      filledLimit: 1_000_000_000n,
      clearingRateBps: 900,
      price: 22_191_780n,
      shares: [
        { backer: 'GBACKER1', bidId: b1.id, amount: 600_000_000n },
        { backer: 'GBACKER2', bidId: b2.id, amount: 400_000_000n },
      ],
    });
    expect(created).toEqual({
      requestId: req.id,
      filledLimit: 1_000_000_000n,
      clearingRateBps: 900,
      price: 22_191_780n,
      shares: [
        { backer: 'GBACKER1', bidId: b1.id, amount: 600_000_000n },
        { backer: 'GBACKER2', bidId: b2.id, amount: 400_000_000n },
      ],
      status: 'active',
    });
    expect(await getProtection(db, req.id)).toEqual(created);

    const disputed = await updateProtectionStatus(db, req.id, 'disputed');
    expect(disputed).toEqual({ ...created, status: 'disputed' });
  });

  it('writes nothing when a share is invalid (single transaction)', async () => {
    const { req, b1 } = await seedRequestWithBids();
    await expect(
      createProtection(db, {
        requestId: req.id,
        filledLimit: 1n,
        clearingRateBps: 1,
        price: 1n,
        shares: [{ backer: 'G', bidId: b1.id + 100n, amount: 1n }],
      }),
    ).rejects.toThrow();
    expect(await getProtection(db, req.id)).toBeUndefined();
  });
});

describe('outcomes', () => {
  it('round-trips an outcome with every field, and one with optional fields absent', async () => {
    const { req, b1 } = await seedRequestWithBids();
    await createProtection(db, { requestId: req.id, filledLimit: 1n, clearingRateBps: 900, price: 1n, shares: [{ backer: 'GBACKER1', bidId: b1.id, amount: 1n }] });
    const full: Outcome = {
      triggered: true,
      observedValue: 2139,
      windowStartUtc: '2026-03-01T00:00Z',
      windowEndUtc: '2026-03-04T00:00Z',
      evidenceRef: 'https://example.org/data.csv',
      dataVersion: 'ideam-2026-03',
      dataSha256: 'a'.repeat(64),
      retrievedAtUtc: '2026-03-04T06:12:33Z',
      postedAt: T0 + 100,
    };
    expect(await postOutcome(db, req.id, full)).toEqual(full);
    expect(await getOutcome(db, req.id)).toEqual(full);
    expect((await getProtection(db, req.id))?.outcome).toEqual(full);

    const req2 = await createRequest(db, baseRequest({ depositEscrowId: 'CDEPOSIT2' }));
    await createProtection(db, { requestId: req2.id, filledLimit: 1n, clearingRateBps: 1, price: 1n, shares: [] });
    const minimal: Outcome = {
      triggered: false,
      evidenceRef: 'perimeter-feature-123',
      dataVersion: 'nifc-v1',
      dataSha256: 'b'.repeat(64),
      retrievedAtUtc: '2026-06-01T00:00:00Z',
      postedAt: T0 + 200,
    };
    await postOutcome(db, req2.id, minimal);
    const read = await getOutcome(db, req2.id);
    expect(read).toEqual(minimal);
    expect(read).not.toHaveProperty('observedValue');
  });

  it('accepts only one outcome per protection', async () => {
    const { req } = await seedRequestWithBids();
    await createProtection(db, { requestId: req.id, filledLimit: 1n, clearingRateBps: 1, price: 1n, shares: [] });
    const o: Outcome = { triggered: false, evidenceRef: 'x', dataVersion: 'v', dataSha256: 'c', retrievedAtUtc: 'r', postedAt: T0 };
    await postOutcome(db, req.id, o);
    await expect(postOutcome(db, req.id, o)).rejects.toThrow();
  });
});

describe('escrows', () => {
  it('round-trips bid and deposit escrows through funding and payout', async () => {
    const { req, b1 } = await seedRequestWithBids();
    const deposit = await createEscrow(db, {
      contractId: 'CDEPOSIT1',
      kind: 'deposit',
      requestId: req.id,
      funder: 'GBUYER',
      buyer: 'GBUYER',
      resolver: 'GRESOLVER',
      platform: 'GPLATFORM',
      amount: 25_000_000n,
    });
    expect(deposit).toEqual({
      contractId: 'CDEPOSIT1',
      kind: 'deposit',
      requestId: req.id,
      funder: 'GBUYER',
      buyer: 'GBUYER',
      resolver: 'GRESOLVER',
      platform: 'GPLATFORM',
      amount: 25_000_000n,
      funded: 0n,
      status: 'created',
    });

    const bidEscrow = await createEscrow(db, {
      contractId: 'CBID1',
      kind: 'bid',
      requestId: req.id,
      bidId: b1.id,
      funder: 'GBACKER1',
      buyer: 'GBUYER',
      resolver: 'GRESOLVER',
      platform: 'GPLATFORM',
      amount: 600_000_000n,
    });
    expect(await getEscrow(db, 'CBID1')).toEqual(bidEscrow);

    const funded = await updateEscrow(db, 'CBID1', { funded: 600_000_000n, status: 'funded' });
    expect(funded).toEqual({ ...bidEscrow, funded: 600_000_000n, status: 'funded' });
    const paid = await updateEscrow(db, 'CBID1', { status: 'paid_to_buyer', evidenceRef: 'evidence-1' });
    expect(paid).toEqual({ ...funded, status: 'paid_to_buyer', evidenceRef: 'evidence-1' });
    expect(await getEscrow(db, 'CBID1')).toEqual(paid);

    expect((await listEscrows(db, req.id)).map((e) => e.contractId).sort()).toEqual(['CBID1', 'CDEPOSIT1']);
  });

  it('requires bidId exactly for bid escrows', async () => {
    const { req, b1 } = await seedRequestWithBids();
    const common = { requestId: req.id, funder: 'G', buyer: 'G', resolver: 'R', platform: 'P', amount: 1n };
    await expect(createEscrow(db, { ...common, contractId: 'C1', kind: 'bid' })).rejects.toThrow(/bidId/);
    await expect(createEscrow(db, { ...common, contractId: 'C2', kind: 'deposit', bidId: b1.id })).rejects.toThrow(/bidId/);
  });
});

describe('clearing results', () => {
  it('round-trips inputs, result and a recomputable SHA-256', async () => {
    const { req, b1, b2 } = await seedRequestWithBids();
    const inputs = {
      request: { limit: 1_000_000_000n, minFill: 500_000_000n, maxRateBps: 1200, termStart: T0, termEnd: T0 + 90 * 86_400 },
      bids: [b1, b2],
    };
    const result = {
      status: 'cleared',
      filledLimit: 1_000_000_000n,
      clearingRateBps: 900,
      price: 22_191_780n,
      shares: [{ backer: 'GBACKER1', bidId: b1.id, amount: 600_000_000n }],
      refunds: [],
    };
    const saved = await saveClearingResult(db, req.id, inputs, result);
    expect(saved.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(saved.sha256).toBe(sha256Hex(canonicalJson({ inputs, result })));

    const read = await getClearingResult(db, req.id);
    expect(read).toEqual(saved);
    // Hash recomputed from what was read back matches: storage did not change the content.
    expect(sha256Hex(canonicalJson({ inputs: read!.inputs, result: read!.result }))).toBe(saved.sha256);
    expect((read!.result as { price: string }).price).toBe('22191780');
  });

  it('canonical JSON ignores key order', () => {
    expect(canonicalJson({ b: 1n, a: { d: 2, c: [3n] } })).toBe('{"a":{"c":["3"],"d":2},"b":"1"}');
  });
});

describe('bigint money', () => {
  it('survives a round trip exactly, beyond float precision', async () => {
    const req = await createRequest(
      db,
      baseRequest({ limit: HUGE, minFill: HUGE - 1n, exposure: { kind: 'business', declaredValue: MAX_BIGINT } }),
    );
    const read = await getRequest(db, req.id);
    expect(read?.limit).toBe(HUGE);
    expect(read?.minFill).toBe(HUGE - 1n);
    expect(read?.exposure.declaredValue).toBe(MAX_BIGINT);
    expect(typeof read?.limit).toBe('bigint');

    const bid = await createBid(db, { requestId: req.id, backer: 'GB', capacity: HUGE + 7n, rateBps: 1, placedAt: T0 });
    expect((await getBid(db, bid.id))?.capacity).toBe(HUGE + 7n);

    await createEscrow(db, { contractId: 'CHUGE', kind: 'bid', requestId: req.id, bidId: bid.id, funder: 'GB', buyer: 'GBUYER', resolver: 'R', platform: 'P', amount: HUGE });
    const e = await updateEscrow(db, 'CHUGE', { funded: HUGE - 3n });
    expect(e.amount).toBe(HUGE);
    expect(e.funded).toBe(HUGE - 3n);
  });
});

describe('active limits by buyer (D24)', () => {
  it('lists open requests at their limit and active protections at their filled limit, for that wallet only', async () => {
    const { req, b1 } = await seedRequestWithBids(); // GBUYER, will clear
    await createProtection(db, { requestId: req.id, filledLimit: 600_000_000n, clearingRateBps: 800, price: 1n, shares: [{ backer: 'GBACKER1', bidId: b1.id, amount: 600_000_000n }] });
    await updateRequestStatus(db, req.id, 'cleared');
    const open = await createRequest(db, baseRequest({ limit: 300_000_000n }));
    const cancelled = await createRequest(db, baseRequest());
    await updateRequestStatus(db, cancelled.id, 'cancelled');
    await createRequest(db, baseRequest({ buyer: 'GOTHER' }));

    const limits = await listActiveLimitsByBuyer(db, 'GBUYER');
    expect(limits).toEqual([
      { requestId: open.id, templateId: 'rain.rolling_max', latMicro: 4_123_456, lonMicro: -74_654_321, limit: 300_000_000n },
      { requestId: req.id, templateId: 'rain.rolling_max', latMicro: 4_123_456, lonMicro: -74_654_321, limit: 600_000_000n },
    ]);

    await updateProtectionStatus(db, req.id, 'expired');
    expect((await listActiveLimitsByBuyer(db, 'GBUYER')).map((l) => l.requestId)).toEqual([open.id]);
  });

  it('stores a request without a deposit escrow yet as null', async () => {
    const r = await createRequest(db, baseRequest({ depositEscrowId: null }));
    expect((await getRequest(db, r.id))?.depositEscrowId).toBeNull();
  });
});

describe('openPgliteDb', () => {
  it('creates missing parent folders for a persisted database', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { openPgliteDb } = await import('../src/pglite');
    const root = mkdtempSync(join(tmpdir(), 'parasol-pglite-'));
    const opened = await openPgliteDb({ dataDir: join(root, 'missing', 'pglite') });
    try {
      expect(await listRequestsByStatus(opened.db, 'open')).toEqual([]);
    } finally {
      await opened.client.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('arbiter actions (D22)', () => {
  async function seedDisputedDeposit() {
    const req = await createRequest(db, baseRequest({ depositEscrowId: null }));
    await createEscrow(db, { contractId: 'CDEP', kind: 'deposit', requestId: req.id, funder: 'GBUYER', buyer: 'GBUYER', resolver: 'R', platform: 'GPLATFORM', amount: 1000n });
    await setDepositEscrowId(db, req.id, 'CDEP');
    await updateEscrow(db, 'CDEP', { funded: 1000n, status: 'disputed' });
    return req;
  }

  it('records a pending resolution once per escrow and purpose, with bigint amounts', async () => {
    const req = await seedDisputedDeposit();
    expect((await getRequest(db, req.id))?.depositEscrowId).toBe('CDEP');
    const action = {
      requestId: req.id,
      escrowId: 'CDEP',
      purpose: 'deposit_split',
      distributions: [
        { to: 'GPLATFORM', amount: 50n },
        { to: 'GBACKER1', amount: HUGE },
      ],
      evidenceRef: 'clearing:1:abc',
    };
    const a1 = await createArbiterAction(db, action);
    expect(a1).toMatchObject({ ...action, status: 'pending' });
    const again = await createArbiterAction(db, { ...action, distributions: [{ to: 'GX', amount: 1n }] });
    expect(again.id).toBe(a1.id);
    expect(again.distributions).toEqual(action.distributions);
    expect(await listArbiterActions(db, { status: 'pending' })).toHaveLength(1);
    expect(await listArbiterActions(db, { requestId: req.id + 1n })).toHaveLength(0);

    const done = await markArbiterActionSubmitted(db, a1.id, 'tx-1');
    expect(done).toMatchObject({ status: 'submitted', txHash: 'tx-1' });
    expect(await listArbiterActions(db, { status: 'pending' })).toHaveLength(0);
    expect((await getArbiterAction(db, a1.id))?.status).toBe('submitted');
  });

  it('finds a bid escrow by bid and lists active limits by template across wallets', async () => {
    const { req, b1 } = await seedRequestWithBids();
    await createEscrow(db, { contractId: 'CB1', kind: 'bid', requestId: req.id, bidId: b1.id, funder: 'GBACKER1', buyer: 'GBUYER', resolver: 'R', platform: 'P', amount: 600_000_000n });
    expect((await getEscrowByBid(db, b1.id))?.contractId).toBe('CB1');
    await createRequest(db, baseRequest({ buyer: 'GOTHER' }));
    const limits = await listActiveLimitsByTemplate(db, 'rain.rolling_max');
    expect(limits).toHaveLength(2);
    expect(await listActiveLimitsByTemplate(db, 'quake.magnitude_radius')).toHaveLength(0);
  });

  it('serialises work under the same lock key', async () => {
    const order: string[] = [];
    await Promise.all([
      withLock(db, 'k', async () => { order.push('a1'); await new Promise((r) => setTimeout(r, 20)); order.push('a2'); }),
      withLock(db, 'k', async () => { order.push('b1'); order.push('b2'); }),
    ]);
    expect(order.join(',')).toMatch(/^(a1,a2,b1,b2|b1,b2,a1,a2)$/);
  });
});
