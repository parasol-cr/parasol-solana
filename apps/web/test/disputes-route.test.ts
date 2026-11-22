// Challenges to a posted outcome (E4-S4, SPEC §7): anyone files counter-evidence during the dispute window,
// it shows on the protection page, settlement waits for the arbiter's decision, and a closed window is a 400.
import type { PGlite } from '@electric-sql/pglite';
import { InMemoryEscrow } from '@parasol/core';
import {
  createBid,
  createEscrow,
  createProtection,
  createRequest,
  getProtection,
  listDisputes,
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
import { POST as decide } from '../app/api/ops/disputes/route';
import { POST as postOutcome } from '../app/api/ops/outcomes/route';
import { POST as postSettlement } from '../app/api/ops/settlements/route';
import { GET as listRoute, POST as disputeRoute } from '../app/api/protections/[id]/disputes/route';
import { ProtectionView } from '../app/protections/[id]/ProtectionView';
import { setDbForTests } from '../lib/db';
import { setEscrowForTests } from '../lib/escrow';
import { loadProtectionView } from '../lib/protection-view';

const USDC = 1_000_000n;
const TOKEN = 'test-resolver-token';
const ARBITER = `G${'R'.repeat(55)}`;
const BUYER = `G${'B'.repeat(55)}`;
const BACKER_A = `G${'A'.repeat(55)}`;
const BACKER_C = `G${'C'.repeat(55)}`;
const WINDOW = 600;
const SHA = 'ab'.repeat(32);

const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);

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
  await client.exec('truncate table disputes, arbiter_actions, outcomes, shares, clearing_results, escrows, protections, bids, requests restart identity cascade');
  escrow = new InMemoryEscrow(0, ARBITER);
  setEscrowForTests(escrow);
});

afterEach(() => {
  vi.useRealTimers();
});

function setNow(unixSeconds: number) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(unixSeconds * 1000);
}

/** A cleared Palisades protection (point inside the 2025 perimeter) with two funded share escrows. */
async function seedProtection(): Promise<bigint> {
  const termStart = unix('2024-07-01T00:00:00Z');
  const termEnd = unix('2025-07-01T00:00:00Z');
  const req = await createRequest(db, {
    buyer: BUYER,
    templateId: 'wildfire.perimeter',
    templateVersion: 1,
    latMicro: 34_045_000,
    lonMicro: -118_535_000,
    params: { radiusM: 100, minAcres: 100, minIgnitionDistanceM: 2000 },
    limit: 100n * USDC,
    minFill: 100n * USDC,
    maxRateBps: 500,
    termStart,
    termEnd,
    auctionEnd: termStart - 14 * 86_400,
    depositEscrowId: null,
    exposure: { kind: 'home', declaredValue: 450n * USDC },
  });
  await updateRequestStatus(db, req.id, 'cleared');
  const shares = [];
  for (const [backer, amount] of [[BACKER_A, 60n * USDC], [BACKER_C, 40n * USDC]] as const) {
    const bid = await createBid(db, { requestId: req.id, backer, capacity: amount, rateBps: 300, placedAt: termStart - 20 * 86_400 });
    const id = await escrow.create({ engagementId: `bid:${bid.id}`, kind: 'bid', receiver: backer, amount, title: `bid ${bid.id}` });
    const tx = await escrow.prepareFund(id, backer, amount);
    await escrow.submitSigned(tx, InMemoryEscrow.sign(tx, backer));
    await createEscrow(db, { contractId: id, kind: 'bid', requestId: req.id, bidId: bid.id, funder: backer, buyer: BUYER, resolver: 'resolver', platform: 'platform', amount });
    await updateEscrow(db, id, { funded: amount, status: 'funded' });
    shares.push({ backer, bidId: bid.id, amount });
  }
  await createProtection(db, { requestId: req.id, filledLimit: 100n * USDC, clearingRateBps: 300, price: 3n * USDC, shares });
  return req.id;
}

const post = (handler: (r: Request, ctx: never) => Promise<Response>, path: string, body: unknown, token: string | null, ctx?: unknown) =>
  handler(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    }),
    ctx as never,
  );
const ctxFor = (id: bigint) => ({ params: Promise.resolve({ id: id.toString() }) });
const challenge = (id: bigint, body: unknown) => post(disputeRoute, `/api/protections/${id}/disputes`, body, null, ctxFor(id));
const settle = async (id: bigint) => (await post(postSettlement, '/api/ops/settlements', { requestId: id.toString() }, TOKEN)).json();
const decision = (id: bigint, d: string, token: string | null = TOKEN) => post(decide, '/api/ops/disputes', { requestId: id.toString(), decision: d }, token);
const results = (report: { shares: { result: string; reason?: string }[] }) => report.shares.map((s) => s.reason ?? s.result);

async function postTriggeredOutcome(id: bigint, at: number) {
  setNow(at);
  const res = await post(postOutcome, '/api/ops/outcomes', { requestId: id.toString() }, TOKEN);
  expect(res.status).toBe(201);
  expect((await res.json()).outcome.triggered).toBe(true);
}

describe('POST /api/protections/:id/disputes (E4-S4)', () => {
  it('rejects a challenge before any outcome is posted', async () => {
    const id = await seedProtection();
    const res = await challenge(id, { text: 'The perimeter data is wrong here.', url: 'https://example.org/report' });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('no_outcome');
  });

  it('stores counter-evidence during the window, shows it, and settlement waits for the arbiter', async () => {
    const id = await seedProtection();
    const posted = unix('2026-11-21T12:00:00Z');
    await postTriggeredOutcome(id, posted);

    setNow(posted + 60);
    // text alone is not enough: a URL or a file hash is required
    expect((await challenge(id, { text: 'The perimeter data is wrong here.' })).status).toBe(400);
    expect((await challenge(id, { text: 'short', url: 'https://example.org' })).status).toBe(400);
    expect((await challenge(id, { text: 'The perimeter data is wrong here.', url: 'javascript:alert(1)' })).status).toBe(400);
    expect((await challenge(id, { text: 'The perimeter data is wrong here.', fileSha256: 'xyz' })).status).toBe(400);

    const res = await challenge(id, { text: 'The fire was set by the buyer: see the arson report.', url: 'https://example.org/arson', fileSha256: SHA.toUpperCase(), from: BACKER_A });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.dispute).toMatchObject({ status: 'open', url: 'https://example.org/arson', fileSha256: SHA, submittedBy: BACKER_A, submittedAt: posted + 60 });
    expect(body.disputeWindowEndsAt).toBe(posted + WINDOW);
    expect((await getProtection(db, id))?.status).toBe('disputed');

    const listed = await (await listRoute(new Request(`http://localhost/api/protections/${id}/disputes`), ctxFor(id))).json();
    expect(listed.disputes).toHaveLength(1);

    const view = await loadProtectionView(db, escrow, id, WINDOW);
    const html = renderToStaticMarkup(createElement(ProtectionView, { view: view!, now: posted + 60 }));
    expect(html).toContain('the arson report');
    expect(html).toContain(SHA);
    expect(html).toContain('settlement waits for the arbiter');

    // after the window: nothing moves while the challenge is open
    setNow(posted + WINDOW + 1);
    expect(results(await settle(id))).toEqual(['challenged', 'challenged']);
    expect(await listPendingArbiterActions(db)).toHaveLength(0);
    for (const e of await listEscrows(db, id)) expect((await escrow.get(e.contractId)).status).toBe('funded');

    // the arbiter's decision is an ops action
    expect((await decision(id, 'outcome_stands', null)).status).toBe(401);
    expect((await decision(id, 'maybe')).status).toBe(400);
    const decided = await decision(id, 'outcome_stands');
    expect(decided.status).toBe(200);
    expect((await listDisputes(db, id)).map((d) => [d.status, d.resolvedAt])).toEqual([['dismissed', posted + WINDOW + 1]]);
    expect((await getProtection(db, id))?.status).toBe('active');
    expect((await decision(id, 'outcome_stands')).status).toBe(409);

    // the outcome stands: payouts go to the arbiter as usual
    expect(results(await settle(id))).toEqual(['queued_for_arbiter', 'queued_for_arbiter']);
  });

  it('returns 400 once the window has closed', async () => {
    const id = await seedProtection();
    const posted = unix('2026-11-21T12:00:00Z');
    await postTriggeredOutcome(id, posted);
    setNow(posted + WINDOW);
    const res = await challenge(id, { text: 'The perimeter data is wrong here.', url: 'https://example.org/report' });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('window_closed');
    expect(await listDisputes(db, id)).toHaveLength(0);
  });

  it('an upheld challenge overturns the outcome: the escrows go back to the backers at term end', async () => {
    const id = await seedProtection();
    const posted = unix('2025-01-20T00:00:00Z');
    await postTriggeredOutcome(id, posted);
    setNow(posted + 10);
    expect((await challenge(id, { text: 'The fire was set by the buyer: see the arson report.', url: 'https://example.org/arson' })).status).toBe(201);
    setNow(posted + WINDOW);
    expect((await decision(id, 'outcome_overturned')).status).toBe(200);

    // not triggered now, and the term is still running
    expect(results(await settle(id))).toEqual(['term_running', 'term_running']);
    setNow(unix('2025-07-01T00:00:00Z'));
    expect(results(await settle(id))).toEqual(['released_to_backer', 'released_to_backer']);
    expect(await listPendingArbiterActions(db)).toHaveLength(0);
    expect((await getProtection(db, id))?.status).toBe('expired');
  });
});
