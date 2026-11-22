// SPEC §11 test 15 (E5-T1): across random request books and outcomes, escrow balances always equal what remains
// owed, and every unit deposited leaves through exactly one refund, price transfer or settlement transfer.
// Seeded PRNG, no dependency: a failure names its case and replays the same way every run.
import { describe, expect, it } from 'vitest';
import {
  clear, distributePrice, maxPriceDeposit, settleShare, validateBid, InMemoryEscrow, DISPUTE_WINDOW_SECONDS,
  type AuctionRequest, type Bid, type EscrowId, type Outcome, type Share,
} from '../src/index';

const SEED = 0x5eed_2026;
const CASES = 1_000;
const DAY = 86_400;
const T0 = Date.UTC(2026, 0, 1) / 1000;
const BUYER = 'buyer';
const ARBITER = 'arbiter';
const PLATFORM = 'platform';
const BACKERS = ['b1', 'b2', 'b3', 'b4', 'b5'];

/** mulberry32: small, fast, good enough to spread cases; deterministic for a given seed. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

type Rng = () => number;
const int = (r: Rng, lo: number, hi: number): number => lo + Math.floor(r() * (hi - lo + 1));
/** A bigint in [lo, hi]; ranges stay below 2^53 so the float draw is exact enough. */
const big = (r: Rng, lo: bigint, hi: bigint): bigint => lo + BigInt(Math.floor(r() * Number(hi - lo + 1n)));
/** An amount at a random scale, from 1 base unit up to 10^13 (10 million USDC), so rounding edges get hit. */
const amount = (r: Rng): bigint => big(r, 1n, 10n ** BigInt(int(r, 0, 13)));

type Scenario = {
  req: AuctionRequest;
  bids: Bid[];
  feeBps: number;
  outcome: Outcome | undefined; // undefined: the resolver never posts
};

function scenario(r: Rng): Scenario {
  const termStart = T0 + int(r, 0, 30) * DAY;
  const termEnd = termStart + int(r, 1, 3 * 365 * DAY);
  const limit = amount(r);
  const auctionEnd = termStart - 1;
  const req: AuctionRequest = {
    auctionEnd,
    limit,
    minFill: r() < 0.3 ? 0n : big(r, 0n, limit),
    maxRateBps: int(r, 1, 3_000),
    termStart,
    termEnd,
  };
  const bids: Bid[] = Array.from({ length: int(r, 0, 8) }, (_, i) => ({
    id: BigInt(i + 1),
    backer: BACKERS[int(r, 0, BACKERS.length - 1)]!,
    capacity: r() < 0.5 ? amount(r) : big(r, 1n, limit + limit / 2n + 1n),
    rateBps: int(r, 1, req.maxRateBps),
    placedAt: auctionEnd - int(r, 0, 5), // few distinct times: ties on rate and time are common
  }));
  for (const b of bids) validateBid(req, b);
  const outcome: Outcome | undefined = r() < 0.1 ? undefined : {
    triggered: r() < 0.5,
    evidenceRef: 'fixture',
    dataVersion: 'v1',
    dataSha256: '0'.repeat(64),
    retrievedAtUtc: '2026-01-01T00:00:00.000Z',
    postedAt: termStart + int(r, 0, termEnd - termStart + 10 * DAY),
  };
  return { req, bids, feeBps: int(r, 0, 1_000), outcome };
}

const sum = (xs: bigint[]): bigint => xs.reduce((a, b) => a + b, 0n);

/** Received by each party outside escrow: refunds and price transfers at clearing. */
class Ledger {
  readonly paid = new Map<string, bigint>();
  pay(to: string, amt: bigint, where: string) {
    expect(amt >= 0n, `${where}: negative transfer ${amt} to ${to}`).toBe(true);
    this.paid.set(to, (this.paid.get(to) ?? 0n) + amt);
  }
  total(): bigint {
    return sum([...this.paid.values()]);
  }
}

type Open = { id: EscrowId; share: Share; settled: boolean };

async function runCase(i: number, s: Scenario): Promise<'unfilled' | 'cleared'> {
  const where = `case ${i}`;
  const { req, bids, feeBps, outcome } = s;
  const deposit = maxPriceDeposit(req);
  const deposits = deposit + sum(bids.map((b) => b.capacity));
  const ledger = new Ledger();
  const result = clear(req, BUYER, bids);

  if (result.status === 'unfilled') {
    for (const x of result.refunds) ledger.pay(x.to, x.amount, where);
    expect(ledger.total(), `${where}: unfilled refunds equal deposits`).toBe(deposits);
    expect(ledger.paid.get(BUYER) ?? 0n, `${where}: buyer gets the whole deposit back`).toBe(deposit);
    return 'unfilled';
  }

  // Clearing: shares + unused capacity = what backers locked; price + excess = the buyer's deposit.
  const { shares, price, refunds, filledLimit } = result;
  expect(sum(shares.map((x) => x.amount)), `${where}: shares sum to the filled limit`).toBe(filledLimit);
  expect(filledLimit <= req.limit && filledLimit >= req.minFill && filledLimit > 0n, `${where}: fill bounds`).toBe(true);
  expect(price <= deposit, `${where}: price within the deposit`).toBe(true);
  for (const x of refunds) ledger.pay(x.to, x.amount, where);
  const priceTransfers = distributePrice(price, shares, feeBps, PLATFORM);
  expect(sum(priceTransfers.map((t) => t.amount)), `${where}: price distributed to the unit`).toBe(price);
  for (const t of priceTransfers) ledger.pay(t.to, t.amount, where);
  expect(ledger.total() + filledLimit, `${where}: after clearing, paid out + held in escrow = deposits`).toBe(deposits);

  // Each accepted share sits in its own escrow, funded by its backer (D19).
  const escrow = new InMemoryEscrow(0, ARBITER);
  const open: Open[] = [];
  for (const share of shares) {
    const id = await escrow.create({ engagementId: `bid:${i}:${share.bidId}`, kind: 'bid', receiver: share.backer, amount: share.amount, title: `p${i}` });
    const fundTx = await escrow.prepareFund(id, share.backer, share.amount);
    await escrow.submitSigned(fundTx, InMemoryEscrow.sign(fundTx, share.backer));
    open.push({ id, share, settled: false });
  }

  const checkBalances = async (at: string) => {
    let held = 0n;
    for (const o of open) {
      const e = await escrow.get(o.id);
      const stillHeld = e.status === 'funded' || e.status === 'disputed' ? e.funded : 0n;
      expect(stillHeld, `${where} ${at}: escrow ${o.id} holds exactly what it still owes`).toBe(o.settled ? 0n : o.share.amount);
      held += stillHeld;
    }
    const owed = sum(open.filter((o) => !o.settled).map((o) => o.share.amount));
    expect(held, `${where} ${at}: escrow balance equals what remains owed`).toBe(owed);
    const released = sum([...escrow.balances.values()]);
    expect(ledger.total() + released + held, `${where} ${at}: every deposited unit is accounted for`).toBe(deposits);
  };
  await checkBalances('after funding');

  // Walk time across every boundary the rules care about; the outcome is visible only once posted.
  const times = new Set<number>([req.termStart, req.termEnd - 1, req.termEnd, req.termEnd + 1]);
  if (outcome) {
    const open72 = outcome.postedAt + DISPUTE_WINDOW_SECONDS;
    for (const t of [outcome.postedAt - 1, outcome.postedAt, open72 - 1, open72, Math.max(open72, req.termEnd) + DAY]) times.add(t);
  }
  for (const now of [...times].sort((a, b) => a - b)) {
    const visible = outcome && now >= outcome.postedAt ? outcome : undefined;
    for (const o of open) {
      if (o.settled) continue;
      const e = { backer: o.share.backer, buyer: BUYER, amount: o.share.amount, termEnd: req.termEnd };
      const st = settleShare(e, visible, now);
      if (st.state === 'waiting') continue;
      expect(visible, `${where} t=${now}: nothing final without an outcome`).toBeDefined();
      expect(st.transfer.amount, `${where} t=${now}: settlement moves the whole share`).toBe(o.share.amount);
      if (st.triggered) {
        expect(st.transfer).toEqual({ to: BUYER, amount: o.share.amount, reason: 'payout' });
        await escrow.openDispute(o.id, visible!.evidenceRef);
        const resolveTx = await escrow.prepareResolve(o.id, [{ to: BUYER, amount: o.share.amount }]);
        await escrow.submitSigned(resolveTx, InMemoryEscrow.sign(resolveTx, ARBITER));
      } else {
        expect(now >= req.termEnd, `${where} t=${now}: no collateral return before term end`).toBe(true);
        expect(st.transfer).toEqual({ to: o.share.backer, amount: o.share.amount, reason: 'collateral_return' });
        await escrow.releaseToReceiver(o.id, visible!.evidenceRef);
      }
      o.settled = true;
    }
    await checkBalances(`t=${now}`);
  }

  // End state: with an outcome everything settled the way it says; without one nothing ever moved.
  const released = sum([...escrow.balances.values()]);
  if (!outcome) {
    expect(released, `${where}: no outcome → nothing released`).toBe(0n);
    expect(open.every((o) => !o.settled), `${where}: no outcome → every share still held`).toBe(true);
  } else {
    expect(open.every((o) => o.settled), `${where}: an outcome settles every share`).toBe(true);
    expect(released, `${where}: all collateral released`).toBe(filledLimit);
    if (outcome.triggered) {
      expect(escrow.balances.get(BUYER) ?? 0n, `${where}: triggered → buyer receives the filled limit`).toBe(filledLimit);
    } else {
      for (const b of new Set(shares.map((x) => x.backer))) {
        const own = sum(shares.filter((x) => x.backer === b).map((x) => x.amount));
        expect(escrow.balances.get(b) ?? 0n, `${where}: not triggered → ${b} gets its collateral back`).toBe(own);
      }
    }
    expect(ledger.total() + released, `${where}: transfers + refunds = deposits`).toBe(deposits);
  }
  return 'cleared';
}

describe('escrow fuzz (SPEC test 15)', () => {
  it(`${CASES} random books and outcomes never leave a unit unaccounted for`, async () => {
    const r = prng(SEED);
    const seen = { unfilled: 0, cleared: 0, triggered: 0, notTriggered: 0, noOutcome: 0 };
    for (let i = 0; i < CASES; i++) {
      const s = scenario(r);
      const status = await runCase(i, s);
      seen[status]++;
      if (status === 'cleared') {
        if (!s.outcome) seen.noOutcome++;
        else if (s.outcome.triggered) seen.triggered++;
        else seen.notTriggered++;
      }
    }
    // The generator must actually reach every branch, or the property proves less than it claims.
    expect(seen.unfilled).toBeGreaterThan(50);
    expect(seen.triggered).toBeGreaterThan(50);
    expect(seen.notTriggered).toBeGreaterThan(50);
    expect(seen.noOutcome).toBeGreaterThan(10);
  });
});
