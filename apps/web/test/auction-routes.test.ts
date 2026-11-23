// Integration tests for the buyer deposit, bids and clearing routes on PGlite + InMemoryEscrow
// (E1-S2, E1-S3, D19, D21, D22; SPEC §11 tests 1–5 and 13 through the API).
import type { PGlite } from '@electric-sql/pglite';
import { InMemoryEscrow, type UnsignedTx } from '@parasol/core';
import { canonicalJson, getEscrowByBid, getRequest, listEscrows, sha256Hex, type Db } from '@parasol/db';
import { openPgliteDb } from '@parasol/db/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as listArbiter } from '../app/api/arbiter/actions/route';
import { POST as confirmArbiter } from '../app/api/arbiter/actions/[id]/confirm/route';
import { POST as prepareArbiter } from '../app/api/arbiter/actions/[id]/prepare/route';
import { POST as createRequestRoute } from '../app/api/requests/route';
import { GET as detailRoute } from '../app/api/requests/[id]/route';
import { POST as bidsRoute } from '../app/api/requests/[id]/bids/route';
import { POST as confirmBidRoute } from '../app/api/requests/[id]/bids/[bidId]/confirm/route';
import { POST as fundBidRoute } from '../app/api/requests/[id]/bids/[bidId]/fund/route';
import { DELETE as withdrawRoute } from '../app/api/requests/[id]/bids/[bidId]/route';
import { POST as cancelRoute } from '../app/api/requests/[id]/cancel/route';
import { POST as clearRoute } from '../app/api/requests/[id]/clear/route';
import { GET as clearingRoute } from '../app/api/requests/[id]/clearing/route';
import { POST as depositRoute } from '../app/api/requests/[id]/deposit/route';
import { POST as confirmDepositRoute } from '../app/api/requests/[id]/deposit/confirm/route';
import { setDbForTests } from '../lib/db';
import { setEscrowForTests } from '../lib/escrow';
import { SESSION_COOKIE, sessionToken } from '../lib/wallet-session';

const DAY = 86_400;
const USDC = 1_000_000n;
const addr = (c: string) => `G${c.repeat(55)}`;
const BUYER = addr('B');
const [A, B, C, D] = [addr('C'), addr('D'), addr('E'), addr('F')];
const PLATFORM = 'platform';
const ARBITER = 'arbiter';

let db: Db;
let client: PGlite;
let escrow: InMemoryEscrow;
let clock: number; // unix seconds seen by the routes

beforeAll(async () => {
  ({ db, client } = await openPgliteDb());
  setDbForTests(db);
}, 60_000);

afterAll(async () => {
  setDbForTests(undefined);
  await client.close();
});

beforeEach(async () => {
  await client.exec(
    'truncate table arbiter_actions, outcomes, shares, clearing_results, escrows, protections, bids, requests restart identity cascade',
  );
  escrow = new InMemoryEscrow(0, ARBITER);
  setEscrowForTests(escrow);
  clock = Math.floor(Date.now() / 1000);
  vi.spyOn(Date, 'now').mockImplementation(() => clock * 1000);
});

afterEach(() => {
  vi.restoreAllMocks();
  setEscrowForTests(undefined);
});

// ---------- HTTP helpers ----------

const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const req = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, init);
const p = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });

async function call(res: Promise<Response>) {
  const r = await res;
  return { status: r.status, body: await r.json() };
}

let auctionEnd = 0;

async function createRequest(limitUsdc: bigint, minFillUsdc?: bigint): Promise<string> {
  auctionEnd = clock + 3 * DAY;
  const termStart = auctionEnd + 14 * DAY;
  const res = await call(
    createRequestRoute(
      req(
        '/api/requests',
        json({
          buyer: BUYER,
          templateId: 'wildfire.perimeter',
          lat: '34.052235',
          lon: '-118.5',
          limit: (limitUsdc * USDC).toString(),
          ...(minFillUsdc !== undefined ? { minFill: (minFillUsdc * USDC).toString() } : {}),
          maxRateBps: 500,
          auctionEnd,
          termStart,
          termEnd: termStart + 365 * DAY,
          exposure: { kind: 'home', declaredValue: (450_000n * USDC).toString() },
          exposed: true,
        }),
      ),
    ),
  );
  expect(res.status).toBe(201);
  return res.body.request.id as string;
}

const sign = (tx: UnsignedTx, signer = tx.signer) => InMemoryEscrow.sign(tx, signer);

async function fundDeposit(id: string) {
  const prep = await call(depositRoute(req(`/api/requests/${id}/deposit`, json({ from: BUYER })), p({ id })));
  expect(prep.status).toBe(200);
  const conf = await call(confirmDepositRoute(req(`/api/requests/${id}/deposit/confirm`, json({ tx: prep.body.tx, signedXdr: sign(prep.body.tx) })), p({ id })));
  expect(conf.status).toBe(200);
  return conf.body;
}

async function placeBid(id: string, backer: string, capacityUsdc: bigint, rateBps: number) {
  return call(bidsRoute(req(`/api/requests/${id}/bids`, json({ backer, capacity: (capacityUsdc * USDC).toString(), rateBps })), p({ id })));
}

async function confirmBid(id: string, bidId: string, tx: UnsignedTx, signedXdr = sign(tx)) {
  return call(confirmBidRoute(req(`/api/requests/${id}/bids/${bidId}/confirm`, json({ tx, signedXdr })), p({ id, bidId })));
}

async function bid(id: string, backer: string, capacityUsdc: bigint, rateBps: number): Promise<string> {
  const placed = await placeBid(id, backer, capacityUsdc, rateBps);
  expect(placed.status).toBe(201);
  const conf = await confirmBid(id, placed.body.bid.id, placed.body.tx);
  expect(conf.status).toBe(200);
  clock += 1; // distinct placedAt for the next bid
  return placed.body.bid.id as string;
}

const clearIt = (id: string) => call(clearRoute(req(`/api/requests/${id}/clear`, { method: 'POST' }), p({ id })));
const detail = (id: string) => call(detailRoute(req(`/api/requests/${id}`), p({ id })));

/** Signs every pending arbiter action as the arbiter would in their wallet on /ops/arbiter. */
async function arbiterSignsAll() {
  const list = await call(listArbiter(req('/api/arbiter/actions?status=pending')));
  for (const a of list.body.actions as { id: string }[]) {
    const prep = await call(prepareArbiter(req(`/api/arbiter/actions/${a.id}/prepare`, { method: 'POST' }), p({ id: a.id })));
    expect(prep.status).toBe(200);
    const conf = await call(confirmArbiter(req(`/api/arbiter/actions/${a.id}/confirm`, json({ tx: prep.body.tx, signedXdr: sign(prep.body.tx, ARBITER) })), p({ id: a.id })));
    expect(conf.status).toBe(200);
  }
  return list.body.actions as { id: string; purpose: string; distributions: { to: string; amount: string }[] }[];
}

const bal = (who: string) => escrow.balances.get(who) ?? 0n;

/** SPEC §11 test 1 book: (40k @ 300), (50k @ 350), (30k @ 420), (20k @ 500). */
async function test1Book(id: string) {
  const bA = await bid(id, A, 40_000n, 300);
  const bB = await bid(id, B, 50_000n, 350);
  const bC = await bid(id, C, 30_000n, 420);
  const bD = await bid(id, D, 20_000n, 500);
  return { bA, bB, bC, bD };
}

// ---------- deposit (D21) ----------

describe('buyer deposit (D21)', () => {
  it('creates the deposit escrow for maxPriceDeposit with the buyer as receiver, and stores its id', async () => {
    const id = await createRequest(100_000n);
    const prep = await call(depositRoute(req(`/api/requests/${id}/deposit`, json({ from: BUYER })), p({ id })));
    expect(prep.status).toBe(200);
    // 100,000 USDC × 500 bps × 365 days / year = 5,000 USDC
    expect(prep.body.deposit).toMatchObject({ amount: (5_000n * USDC).toString(), status: 'created' });
    expect(prep.body.tx).toMatchObject({ action: 'fund', signer: BUYER });
    const state = await escrow.get(prep.body.tx.escrowId);
    expect(state).toMatchObject({ kind: 'deposit', receiver: BUYER, amount: 5_000n * USDC });
    expect((await getRequest(db, BigInt(id)))?.depositEscrowId).toBe(prep.body.tx.escrowId);

    // A second prepare reuses the same escrow and builds a fresh transaction.
    const again = await call(depositRoute(req(`/api/requests/${id}/deposit`, json({ from: BUYER })), p({ id })));
    expect(again.body.tx.escrowId).toBe(prep.body.tx.escrowId);
    expect(again.body.tx.xdr).not.toBe(prep.body.tx.xdr);

    const conf = await call(confirmDepositRoute(req(`/api/requests/${id}/deposit/confirm`, json({ tx: again.body.tx, signedXdr: sign(again.body.tx) })), p({ id })));
    expect(conf.status).toBe(200);
    expect(conf.body.deposit).toMatchObject({ status: 'funded', funded: (5_000n * USDC).toString() });
    expect((await detail(id)).body.deposit.escrow.status).toBe('funded');
  });

  it('refuses another wallet and a transaction signed by someone else', async () => {
    const id = await createRequest(100_000n);
    expect((await call(depositRoute(req(`/api/requests/${id}/deposit`, json({ from: A })), p({ id })))).status).toBe(400);
    const prep = await call(depositRoute(req(`/api/requests/${id}/deposit`, json({ from: BUYER })), p({ id })));
    const forged = await call(confirmDepositRoute(req(`/api/requests/${id}/deposit/confirm`, json({ tx: prep.body.tx, signedXdr: sign(prep.body.tx, A) })), p({ id })));
    expect(forged.status).toBe(400);
    expect((await escrow.get(prep.body.tx.escrowId)).status).toBe('created');
  });
});

// ---------- bids (E1-S2) ----------

describe('POST /api/requests/:id/bids (E1-S2)', () => {
  it('creates one escrow per bid for the full capacity and lists it in the book once funded', async () => {
    const id = await createRequest(100_000n);
    await fundDeposit(id);
    const placed = await placeBid(id, A, 40_000n, 300);
    expect(placed.status).toBe(201);
    expect(placed.body.tx).toMatchObject({ action: 'fund', signer: A });
    expect(await escrow.get(placed.body.tx.escrowId)).toMatchObject({ kind: 'bid', receiver: A, amount: 40_000n * USDC, status: 'created' });

    // Not funded yet: not in the book.
    expect((await detail(id)).body.bids).toEqual([]);

    // Fresh transaction at signing time, then confirm.
    const fresh = await call(fundBidRoute(req(`/api/requests/${id}/bids/${placed.body.bid.id}/fund`, { method: 'POST' }), p({ id, bidId: placed.body.bid.id })));
    expect(fresh.status).toBe(200);
    const conf = await confirmBid(id, placed.body.bid.id, fresh.body.tx);
    expect(conf.status).toBe(200);
    expect(conf.body.escrow).toMatchObject({ status: 'funded', funded: (40_000n * USDC).toString() });
    expect((await getEscrowByBid(db, BigInt(placed.body.bid.id)))?.status).toBe('funded');

    const d = await detail(id);
    expect(d.body.bids).toEqual([
      { id: placed.body.bid.id, backer: `${A.slice(0, 4)}…${A.slice(-4)}`, capacity: (40_000n * USDC).toString(), rateBps: 300, placedAt: clock },
    ]);
    expect(d.body.exposureBadge).toBe('Exposure declared, not verified');

    // Confirming twice is refused.
    expect((await confirmBid(id, placed.body.bid.id, fresh.body.tx)).status).toBe(409);
  });

  it('SPEC test 5: a rate above maxRateBps or a bid after auctionEnd gets 400 and no transaction', async () => {
    const id = await createRequest(100_000n);
    await fundDeposit(id);
    const high = await placeBid(id, A, 10_000n, 501);
    expect(high.status).toBe(400);
    expect(high.body.error).toMatch(/maximum of 5 % a year/);
    expect(high.body.tx).toBeUndefined();

    clock = auctionEnd + 1;
    const late = await placeBid(id, A, 10_000n, 300);
    expect(late.status).toBe(400);
    expect(late.body.error).toMatch(/auction has ended/);
    expect(late.body.tx).toBeUndefined();
    expect(await listEscrows(db, BigInt(id))).toHaveLength(1); // only the deposit
  });

  it('refuses bids before the deposit is funded, from the buyer, with zero capacity, or signed by another wallet', async () => {
    const id = await createRequest(100_000n);
    expect((await placeBid(id, A, 10_000n, 300)).body.error).toMatch(/deposit is funded/);
    await fundDeposit(id);
    expect((await placeBid(id, BUYER, 10_000n, 300)).status).toBe(400);
    expect((await placeBid(id, A, 0n, 300)).status).toBe(400);
    const placed = await placeBid(id, A, 10_000n, 300);
    expect((await confirmBid(id, placed.body.bid.id, placed.body.tx, sign(placed.body.tx, B))).status).toBe(400);
    // A transaction for another escrow is refused before anything is submitted.
    const other = await placeBid(id, B, 10_000n, 300);
    expect((await confirmBid(id, placed.body.bid.id, other.body.tx)).status).toBe(400);
  });

  it('refuses to confirm a funding after the auction ended', async () => {
    const id = await createRequest(100_000n);
    await fundDeposit(id);
    const placed = await placeBid(id, A, 10_000n, 300);
    clock = auctionEnd + 1;
    expect((await confirmBid(id, placed.body.bid.id, placed.body.tx)).status).toBe(400);
    expect((await escrow.get(placed.body.tx.escrowId)).status).toBe('created');
  });
});

// ---------- clearing (E1-S3) ----------

describe('POST /api/requests/:id/clear (E1-S3)', () => {
  it('refuses before auctionEnd', async () => {
    const id = await createRequest(100_000n);
    await fundDeposit(id);
    const res = await clearIt(id);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/still running/);
  });

  it('SPEC tests 1 and 4: clears at 420 bps, price 4,200 USDC, splits the deposit and releases the losing bid', async () => {
    const id = await createRequest(100_000n);
    await fundDeposit(id);
    const { bA, bB, bC, bD } = await test1Book(id);
    // An unfunded bid never enters clearing.
    expect((await placeBid(id, addr('G'), 90_000n, 100)).status).toBe(201);

    clock = auctionEnd;
    const res = await clearIt(id);
    expect(res.status).toBe(201);
    const result = res.body.clearing.result;
    expect(result).toMatchObject({
      status: 'cleared',
      filledLimit: (100_000n * USDC).toString(),
      clearingRateBps: 420,
      price: (4_200n * USDC).toString(),
      shares: [
        { backer: A, bidId: bA, amount: (40_000n * USDC).toString() },
        { backer: B, bidId: bB, amount: (50_000n * USDC).toString() },
        { backer: C, bidId: bC, amount: (10_000n * USDC).toString() },
      ],
    });
    expect(res.body.clearing.inputs.bids).toHaveLength(4);
    // D21 split: fee 5 % of 4,200 = 210; 3,990 pro rata 40/50/10; excess 5,000 − 4,200 = 800.
    expect(result.depositSplit).toEqual([
      { to: PLATFORM, amount: (210n * USDC).toString() },
      { to: A, amount: (1_596n * USDC).toString() },
      { to: B, amount: (1_995n * USDC).toString() },
      { to: C, amount: (399n * USDC).toString() },
      { to: BUYER, amount: (800n * USDC).toString() },
    ]);

    // Not accepted → released to its backer by the resolver (no arbiter needed).
    expect(bal(D)).toBe(20_000n * USDC);
    const dEscrow = await getEscrowByBid(db, BigInt(bD));
    expect(dEscrow?.status).toBe('released');
    // Partially filled bid stays whole until settlement; fully accepted bids stay funded.
    expect((await getEscrowByBid(db, BigInt(bC)))?.status).toBe('funded');
    expect((await getEscrowByBid(db, BigInt(bA)))?.status).toBe('funded');

    // Deposit: dispute opened, one pending arbiter action with the split.
    const d = await detail(id);
    expect(d.body.request.status).toBe('cleared');
    expect(d.body.deposit.escrow.status).toBe('disputed');
    expect(d.body.protection).toMatchObject({ filledLimit: (100_000n * USDC).toString(), clearingRateBps: 420, status: 'active' });
    expect(d.body.arbiterActions).toMatchObject([{ purpose: 'deposit_split', status: 'pending' }]);
    expect(bal(PLATFORM)).toBe(0n);

    const signed = await arbiterSignsAll();
    expect(signed).toHaveLength(1);
    expect(bal(PLATFORM)).toBe(210n * USDC);
    expect(bal(A)).toBe(1_596n * USDC);
    expect(bal(B)).toBe(1_995n * USDC);
    expect(bal(C)).toBe(399n * USDC);
    expect(bal(BUYER)).toBe(800n * USDC);
    expect((await detail(id)).body.deposit.escrow.status).toBe('resolved');
  });

  it('publishes canonical inputs + result with a SHA-256 anyone can recompute', async () => {
    const id = await createRequest(100_000n);
    await fundDeposit(id);
    await test1Book(id);
    clock = auctionEnd;
    await clearIt(id);
    const pub = await call(clearingRoute(req(`/api/requests/${id}/clearing`), p({ id })));
    expect(pub.status).toBe(200);
    expect(pub.body.sha256).toBe(sha256Hex(canonicalJson({ inputs: pub.body.inputs, result: pub.body.result })));
    expect(pub.body.inputs).toMatchObject({ feeBps: 500, platform: PLATFORM, deposit: (5_000n * USDC).toString(), buyer: BUYER });
  });

  it('is idempotent: a second call returns the stored result and moves nothing again', async () => {
    const id = await createRequest(100_000n);
    await fundDeposit(id);
    await test1Book(id);
    clock = auctionEnd;
    const first = await clearIt(id);
    clock += 3600;
    const second = await clearIt(id);
    expect(second.status).toBe(200);
    expect(second.body.clearing).toEqual(first.body.clearing);
    expect(second.body.settlement.every((s: { ok: boolean }) => s.ok)).toBe(true);
    expect(bal(D)).toBe(20_000n * USDC);
    const list = await call(listArbiter(req('/api/arbiter/actions')));
    expect(list.body.actions).toHaveLength(1);
    await arbiterSignsAll();
    const third = await clearIt(id);
    expect(third.body.clearing.sha256).toBe(first.body.clearing.sha256);
    expect(bal(PLATFORM)).toBe(210n * USDC);
  });

  it('SPEC test 2: below minFill → unfilled, every bid escrow and the deposit go back', async () => {
    const id = await createRequest(200_000n, 150_000n);
    await fundDeposit(id);
    const { bA } = await test1Book(id);
    clock = auctionEnd;
    const res = await clearIt(id);
    expect(res.body.clearing.result.status).toBe('unfilled');
    expect(bal(A)).toBe(40_000n * USDC);
    expect(bal(B)).toBe(50_000n * USDC);
    expect(bal(C)).toBe(30_000n * USDC);
    expect(bal(D)).toBe(20_000n * USDC);
    expect(bal(BUYER)).toBe(10_000n * USDC); // 200,000 × 5 % deposit
    const d = await detail(id);
    expect(d.body.request.status).toBe('unfilled');
    expect(d.body.protection).toBeNull();
    expect(d.body.arbiterActions).toEqual([]);
    expect((await getEscrowByBid(db, BigInt(bA)))?.status).toBe('released');
  });

  it('unfilled with no bids at all refunds the deposit', async () => {
    const id = await createRequest(100_000n);
    await fundDeposit(id);
    clock = auctionEnd;
    expect((await clearIt(id)).body.clearing.result.status).toBe('unfilled');
    expect(bal(BUYER)).toBe(5_000n * USDC);
  });

  it('partial fill: clears below the limit when minFill allows it', async () => {
    const id = await createRequest(100_000n, 50_000n);
    await fundDeposit(id);
    await bid(id, A, 30_000n, 300);
    await bid(id, B, 30_000n, 400);
    clock = auctionEnd;
    const res = await clearIt(id);
    // 60,000 at 400 bps for a year = 2,400; fee 120; 2,280 split 50/50; excess 5,000 − 2,400 = 2,600.
    expect(res.body.clearing.result).toMatchObject({ status: 'cleared', filledLimit: (60_000n * USDC).toString(), clearingRateBps: 400, price: (2_400n * USDC).toString() });
    await arbiterSignsAll();
    expect(bal(PLATFORM)).toBe(120n * USDC);
    expect(bal(A)).toBe(1_140n * USDC);
    expect(bal(B)).toBe(1_140n * USDC);
    expect(bal(BUYER)).toBe(2_600n * USDC);
  });

  it('SPEC test 3: at the same rate the earlier bid is filled first', async () => {
    const id = await createRequest(50_000n);
    await fundDeposit(id);
    const first = await bid(id, A, 40_000n, 300);
    const later = await bid(id, B, 40_000n, 300);
    clock = auctionEnd;
    const res = await clearIt(id);
    expect(res.body.clearing.result.shares).toEqual([
      { backer: A, bidId: first, amount: (40_000n * USDC).toString() },
      { backer: B, bidId: later, amount: (10_000n * USDC).toString() },
    ]);
  });

  it('SPEC test 13: not triggered at termEnd, backers get their shares back and the money adds up to the unit', async () => {
    const id = await createRequest(100_000n);
    await fundDeposit(id);
    const bids = await test1Book(id);
    clock = auctionEnd;
    await clearIt(id);
    await arbiterSignsAll();
    // Term ends with no trigger: settlement (E1-S5) releases every accepted escrow to its backer.
    for (const bidId of [bids.bA, bids.bB, bids.bC]) {
      const e = await getEscrowByBid(db, BigInt(bidId));
      await escrow.releaseToReceiver(e!.contractId, 'not-triggered');
    }
    expect(bal(A)).toBe(40_000n * USDC + 1_596n * USDC);
    expect(bal(B)).toBe(50_000n * USDC + 1_995n * USDC);
    expect(bal(C)).toBe(30_000n * USDC + 399n * USDC);
    expect(bal(D)).toBe(20_000n * USDC);
    const paidIn = 5_000n * USDC + 140_000n * USDC;
    const paidOut = [...escrow.balances.values()].reduce((a, b) => a + b, 0n);
    expect(paidOut).toBe(paidIn);
    // Price minus fee went to backers pro rata at clearing.
    expect(bal(A) + bal(B) + bal(C) + bal(D) - 140_000n * USDC).toBe(4_200n * USDC - 210n * USDC);
  });
});

describe('arbiter actions', () => {
  it('refuse a resolution signed by anyone but the arbiter, and a second confirm', async () => {
    const id = await createRequest(100_000n);
    await fundDeposit(id);
    await bid(id, A, 100_000n, 300);
    clock = auctionEnd;
    await clearIt(id);
    const list = await call(listArbiter(req('/api/arbiter/actions?status=pending')));
    const a = list.body.actions[0] as { id: string };
    const prep = await call(prepareArbiter(req(`/api/arbiter/actions/${a.id}/prepare`, { method: 'POST' }), p({ id: a.id })));
    const wrong = await call(confirmArbiter(req(`/api/arbiter/actions/${a.id}/confirm`, json({ tx: prep.body.tx, signedXdr: sign(prep.body.tx, A) })), p({ id: a.id })));
    expect(wrong.status).toBe(400);
    const ok = await call(confirmArbiter(req(`/api/arbiter/actions/${a.id}/confirm`, json({ tx: prep.body.tx, signedXdr: sign(prep.body.tx, ARBITER) })), p({ id: a.id })));
    expect(ok.status).toBe(200);
    expect(ok.body.action).toMatchObject({ status: 'submitted' });
    expect((await call(prepareArbiter(req(`/api/arbiter/actions/${a.id}/prepare`, { method: 'POST' }), p({ id: a.id })))).status).toBe(409);
    expect((await call(listArbiter(req('/api/arbiter/actions?status=bogus')))).status).toBe(400);
  });
});

// ---------- withdraw a bid (E3-S1) and cancel a request (E3-S2) ----------

const withdraw = (id: string, bidId: string, headers: Record<string, string> = {}) =>
  call(withdrawRoute(req(`/api/requests/${id}/bids/${bidId}`, { method: 'DELETE', headers }), p({ id, bidId })));
const cancel = (id: string, headers: Record<string, string> = {}) =>
  call(cancelRoute(req(`/api/requests/${id}/cancel`, { method: 'POST', headers }), p({ id })));

/** A real escrow adapter (wallet login applies) with `who` signed in; the port stays in memory for the test. */
function signedInAs(who: string): Record<string, string> {
  process.env.ESCROW_ADAPTER = 'trustless-work';
  process.env.SESSION_SECRET = 'x'.repeat(40);
  return { cookie: `${SESSION_COOKIE}=${sessionToken(who, clock)}` };
}

describe('wallet-gated lifecycle', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  describe('DELETE /api/requests/:id/bids/:bidId (E3-S1)', () => {
    it('before auctionEnd: releases the escrow to the backer and the bid leaves the book and clearing', async () => {
      const id = await createRequest(100_000n, 10_000n);
      await fundDeposit(id);
      const bA = await bid(id, A, 40_000n, 300);
      const bB = await bid(id, B, 50_000n, 350);
      const res = await withdraw(id, bA);
      expect(res.status).toBe(200);
      expect(res.body.bid).toEqual({ id: bA, withdrawn: true });
      expect(res.body.escrow.status).toBe('released');
      expect(res.body.txHash).toEqual(expect.any(String));
      expect(bal(A)).toBe(40_000n * USDC);
      const contractId = (await getEscrowByBid(db, BigInt(bA)))!.contractId;
      expect((await escrow.get(contractId)).payouts).toEqual([{ to: A, amount: 40_000n * USDC }]);
      expect((await detail(id)).body.bids.map((b: { id: string }) => b.id)).toEqual([bB]);
      expect((await withdraw(id, bA)).status).toBe(409);

      clock = auctionEnd;
      const cleared = await clearIt(id);
      expect(cleared.body.clearing.inputs.bids.map((b: { id: string }) => b.id)).toEqual([bB]);
      expect(cleared.body.clearing.result).toMatchObject({ status: 'cleared', clearingRateBps: 350 });
      expect(bal(A)).toBe(40_000n * USDC); // nothing moved twice
    });

    it('at or after auctionEnd: 400 and the escrow stays funded', async () => {
      const id = await createRequest(100_000n);
      await fundDeposit(id);
      const bA = await bid(id, A, 40_000n, 300);
      clock = auctionEnd;
      const res = await withdraw(id, bA);
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/auction has ended/);
      expect((await getEscrowByBid(db, BigInt(bA)))?.status).toBe('funded');
      expect(bal(A)).toBe(0n);
    });

    it('404 for a bid of another request; 400 for a bid never funded', async () => {
      const id = await createRequest(100_000n);
      await fundDeposit(id);
      const other = await createRequest(100_000n);
      await fundDeposit(other);
      const bA = await bid(id, A, 40_000n, 300);
      expect((await withdraw(other, bA)).status).toBe(404);
      const placed = await placeBid(id, B, 10_000n, 300);
      expect((await withdraw(id, placed.body.bid.id)).status).toBe(400);
    });

    it('on a real escrow: 401 without a wallet, 403 for another wallet, 200 for the backer', async () => {
      const id = await createRequest(100_000n);
      await fundDeposit(id);
      const bA = await bid(id, A, 40_000n, 300);
      process.env.ESCROW_ADAPTER = 'trustless-work';
      process.env.SESSION_SECRET = 'x'.repeat(40);
      expect((await withdraw(id, bA)).status).toBe(401);
      expect((await withdraw(id, bA, signedInAs(B))).status).toBe(403);
      expect((await withdraw(id, bA, signedInAs(BUYER))).status).toBe(403);
      expect((await withdraw(id, bA, signedInAs(A))).status).toBe(200);
      expect(bal(A)).toBe(40_000n * USDC);
    });
  });

  describe('POST /api/requests/:id/cancel (E3-S2)', () => {
    it('with zero bids: the request is cancelled and the deposit escrow goes back to the buyer', async () => {
      const id = await createRequest(100_000n);
      await fundDeposit(id);
      const res = await cancel(id);
      expect(res.status).toBe(200);
      expect(res.body.request.status).toBe('cancelled');
      expect(res.body.deposit.status).toBe('released');
      expect(bal(BUYER)).toBe(5_000n * USDC);
      expect((await getRequest(db, BigInt(id)))?.status).toBe('cancelled');
      // Nothing else can happen to a cancelled request.
      expect((await cancel(id)).status).toBe(400);
      expect((await placeBid(id, A, 10_000n, 300)).status).toBe(400);
      clock = auctionEnd;
      expect((await clearIt(id)).status).toBe(400);
      expect(bal(BUYER)).toBe(5_000n * USDC);
    });

    it('with at least one bid: 400 and the deposit stays funded', async () => {
      const id = await createRequest(100_000n);
      await fundDeposit(id);
      await bid(id, A, 40_000n, 300);
      const res = await cancel(id);
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/before the first bid/);
      expect((await getRequest(db, BigInt(id)))?.status).toBe('open');
      expect(bal(BUYER)).toBe(0n);
    });

    it('once every bid is withdrawn the book is empty again and the buyer may cancel', async () => {
      const id = await createRequest(100_000n);
      await fundDeposit(id);
      const bA = await bid(id, A, 40_000n, 300);
      expect((await withdraw(id, bA)).status).toBe(200);
      expect((await cancel(id)).status).toBe(200);
      expect(bal(A)).toBe(40_000n * USDC);
      expect(bal(BUYER)).toBe(5_000n * USDC);
    });

    it('cancels a request whose deposit was never funded without touching any escrow', async () => {
      const id = await createRequest(100_000n);
      const res = await cancel(id);
      expect(res.status).toBe(200);
      expect(res.body.request.status).toBe('cancelled');
      expect(res.body.txHash).toBeNull();
    });

    it('on a real escrow: 401 without a wallet, 403 for another wallet, 200 for the buyer', async () => {
      const id = await createRequest(100_000n);
      await fundDeposit(id);
      process.env.ESCROW_ADAPTER = 'trustless-work';
      process.env.SESSION_SECRET = 'x'.repeat(40);
      expect((await cancel(id)).status).toBe(401);
      expect((await cancel(id, signedInAs(A))).status).toBe(403);
      expect((await cancel(id, signedInAs(BUYER))).status).toBe(200);
      expect(bal(BUYER)).toBe(5_000n * USDC);
    });
  });
});

describe('operator wallets (SPEC §2, D22)', () => {
  it('refuses a request and a bid from the arbiter account with a clear reason', async () => {
    const before = process.env.ARBITER_ADDRESS;
    process.env.ARBITER_ADDRESS = BUYER;
    try {
      const res = await call(
        createRequestRoute(
          req(
            '/api/requests',
            json({
              buyer: BUYER, exposed: true, templateId: 'wildfire.perimeter', lat: '34.05', lon: '-118.5', limit: (10n * USDC).toString(), maxRateBps: 500,
              auctionEnd: clock + DAY, termStart: clock + 20 * DAY, termEnd: clock + 60 * DAY,
              exposure: { kind: 'home', declaredValue: (20n * USDC).toString() },
            }),
          ),
        ),
      );
      expect(res.status).toBe(400);
      expect(res.body.error).toContain("Parasol's arbiter account");
    } finally {
      if (before === undefined) delete process.env.ARBITER_ADDRESS;
      else process.env.ARBITER_ADDRESS = before;
    }
  });
});
