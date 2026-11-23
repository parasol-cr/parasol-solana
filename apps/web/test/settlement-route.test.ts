// Integration tests for outcome posting and escrow routing through the API (E1-S4, E1-S5, E1-S6) on PGlite
// with the in-memory escrow. SPEC §11 tests 6, 7, 9, 10, 12, 13, 14.
import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { InMemoryEscrow } from '@parasol/core';
import {
  createBid,
  createEscrow,
  createProtection,
  createRequest,
  getOutcome,
  getProtection,
  listEscrows,
  listPendingArbiterActions,
  updateEscrow,
  updateRequestStatus,
  type Db,
} from '@parasol/db';
import { openPgliteDb } from '@parasol/db/pglite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as postOutcome } from '../app/api/ops/outcomes/route';
import { POST as postSettlement } from '../app/api/ops/settlements/route';
import { prepareResolution, simulateSignature, submitResolution } from '../app/ops/arbiter/actions';
import { ProtectionView } from '../app/protections/[id]/ProtectionView';
import { confirmArbiterActionApi, prepareArbiterActionApi } from '../lib/arbiter-api';
import { setDbForTests } from '../lib/db';
import { setEscrowForTests } from '../lib/escrow';
import { loadProtectionView } from '../lib/protection-view';

const USDC = 1_000_000n;
const TOKEN = 'test-resolver-token';
const ARBITER = `G${'R'.repeat(55)}`;
const BUYER = `G${'B'.repeat(55)}`;
const BACKER_A = `G${'A'.repeat(55)}`;
const BACKER_C = `G${'C'.repeat(55)}`;
const WINDOW = 600; // ten minutes, as on the test network

const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const PALISADES_SHA = (JSON.parse(readFileSync(new URL('../../../data/wfigs/palisades-2025.json', import.meta.url), 'utf8')) as { sha256: string }).sha256;

let db: Db;
let client: PGlite;
let escrow: InMemoryEscrow;

beforeAll(async () => {
  ({ db, client } = await openPgliteDb());
  setDbForTests(db);
  process.env.RESOLVER_TOKEN = TOKEN;
  process.env.DISPUTE_WINDOW_SECONDS = String(WINDOW);
  process.env.ESCROW_ADAPTER = 'memory';
}, 60_000);

afterAll(async () => {
  setDbForTests(undefined);
  setEscrowForTests(undefined);
  await client.close();
});

beforeEach(async () => {
  await client.exec('truncate table arbiter_actions, outcomes, shares, clearing_results, escrows, protections, bids, requests restart identity cascade');
  escrow = new InMemoryEscrow(0, ARBITER);
  setEscrowForTests(escrow);
});

afterEach(() => {
  vi.useRealTimers();
});

/** Moves the clock the routes read (only Date; PGlite keeps its real timers). */
function setNow(unixSeconds: number) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(unixSeconds * 1000);
}

type Seed = { templateId: string; lon: number; lat: number; params: Record<string, number>; threshold?: number; termStart: string; termEnd: string };

const WILDFIRE = { radiusM: 100, minAcres: 100, minIgnitionDistanceM: 2000 };
const PALISADES_TERM = { termStart: '2024-07-01T00:00:00Z', termEnd: '2025-07-01T00:00:00Z' };
const inside = (): Seed => ({ templateId: 'wildfire.perimeter', lon: -118.535, lat: 34.045, params: WILDFIRE, ...PALISADES_TERM });
const out2km = (): Seed => ({ templateId: 'wildfire.perimeter', lon: -118.485, lat: 34.045, params: WILDFIRE, ...PALISADES_TERM });

/** A cleared protection of 100,000 USDC with two funded share escrows (60k from A, 40k from C). */
async function seedProtection(s: Seed, unusedC = 0n): Promise<bigint> {
  const termStart = unix(s.termStart);
  const termEnd = unix(s.termEnd);
  const req = await createRequest(db, {
    buyer: BUYER,
    templateId: s.templateId,
    templateVersion: 1,
    latMicro: Math.round(s.lat * 1_000_000),
    lonMicro: Math.round(s.lon * 1_000_000),
    params: s.params,
    ...(s.threshold === undefined ? {} : { threshold: s.threshold }),
    limit: 100_000n * USDC,
    minFill: 100_000n * USDC,
    maxRateBps: 500,
    termStart,
    termEnd,
    auctionEnd: termStart - 14 * 86_400,
    depositEscrowId: null,
    exposure: { kind: 'home', declaredValue: 450_000n * USDC },
  });
  await updateRequestStatus(db, req.id, 'cleared');
  const shares = [];
  for (const [backer, amount, rate] of [[BACKER_A, 60_000n * USDC, 300], [BACKER_C, 40_000n * USDC, 420]] as const) {
    const bid = await createBid(db, { requestId: req.id, backer, capacity: amount, rateBps: rate, placedAt: termStart - 20 * 86_400 });
    // A partially filled bid keeps its whole capacity in escrow until settlement.
    const held = backer === BACKER_C ? amount + unusedC : amount;
    const id = await escrow.create({ engagementId: `bid:${bid.id}`, kind: 'bid', receiver: backer, amount: held, title: `bid ${bid.id}` });
    const tx = await escrow.prepareFund(id, backer, held);
    await escrow.submitSigned(tx, InMemoryEscrow.sign(tx, backer));
    await createEscrow(db, { contractId: id, kind: 'bid', requestId: req.id, bidId: bid.id, funder: backer, buyer: BUYER, resolver: 'resolver', platform: 'platform', amount: held });
    await updateEscrow(db, id, { funded: held, status: 'funded' });
    shares.push({ backer, bidId: bid.id, amount });
  }
  await createProtection(db, { requestId: req.id, filledLimit: 100_000n * USDC, clearingRateBps: 420, price: 4_200n * USDC, shares });
  return req.id;
}

const call = (handler: (r: Request) => Promise<Response>, path: string, body: unknown, token: string | null = TOKEN) =>
  handler(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    }),
  );
const outcome = (id: bigint, token?: string | null) => call(postOutcome, '/api/ops/outcomes', { requestId: id.toString() }, token);
const settle = (id: bigint) => call(postSettlement, '/api/ops/settlements', { requestId: id.toString() });

describe('POST /api/ops/outcomes (E1-S4)', () => {
  it('requires the resolver token', async () => {
    const id = await seedProtection(inside());
    expect((await outcome(id, null)).status).toBe(401);
    expect((await outcome(id, 'wrong')).status).toBe(401);
    expect(await getOutcome(db, id)).toBeUndefined();
  });

  it('6. Palisades, point inside the perimeter → triggered outcome with feature id, data version, retrieval time and SHA-256', async () => {
    const id = await seedProtection(inside());
    const now = unix('2026-11-21T12:00:00Z');
    setNow(now);
    const res = await outcome(id);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.outcome).toMatchObject({
      triggered: true,
      evidenceRef: '2025-CALFD-000738',
      dataSha256: PALISADES_SHA,
      postedAt: now,
      disputeWindowEndsAt: now + WINDOW,
    });
    expect(body.outcome.dataVersion).toContain('WFIGS');
    expect(body.outcome.retrievedAtUtc).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(body.sourceUrl).toMatch(/^https:\/\/services3\.arcgis\.com\//);
    expect((await getOutcome(db, id))?.dataSha256).toBe(PALISADES_SHA);

    // write-once evidence
    expect((await outcome(id)).status).toBe(409);
  });

  it('6. point 2 km outside → not triggered', async () => {
    const id = await seedProtection(out2km());
    const res = await outcome(id);
    expect(res.status).toBe(201);
    expect((await res.json()).outcome.triggered).toBe(false);
  });

  it('7. a fire that started before termStart does not trigger', async () => {
    const id = await seedProtection({ ...inside(), termStart: '2025-02-01T00:00:00Z' });
    const res = await outcome(id);
    expect(res.status).toBe(201);
    expect((await res.json()).outcome.triggered).toBe(false);
  });

  it('14. no data for the term or the place → no outcome, nothing moves', async () => {
    const before = await seedProtection({ ...inside(), termStart: '2023-07-01T00:00:00Z', termEnd: '2024-07-01T00:00:00Z' });
    const elsewhere = await seedProtection({ ...out2km(), lon: -85.54, lat: 10.59 });
    for (const id of [before, elsewhere]) {
      const res = await outcome(id);
      expect(res.status).toBe(422);
      expect((await res.json()).code).toBe('insufficient_data');
      expect(await getOutcome(db, id)).toBeUndefined();
      const report = await (await settle(id)).json();
      expect(report.shares.map((s: { result: string; reason: string }) => [s.result, s.reason])).toEqual([
        ['waiting', 'no_outcome'],
        ['waiting', 'no_outcome'],
      ]);
      for (const e of await listEscrows(db, id)) expect((await escrow.get(e.contractId)).status).toBe('funded');
    }
    expect(escrow.balances.size).toBe(0);
  });

  it('a running term with no trigger yet → no outcome', async () => {
    const id = await seedProtection(out2km());
    setNow(unix('2025-03-01T00:00:00Z'));
    const res = await outcome(id);
    // The fixture only covers fires discovered before it was retrieved; either way nothing is posted.
    expect([409, 422]).toContain(res.status);
    expect(await getOutcome(db, id)).toBeUndefined();
  });

  it('9. Tarrazú rain, 72 h ≥ 400.0 mm → triggered with observed 4,624 tenths', async () => {
    const id = await seedProtection({ templateId: 'rain.rolling_max', lon: -84.02, lat: 9.66, params: { windowHours: 72 }, threshold: 4000, ...PALISADES_TERM });
    const res = await outcome(id);
    expect(res.status).toBe(201);
    expect((await res.json()).outcome).toMatchObject({ triggered: true, observedValue: 4624 });
  });

  it('10. Nicoya quake, M ≥ 7.0 within 50 km in 2012 → triggered by usp000jrsw', async () => {
    const id = await seedProtection({
      templateId: 'quake.magnitude_radius', lon: -85.45, lat: 10.15, params: { radiusKm: 50 }, threshold: 70,
      termStart: '2012-01-01T00:00:00Z', termEnd: '2013-01-01T00:00:00Z',
    });
    const res = await outcome(id);
    expect(res.status).toBe(201);
    expect((await res.json()).outcome).toMatchObject({ triggered: true, observedValue: 76, evidenceRef: 'usp000jrsw' });
  });
});

describe('POST /api/ops/settlements and the arbiter (E1-S5)', () => {
  it('12. triggered: nothing moves during the window; after it the arbiter routes exactly filledLimit to the buyer', async () => {
    const id = await seedProtection(inside());
    const posted = unix('2026-11-21T12:00:00Z');
    setNow(posted);
    expect((await outcome(id)).status).toBe(201);

    // window open → nothing moves
    setNow(posted + WINDOW - 1);
    let report = await (await settle(id)).json();
    expect(report.shares.map((s: { reason: string }) => s.reason)).toEqual(['dispute_window', 'dispute_window']);
    expect(await listPendingArbiterActions(db)).toHaveLength(0);
    for (const e of await listEscrows(db, id)) expect((await escrow.get(e.contractId)).status).toBe('funded');

    // window closed → disputes opened with the evidence hash, payouts queued for the arbiter
    setNow(posted + WINDOW);
    report = await (await settle(id)).json();
    expect(report.shares.map((s: { result: string }) => s.result)).toEqual(['queued_for_arbiter', 'queued_for_arbiter']);
    for (const e of await listEscrows(db, id)) {
      expect(e.status).toBe('disputed');
      expect((await escrow.get(e.contractId)).evidenceRef).toBe(PALISADES_SHA);
    }
    // idempotent: running again queues nothing new
    report = await (await settle(id)).json();
    expect(report.shares.map((s: { result: string }) => s.result)).toEqual(['awaiting_arbiter', 'awaiting_arbiter']);
    const actions = await listPendingArbiterActions(db);
    expect(actions.map((a) => [a.purpose, a.distributions])).toEqual([
      ['payout', [{ to: BUYER, amount: 60_000n * USDC }]],
      ['payout', [{ to: BUYER, amount: 40_000n * USDC }]],
    ]);
    expect(escrow.balances.size).toBe(0);
    expect((await getProtection(db, id))?.status).toBe('active');

    // a signature from anyone but the arbiter is refused
    const first = actions[0]!.id.toString();
    const built = await prepareResolution(first);
    expect(built.ok).toBe(true);
    const forged = await submitResolution(first, built.tx!, InMemoryEscrow.sign(built.tx!, BUYER));
    expect(forged.ok).toBe(false);

    // the arbiter signs each one in their wallet (built at the moment of signing)
    for (const a of actions) {
      const tx = (await prepareResolution(a.id.toString())).tx!;
      expect(tx.signer).toBe(ARBITER);
      const res = await submitResolution(a.id.toString(), tx, InMemoryEscrow.sign(tx, ARBITER));
      expect(res.ok).toBe(true);
    }
    expect(escrow.balances.get(BUYER)).toBe(100_000n * USDC);
    expect(escrow.balances.get(BACKER_A)).toBeUndefined();
    expect(await listPendingArbiterActions(db)).toHaveLength(0);
    for (const e of await listEscrows(db, id)) expect(e.status).toBe('paid_to_buyer');
    expect((await getProtection(db, id))?.status).toBe('triggered');

    // E1-S6: the page shows status, escrows, payouts and evidence
    const view = (await loadProtectionView(db, escrow, id, WINDOW))!;
    const html = renderToStaticMarkup(createElement(ProtectionView, { view, now: posted + WINDOW }));
    for (const text of ['Transfer confirmed', 'Price set at auction', '100,000', '4.20 %', 'Paid to buyer', '2025-CALFD-000738', PALISADES_SHA, 'WFIGS Interagency Fire Perimeters', '60,000']) {
      expect(html).toContain(text);
    }
  });

  it('13. not triggered at term end: after the window each backer gets their share back, no arbiter needed', async () => {
    const id = await seedProtection(out2km());
    const posted = unix('2026-11-21T12:00:00Z');
    setNow(posted);
    expect((await outcome(id)).status).toBe(201);

    setNow(posted + 1);
    let report = await (await settle(id)).json();
    expect(report.shares.every((s: { result: string }) => s.result === 'waiting')).toBe(true);
    expect(escrow.balances.size).toBe(0);

    setNow(posted + WINDOW);
    report = await (await settle(id)).json();
    expect(report.shares.map((s: { result: string }) => s.result)).toEqual(['released_to_backer', 'released_to_backer']);
    expect(report.protectionStatus).toBe('expired');
    expect(escrow.balances.get(BACKER_A)).toBe(60_000n * USDC);
    expect(escrow.balances.get(BACKER_C)).toBe(40_000n * USDC);
    expect(escrow.balances.get(BUYER)).toBeUndefined();
    expect(await listPendingArbiterActions(db)).toHaveLength(0);
    expect((await getProtection(db, id))?.status).toBe('expired');

    report = await (await settle(id)).json();
    expect(report.shares.map((s: { result: string }) => s.result)).toEqual(['already_settled', 'already_settled']);
  });

  it('partially filled bid, triggered: the buyer gets the share and the unused capacity goes back to the backer', async () => {
    const id = await seedProtection(inside(), 10_000n * USDC);
    const posted = unix('2026-11-21T12:00:00Z');
    setNow(posted);
    expect((await outcome(id)).status).toBe(201);
    setNow(posted + WINDOW);
    const report = await (await settle(id)).json();
    expect(report.shares.map((s: { result: string }) => s.result)).toEqual(['queued_for_arbiter', 'queued_for_arbiter']);
    const actions = await listPendingArbiterActions(db);
    expect(actions[1]!.distributions).toEqual([
      { to: BUYER, amount: 40_000n * USDC },
      { to: BACKER_C, amount: 10_000n * USDC },
    ]);
    for (const a of actions) {
      const tx = (await prepareResolution(a.id.toString())).tx!;
      expect((await submitResolution(a.id.toString(), tx, InMemoryEscrow.sign(tx, ARBITER))).ok).toBe(true);
    }
    expect(escrow.balances.get(BUYER)).toBe(100_000n * USDC);
    expect(escrow.balances.get(BACKER_C)).toBe(10_000n * USDC);
    expect((await getProtection(db, id))?.status).toBe('triggered');
  });

  it('a payout signed through /api/arbiter/actions also marks the escrows paid and the protection triggered', async () => {
    process.env.ARBITER_ADDRESS = ARBITER;
    try {
      const id = await seedProtection(inside());
      const posted = unix('2026-11-21T12:00:00Z');
      setNow(posted);
      await outcome(id);
      setNow(posted + WINDOW);
      await settle(id);
      for (const a of await listPendingArbiterActions(db)) {
        const prepared = await prepareArbiterActionApi(db, escrow, a.id);
        expect(prepared.status).toBe(200);
        const tx = (prepared.body as { tx: Parameters<typeof InMemoryEscrow.sign>[0] }).tx;
        const res = await confirmArbiterActionApi(db, escrow, a.id, { tx, signedXdr: InMemoryEscrow.sign(tx, ARBITER) });
        expect(res.status).toBe(200);
      }
      for (const e of await listEscrows(db, id)) expect(e.status).toBe('paid_to_buyer');
      expect((await getProtection(db, id))?.status).toBe('triggered');
    } finally {
      delete process.env.ARBITER_ADDRESS;
    }
  });

  it('the in-memory signature stand-in needs the resolver token', async () => {
    const id = await seedProtection(inside());
    const posted = unix('2026-11-21T12:00:00Z');
    setNow(posted);
    await outcome(id);
    setNow(posted + WINDOW);
    await settle(id);
    const [a] = await listPendingArbiterActions(db);
    expect((await simulateSignature(a!.id.toString(), 'nope')).ok).toBe(false);
    expect((await simulateSignature(a!.id.toString(), TOKEN)).ok).toBe(true);
    expect(escrow.balances.get(BUYER)).toBe(60_000n * USDC);
  });
});
