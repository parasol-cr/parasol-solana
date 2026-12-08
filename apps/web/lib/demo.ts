// Interactive demo mode (D36): in the test view only, on Solana devnet only, a visitor tries Parasol end to end with
// their own wallet, as buyer or as backer. Server-held demo counterparties (two demo backers, one demo buyer) and a
// demo arbiter act only on requests marked `demo`; every transaction is real, through the same program and checks.
// The commercial view never reaches any of this: every route here answers 404 outside the test view (demoGuard).
import { createHash } from 'node:crypto';
import { Transaction, type Keypair } from '@solana/web3.js';
import type { EscrowPort, Outcome } from '@parasol/core';
import { getProtection, getRequest, listArbiterActions, listBids, postOutcome, type Db, type ProtectionRequestRecord } from '@parasol/db';
import { clearApi, confirmBidApi, confirmDepositApi, placeBidApi, prepareDepositApi } from './auction-api';
import { confirmArbiterActionApi, prepareArbiterActionApi } from './arbiter-api';
import { demoAvailable, demoKeys } from './demo-config';
import { createRequestApi, type ApiResult } from './requests-api';
import { settleProtection, type SettlementReport } from './settlement';
import { adminLamports, ensureTestUsdc } from './solana-faucet';
import { viewModeFromRequest } from './view-mode';
import { logEvent } from './log';

const USDC = 1_000_000n;

/** 404 unless the demo is configured and the caller is in the test view: the commercial view never sees the demo. */
export function demoGuard(req: Request): ApiResult | undefined {
  if (!demoAvailable() || viewModeFromRequest(req) !== 'test') return { status: 404, body: { error: 'Not found.' } };
  return undefined;
}

/** Adds a demo key's signature to a prepared transaction, as its wallet would. */
function signAs(kp: Keypair, xdr: string): string {
  const tx = Transaction.from(Buffer.from(xdr, 'base64'));
  tx.partialSign(kp);
  return tx.serialize({ requireAllSignatures: true }).toString('base64');
}

type Tx = { escrowId: string; action: string; signer: string; xdr: string };
const failed = (r: ApiResult) => r.status >= 300;
const errorOf = (r: ApiResult) => (r.body as { error?: string }).error ?? `status ${r.status}`;

// ---------- abuse limits: each scenario costs the admin a little devnet SOL ----------

const HOUR = 3600;
const PER_WALLET_PER_HOUR = 4;
const TOTAL_PER_HOUR = 40;
const MIN_ADMIN_LAMPORTS = 300_000_000; // 0.3 SOL
const started: { wallet: string; at: number }[] = [];

async function admitScenario(wallet: string, now: number): Promise<string | undefined> {
  while (started.length && started[0]!.at < now - HOUR) started.shift();
  if (started.filter((s) => s.wallet === wallet).length >= PER_WALLET_PER_HOUR) return 'You have started several demos in the last hour. Finish one of them, or try again a little later.';
  if (started.length >= TOTAL_PER_HOUR) return 'The demo is busy right now. Please try again in a few minutes.';
  if ((await adminLamports()) < MIN_ADMIN_LAMPORTS) return "The demo's fee account is low on devnet SOL. Please try again later.";
  started.push({ wallet, at: now });
  return undefined;
}

// ---------- demo counterparties ----------

/** One demo backer's bid: placed, funded from its own wallet and confirmed, like any backer's. */
async function botBid(db: Db, escrow: EscrowPort, requestId: bigint, kp: Keypair, capacity: bigint, rateBps: number, now: number) {
  const backer = kp.publicKey.toBase58();
  await ensureTestUsdc(backer, capacity);
  const placed = await placeBidApi(db, escrow, requestId, { backer, capacity: capacity.toString(), rateBps }, now);
  if (failed(placed)) throw new Error(`demo backer could not bid: ${errorOf(placed)}`);
  const { bid, tx } = placed.body as { bid: { id: string }; tx: Tx };
  const done = await confirmBidApi(db, escrow, requestId, BigInt(bid.id), { tx, signedXdr: signAs(kp, tx.xdr) }, now);
  if (failed(done)) throw new Error(`demo backer could not fund its bid: ${errorOf(done)}`);
  const { txHash } = done.body as { txHash: string };
  return { backer, capacity: capacity.toString(), rateBps, txHash };
}

const share = (amount: bigint, pct: bigint) => ((amount * pct + 99n) / 100n / USDC) * USDC || USDC; // whole USDC, at least 1
const rateAt = (maxRateBps: number, pct: number) => Math.max(1, Math.round((maxRateBps * pct) / 100));

/**
 * Demo backers bid on a demo request whose deposit is funded (buyer route): 60 % of the limit at half the
 * maximum rate and 60 % at three quarters of it, so two offers compete and the uniform price is visible.
 * Idempotent: bids already placed by demo backers are not repeated.
 */
export async function demoBackersBid(db: Db, escrow: EscrowPort, requestId: bigint, now: number, plan?: [number, number]): Promise<ApiResult> {
  const r = await getRequest(db, requestId);
  if (!r?.demo) return { status: 404, body: { error: 'Demo request not found.' } };
  if (r.status !== 'open') return { status: 409, body: { error: `This request is ${r.status}.` } };
  const { backers } = demoKeys();
  const already = new Set((await listBids(db, requestId)).map((b) => b.backer));
  const [lo, hi] = plan ?? [50, 75];
  const out = [];
  for (const [i, kp] of backers.entries()) {
    if (already.has(kp.publicKey.toBase58())) continue;
    out.push(await botBid(db, escrow, requestId, kp, share(r.limit, 60n), rateAt(r.maxRateBps, i === 0 ? lo : hi), now));
  }
  logEvent('demo.bids', { protectionId: requestId, status: `${out.length} demo bids` });
  return { status: 200, body: { bids: out } };
}

/** The demo buyer's request for the backer route: a coffee farm in Tarrazú, Costa Rica, 72 h rainfall ≥ 400 mm. */
function farmRequest(buyer: string, now: number) {
  const auctionEnd = now + 2 * 86_400; // the demo closes it early on request
  return {
    buyer,
    templateId: 'rain.rolling_max',
    lat: '9.660000',
    lon: '-84.020000',
    limit: (100n * USDC).toString(),
    minFill: (50n * USDC).toString(),
    maxRateBps: 800,
    termStart: auctionEnd,
    termEnd: auctionEnd + 90 * 86_400,
    auctionEnd,
    exposure: { kind: 'farm', declaredValue: (1_000_000n * USDC).toString() },
    exposed: true,
    threshold: 4000,
    params: { windowHours: 72 },
  };
}

/**
 * Backer route: the demo buyer lists a fresh request for this visitor and funds its deposit; demo backers bid
 * at 4.00 % and 6.48 % a year (50 % and 81 % of the buyer's 8 % maximum), so the visitor's own bid competes with theirs.
 */
export async function demoBackerScenario(db: Db, escrow: EscrowPort, visitor: string, now: number): Promise<ApiResult> {
  const refused = await admitScenario(visitor, now);
  if (refused) return { status: 429, body: { error: refused } };
  const { buyer } = demoKeys();
  const buyerAddress = buyer.publicKey.toBase58();
  const created = await createRequestApi(db, farmRequest(buyerAddress, now), now, { demo: true });
  if (failed(created)) throw new Error(`demo buyer could not list its request: ${errorOf(created)}`);
  const id = BigInt((created.body as { request: { id: string } }).request.id);
  const prepared = await prepareDepositApi(db, escrow, id, { from: buyerAddress }, now);
  if (failed(prepared)) throw new Error(`demo buyer could not start its deposit: ${errorOf(prepared)}`);
  const { deposit, tx } = prepared.body as { deposit: { amount: string }; tx: Tx };
  await ensureTestUsdc(buyerAddress, BigInt(deposit.amount));
  // The deposit transaction was prepared before the top-up; a fresh blockhash is not needed, the message is unchanged.
  const funded = await confirmDepositApi(db, escrow, id, { tx, signedXdr: signAs(buyer, tx.xdr) }, now);
  if (failed(funded)) throw new Error(`demo buyer could not fund its deposit: ${errorOf(funded)}`);
  const bids = await demoBackersBid(db, escrow, id, now, [50, 81]);
  logEvent('demo.backer_scenario', { protectionId: id, status: 'listed' });
  return { status: 201, body: { requestId: id.toString(), depositTx: (funded.body as { txHash: string }).txHash, bids: (bids.body as { bids: unknown[] }).bids } };
}

/** Buyer route: lets a visitor's request become a demo one at creation (test view only). */
export async function admitBuyerScenario(visitor: string, now: number): Promise<string | undefined> {
  return admitScenario(visitor, now);
}

// ---------- closing the auction and simulating the weather ----------

/** Runs every pending arbiter action of a demo request with the demo arbiter's signature. */
async function runDemoArbiter(db: Db, escrow: EscrowPort, requestId: bigint): Promise<{ purpose: string; txHash?: string; error?: string }[]> {
  const { arbiter } = demoKeys();
  const out = [];
  for (const a of await listArbiterActions(db, { requestId, status: 'pending' })) {
    const prepared = await prepareArbiterActionApi(db, escrow, a.id);
    if (failed(prepared)) {
      out.push({ purpose: a.purpose, error: errorOf(prepared) });
      continue;
    }
    const { tx } = prepared.body as { tx: Tx };
    const done = await confirmArbiterActionApi(db, escrow, a.id, { tx, signedXdr: signAs(arbiter, tx.xdr) });
    out.push(failed(done) ? { purpose: a.purpose, error: errorOf(done) } : { purpose: a.purpose, txHash: (done.body as { action: { txHash: string } }).action.txHash });
  }
  return out;
}

const NOT_DEMO: ApiResult = { status: 404, body: { error: 'Demo request not found.' } };

async function demoRequest(db: Db, requestId: bigint): Promise<ProtectionRequestRecord | undefined> {
  const r = await getRequest(db, requestId);
  return r?.demo ? r : undefined;
}

/** Closes a demo auction now: the same clearing, run as if the auction had ended; then the demo arbiter splits the deposit. */
export async function demoClose(db: Db, escrow: EscrowPort, requestId: bigint, now: number): Promise<ApiResult> {
  const req = await demoRequest(db, requestId);
  if (!req) return NOT_DEMO;
  const cleared = await clearApi(db, escrow, requestId, Math.max(now, req.auctionEnd));
  if (failed(cleared)) return cleared;
  const arbiter = await runDemoArbiter(db, escrow, requestId);
  return { status: cleared.status, body: { ...(cleared.body as object), demoArbiter: arbiter } };
}

/**
 * Simulates the season on a demo protection: a storm (rainfall above the threshold) or a calm season (well below),
 * marked SIMULATED. The outcome is posted with no dispute window and the term is treated as over, then the usual
 * settlement runs: calm → each backer's escrow is released to them; storm → disputes open and the demo arbiter pays
 * the buyer. Every transfer is a real devnet transaction.
 */
export async function demoWeather(db: Db, escrow: EscrowPort, requestId: bigint, scenario: 'storm' | 'calm', now: number): Promise<ApiResult> {
  const req = await demoRequest(db, requestId);
  if (!req) return NOT_DEMO;
  const protection = await getProtection(db, requestId);
  if (!protection) return { status: 409, body: { error: 'Close the auction first: there is no protection to settle yet.' } };
  if (!protection.outcome) {
    if (protection.status !== 'active') return { status: 409, body: { error: `This protection is ${protection.status}.` } };
    const threshold = req.threshold ?? 0;
    const observed = scenario === 'storm' ? Math.round(threshold * 1.3) : Math.round(threshold * 0.35);
    const evidence = {
      simulated: true,
      note: 'Demo mode (D36): simulated weather, not a measurement.',
      requestId: requestId.toString(),
      templateId: req.templateId,
      scenario,
      threshold,
      observedValue: observed,
    };
    const dataSha256 = createHash('sha256').update(JSON.stringify(evidence)).digest('hex');
    const outcome: Outcome = {
      triggered: scenario === 'storm',
      observedValue: observed,
      evidenceRef: `demo-simulated:${scenario}`,
      dataVersion: 'demo-simulated-v1',
      dataSha256,
      retrievedAtUtc: new Date(now * 1000).toISOString(),
      postedAt: now,
    };
    await postOutcome(db, requestId, outcome, now);
    logEvent('outcome.posted', { protectionId: requestId, triggered: outcome.triggered, evidenceRef: dataSha256, status: 'demo-simulated' });
  }
  // The season is over in the simulation: settle as at the end of the term, with no dispute window.
  const report: SettlementReport = await settleProtection(db, escrow, requestId, Math.max(now, req.termEnd), 0);
  const arbiter = await runDemoArbiter(db, escrow, requestId);
  return { status: 200, body: { scenario, settlement: jsonSafe(report), demoArbiter: arbiter } };
}

function jsonSafe<T>(value: T): unknown {
  return JSON.parse(JSON.stringify(value, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)));
}
