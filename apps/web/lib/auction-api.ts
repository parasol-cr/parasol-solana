// Request detail, buyer deposit, bids and clearing over HTTP (E1-S1 deposit part, E1-S2, E1-S3).
// SPEC §5–§7, D5, D12, D19, D21, D22, D27. Every escrow call goes through the EscrowPort from
// lib/escrow.ts; anything a person signs is prepared at the moment of signing (XDRs expire in minutes).
// JSON carries money as decimal strings of USDC base units; inside, money is bigint.
import {
  SAME_LOCATION_RADIUS_M,
  assertDistributions,
  clear,
  distributePrice,
  haversineM,
  maxPriceDeposit,
  validateBid,
  type AuctionRequest,
  type Bid,
  type ClearingResult,
  type Distribution,
  type EscrowPort,
  type Share,
  type UnsignedTx,
} from '@parasol/core';
import {
  createArbiterAction,
  createBid,
  createEscrow,
  createProtection,
  getBid,
  getClearingResult,
  getEscrow as getEscrowRecord,
  getEscrowByBid,
  getProtection,
  getRequest,
  listActiveLimitsByTemplate,
  listArbiterActions,
  listBids,
  listEscrows,
  listShares,
  saveClearingResult,
  setDepositEscrowId,
  updateEscrow,
  updateRequestStatus,
  withLock,
  type BidRecord,
  type ClearingRecord,
  type Db,
  type EscrowRecord,
  type ProtectionRequestRecord,
} from '@parasol/db';
import { addressRule, isChainAddress } from './chain';
import { z } from 'zod';
import { logEvent } from './log';
import { marketConfig, operatorWalletProblem } from './market-config';
import { formatScaled } from './units';
import { toJson as requestJson, type ApiResult } from './requests-api';
import { escrowArbiterFor } from './demo-config';

const MICRO = 1_000_000;

const bad = (error: string): ApiResult => ({ status: 400, body: { error } });
const notFound = (what: string): ApiResult => ({ status: 404, body: { error: `${what} not found.` } });
const conflict = (error: string): ApiResult => ({ status: 409, body: { error } });

const address = z.string().refine((a) => isChainAddress(a), addressRule());
const baseUnits = z
  .string()
  .regex(/^\d+$/, 'must be a whole number of USDC base units written as a decimal string')
  .transform((s) => BigInt(s));

const unsignedTx = z.object({
  escrowId: z.string().min(1),
  action: z.enum(['fund', 'resolve']),
  signer: z.string().min(1),
  xdr: z.string().min(1),
});
export const signedBody = z.object({ tx: unsignedTx, signedXdr: z.string().min(1) }).strict();

export function parseBody<T extends z.ZodType>(schema: T, json: unknown): { ok: true; data: z.output<T> } | { ok: false; res: ApiResult } {
  const parsed = schema.safeParse(json);
  if (parsed.success) return { ok: true, data: parsed.data };
  const msg = parsed.error.issues.map((i) => (i.path.length ? `${i.path.join('.')} ${i.message}` : i.message)).join('; ');
  return { ok: false, res: bad(msg) };
}

/** Path ids are positive decimal integers; anything else is a 404. */
export function parseId(raw: string): bigint | undefined {
  return /^[1-9]\d{0,18}$/.test(raw) ? BigInt(raw) : undefined;
}

const lockKey = (requestId: bigint) => `request:${requestId}`;

export const anonymise = (addr: string): string => (addr.length > 12 ? `${addr.slice(0, 4)}…${addr.slice(-4)}` : addr);

const txJson = (tx: UnsignedTx) => ({ escrowId: tx.escrowId, action: tx.action, signer: tx.signer, xdr: tx.xdr });

function auctionRequest(r: ProtectionRequestRecord): AuctionRequest {
  return { limit: r.limit, minFill: r.minFill, maxRateBps: r.maxRateBps, termStart: r.termStart, termEnd: r.termEnd, auctionEnd: r.auctionEnd };
}

const coreBid = (b: BidRecord): Bid => ({ id: b.id, backer: b.backer, capacity: b.capacity, rateBps: b.rateBps, placedAt: b.placedAt });

/** Evidence reference on a bid escrow released because its backer withdrew (E3-S1); marks the bid as withdrawn. */
export const withdrawEvidence = (bidId: bigint) => `withdrawn:bid:${bidId}`;
/** Evidence reference on a deposit escrow released because the buyer cancelled (E3-S2). */
export const cancelEvidence = (requestId: bigint) => `cancelled:request:${requestId}`;

const isWithdrawn = (e: EscrowRecord) => e.evidenceRef?.startsWith('withdrawn:') === true;

/**
 * Bids whose escrow holds (or held at clearing) their full capacity (D5, D19) and that were not withdrawn
 * (E3-S1); only these are in the book and in clearing.
 */
async function fundedBids(db: Db, requestId: bigint): Promise<{ bid: BidRecord; escrow: EscrowRecord }[]> {
  const escrows = new Map((await listEscrows(db, requestId)).filter((e) => e.kind === 'bid').map((e) => [e.bidId!, e]));
  const out: { bid: BidRecord; escrow: EscrowRecord }[] = [];
  for (const bid of await listBids(db, requestId)) {
    const escrow = escrows.get(bid.id);
    if (escrow && escrow.status !== 'created' && !isWithdrawn(escrow)) out.push({ bid, escrow });
  }
  return out;
}

function escrowJson(e: EscrowRecord | undefined) {
  if (!e) return null;
  return { escrowId: e.contractId, amount: e.amount.toString(), funded: e.funded.toString(), status: e.status };
}

export function distributionsJson(ds: readonly Distribution[]) {
  return ds.map((d) => ({ to: d.to, amount: d.amount.toString() }));
}

// ---------- request detail ----------

/** `GET /api/requests/:id`: terms, deposit, bid book (anonymised), nearby active limit, clearing and pending arbiter actions. */
export async function getRequestDetailApi(db: Db, id: bigint, nowSeconds: number): Promise<ApiResult> {
  const r = await getRequest(db, id);
  if (!r) return notFound('Request');
  const cfg = marketConfig();
  const deposit = r.depositEscrowId ? await getEscrowRecord(db, r.depositEscrowId) : undefined;
  const book = (await fundedBids(db, id))
    .map(({ bid }) => bid)
    .sort((a, b) => a.rateBps - b.rateBps || a.placedAt - b.placedAt || (a.id < b.id ? -1 : 1))
    .map((b) => ({ id: b.id.toString(), backer: anonymise(b.backer), capacity: b.capacity.toString(), rateBps: b.rateBps, placedAt: b.placedAt }));

  // "Active protection within 100 m" (SPEC §9 screen 3): every wallet's other open requests and active protections.
  const here: [number, number] = [r.lonMicro / MICRO, r.latMicro / MICRO];
  const nearby = (await listActiveLimitsByTemplate(db, r.templateId))
    .filter((a) => a.requestId !== r.id && haversineM(here, [a.lonMicro / MICRO, a.latMicro / MICRO]) <= SAME_LOCATION_RADIUS_M)
    .reduce((sum, a) => sum + a.limit, 0n);

  const clearing = await getClearingResult(db, id);
  const protection = await getProtection(db, id);
  const actions = await listArbiterActions(db, { requestId: id });
  return {
    status: 200,
    body: {
      request: requestJson(r),
      now: nowSeconds,
      escrowAdapter: cfg.escrowAdapter,
      deposit: { required: maxPriceDeposit(auctionRequest(r)).toString(), escrow: escrowJson(deposit) },
      bids: book,
      nearbyActiveLimit: nearby.toString(),
      exposureBadge: r.exposure.attestation ? 'Verified' : 'Exposure declared, not verified',
      clearing: clearing ? { sha256: clearing.sha256, status: (clearing.result as { status: string }).status } : null,
      protection: protection
        ? {
            filledLimit: protection.filledLimit.toString(),
            clearingRateBps: protection.clearingRateBps,
            price: protection.price.toString(),
            status: protection.status,
            shares: protection.shares.map((s) => ({ bidId: s.bidId.toString(), backer: anonymise(s.backer), amount: s.amount.toString() })),
          }
        : null,
      arbiterActions: actions.map((a) => ({ id: a.id.toString(), purpose: a.purpose, status: a.status, escrowId: a.escrowId })),
    },
  };
}

// ---------- signed funding (deposit and bids) ----------

/**
 * Submits a funding transaction the expected wallet signed and mirrors the escrow state from the port.
 * Rejects a transaction for another escrow, another action or another signer before anything is submitted.
 */
async function confirmFunding(
  db: Db,
  escrow: EscrowPort,
  record: EscrowRecord,
  body: z.output<typeof signedBody>,
): Promise<ApiResult | { txHash: string; record: EscrowRecord }> {
  const { tx, signedXdr } = body;
  if (tx.escrowId !== record.contractId || tx.action !== 'fund' || tx.signer !== record.funder) {
    return bad('This transaction does not fund this escrow from the expected wallet.');
  }
  if (record.status !== 'created') return conflict('This escrow is already funded.');
  let txHash: string;
  try {
    txHash = await escrow.submitSigned(tx, signedXdr);
  } catch (e) {
    return bad(`The escrow did not accept the signed transaction: ${(e as Error).message}. Sign a fresh one and try again.`);
  }
  const state = await escrow.get(record.contractId);
  if (state.status !== 'funded' || state.funded !== record.amount) {
    return conflict(`The escrow reports ${state.status} with ${state.funded} base units; expected funded with ${record.amount}.`);
  }
  const updated = await updateEscrow(db, record.contractId, { funded: state.funded, status: 'funded' });
  return { txHash, record: updated };
}

const isResult = (x: ApiResult | { txHash: string }): x is ApiResult => 'status' in x;

// ---------- buyer deposit (D21) ----------

const depositBody = z.object({ from: address }).strict();

/**
 * `POST /api/requests/:id/deposit`: creates the buyer's deposit escrow on first call (receiver = buyer,
 * amount = `maxPriceDeposit`) and returns a fresh unsigned fund transaction for the buyer's wallet.
 */
export async function prepareDepositApi(db: Db, escrow: EscrowPort, id: bigint, json: unknown, nowSeconds: number): Promise<ApiResult> {
  const p = parseBody(depositBody, json);
  if (!p.ok) return p.res;
  const cfg = marketConfig();
  return withLock(db, lockKey(id), async (tx) => {
    const r = await getRequest(tx, id);
    if (!r) return notFound('Request');
    if (p.data.from !== r.buyer) return bad('Only the buyer who created this request can fund its deposit.');
    const operator = operatorWalletProblem(r.buyer);
    if (operator) return bad(operator);
    if (r.status !== 'open') return bad(`This request is ${r.status}; its deposit can no longer be funded.`);
    if (nowSeconds >= r.auctionEnd) return bad('The auction has ended; the deposit can no longer be funded.');
    let record = r.depositEscrowId ? await getEscrowRecord(tx, r.depositEscrowId) : undefined;
    if (!record) {
      const amount = maxPriceDeposit(auctionRequest(r));
      if (amount <= 0n) return bad('The deposit for these terms rounds to zero; raise the limit, the maximum rate or the term.');
      const contractId = await escrow.create({
        engagementId: `deposit:${r.id}`,
        kind: 'deposit',
        receiver: r.buyer,
        amount,
        title: `Parasol deposit for request ${r.id}`,
        ...escrowArbiterFor(r), // the demo arbiter on a demo request (D36), else the deployment's
      });
      record = await createEscrow(tx, {
        contractId,
        kind: 'deposit',
        requestId: r.id,
        funder: r.buyer,
        buyer: r.buyer,
        resolver: cfg.resolver,
        platform: cfg.platform,
        amount,
      });
      await setDepositEscrowId(tx, r.id, contractId);
    }
    if (record.status !== 'created') return conflict('The deposit is already funded.');
    const unsigned = await escrow.prepareFund(record.contractId, r.buyer, record.amount);
    return { status: 200, body: { deposit: escrowJson(record), tx: txJson(unsigned) } };
  });
}

/** `POST /api/requests/:id/deposit/confirm`: submits the buyer-signed fund transaction; the auction opens for bids. */
export async function confirmDepositApi(db: Db, escrow: EscrowPort, id: bigint, json: unknown, nowSeconds: number): Promise<ApiResult> {
  const p = parseBody(signedBody, json);
  if (!p.ok) return p.res;
  return withLock(db, lockKey(id), async (tx) => {
    const r = await getRequest(tx, id);
    if (!r) return notFound('Request');
    if (r.status !== 'open' || nowSeconds >= r.auctionEnd) return bad('The auction has ended; the deposit can no longer be funded.');
    const record = r.depositEscrowId ? await getEscrowRecord(tx, r.depositEscrowId) : undefined;
    if (!record) return bad('Start the deposit first: no deposit escrow exists for this request yet.');
    const done = await confirmFunding(tx, escrow, record, p.data);
    if (isResult(done)) return done;
    logEvent('deposit.funded', { protectionId: id, escrowId: done.record.contractId, amount: done.record.amount, txHash: done.txHash });
    return { status: 200, body: { deposit: escrowJson(done.record), txHash: done.txHash } };
  });
}

// ---------- bids (E1-S2) ----------

const bidBody = z
  .object({
    backer: address,
    capacity: baseUnits,
    rateBps: z.number().int('must be a whole number of basis points'),
  })
  .strict();

function plainBidRule(message: string, r: ProtectionRequestRecord): string {
  if (message === 'rate above buyer maximum') return `The rate cannot be above the buyer's maximum of ${formatScaled(BigInt(r.maxRateBps), 2)} % a year.`;
  if (message === 'auction closed') return 'The auction has ended; no more bids are accepted.';
  if (message === 'capacity must be positive') return 'The capacity must be more than zero.';
  if (message === 'rate must be a positive integer') return 'The rate must be a whole number of basis points above zero.';
  return message;
}

/**
 * `POST /api/requests/:id/bids`: validates the bid (`validateBid`), creates its own escrow for the full
 * capacity (receiver = backer, D19) and returns the unsigned fund transaction for the backer's wallet.
 */
export async function placeBidApi(db: Db, escrow: EscrowPort, id: bigint, json: unknown, nowSeconds: number): Promise<ApiResult> {
  const p = parseBody(bidBody, json);
  if (!p.ok) return p.res;
  const b = p.data;
  const cfg = marketConfig();
  return withLock(db, lockKey(id), async (tx) => {
    const r = await getRequest(tx, id);
    if (!r) return notFound('Request');
    if (r.status !== 'open') return bad(`This request is ${r.status}; no more bids are accepted.`);
    try {
      validateBid(auctionRequest(r), { id: 0n, backer: b.backer, capacity: b.capacity, rateBps: b.rateBps, placedAt: nowSeconds });
    } catch (e) {
      return bad(plainBidRule((e as Error).message, r));
    }
    if (b.backer === r.buyer) return bad('The buyer cannot back their own request.');
    const operator = operatorWalletProblem(b.backer);
    if (operator) return bad(operator);
    const deposit = r.depositEscrowId ? await getEscrowRecord(tx, r.depositEscrowId) : undefined;
    if (deposit?.status !== 'funded') return bad("The auction opens once the buyer's deposit is funded.");

    const bid = await createBid(tx, { requestId: r.id, backer: b.backer, capacity: b.capacity, rateBps: b.rateBps, placedAt: nowSeconds });
    const contractId = await escrow.create({
      engagementId: `bid:${bid.id}`,
      kind: 'bid',
      receiver: b.backer,
      amount: b.capacity,
      title: `Parasol bid ${bid.id} on request ${r.id}`,
      parties: [r.buyer],
      ...escrowArbiterFor(r), // the demo arbiter on a demo request (D36), else the deployment's
    });
    const record = await createEscrow(tx, {
      contractId,
      kind: 'bid',
      requestId: r.id,
      bidId: bid.id,
      funder: b.backer,
      buyer: r.buyer,
      resolver: cfg.resolver,
      platform: cfg.platform,
      amount: b.capacity,
    });
    const unsigned = await escrow.prepareFund(contractId, b.backer, b.capacity);
    logEvent('bid.placed', { protectionId: r.id, bidId: bid.id, escrowId: contractId, amount: bid.capacity });
    return {
      status: 201,
      body: {
        bid: { id: bid.id.toString(), capacity: bid.capacity.toString(), rateBps: bid.rateBps, placedAt: bid.placedAt },
        escrow: escrowJson(record),
        tx: txJson(unsigned),
      },
    };
  });
}

async function openBid(db: Db, id: bigint, bidId: bigint, nowSeconds: number) {
  const r = await getRequest(db, id);
  if (!r) return notFound('Request');
  const bid = await getBid(db, bidId);
  if (!bid || bid.requestId !== id) return notFound('Bid');
  if (r.status !== 'open' || nowSeconds > r.auctionEnd) return bad('The auction has ended; this bid can no longer be funded.');
  const record = await getEscrowByBid(db, bidId);
  if (!record) return notFound('Bid escrow');
  return { r, bid, record };
}

/** `POST /api/requests/:id/bids/:bidId/fund`: a fresh unsigned fund transaction for a bid not yet funded. */
export async function prepareBidFundApi(db: Db, escrow: EscrowPort, id: bigint, bidId: bigint, nowSeconds: number): Promise<ApiResult> {
  return withLock(db, lockKey(id), async (tx) => {
    const found = await openBid(tx, id, bidId, nowSeconds);
    if ('status' in found) return found;
    if (found.record.status !== 'created') return conflict('This bid is already funded.');
    const unsigned = await escrow.prepareFund(found.record.contractId, found.bid.backer, found.record.amount);
    return { status: 200, body: { escrow: escrowJson(found.record), tx: txJson(unsigned) } };
  });
}

/** `POST /api/requests/:id/bids/:bidId/confirm`: submits the backer-signed fund transaction; the bid joins the book. */
export async function confirmBidApi(db: Db, escrow: EscrowPort, id: bigint, bidId: bigint, json: unknown, nowSeconds: number): Promise<ApiResult> {
  const p = parseBody(signedBody, json);
  if (!p.ok) return p.res;
  return withLock(db, lockKey(id), async (tx) => {
    const found = await openBid(tx, id, bidId, nowSeconds);
    if ('status' in found) return found;
    const done = await confirmFunding(tx, escrow, found.record, p.data);
    if (isResult(done)) return done;
    logEvent('bid.funded', { protectionId: id, bidId, escrowId: done.record.contractId, amount: done.record.amount, txHash: done.txHash });
    return { status: 200, body: { bid: { id: bidId.toString(), funded: true }, escrow: escrowJson(done.record), txHash: done.txHash } };
  });
}

// ---------- withdraw a bid (E3-S1) and cancel a request (E3-S2) ----------

/**
 * Releases a funded escrow back to its receiver (the backer of a bid, the buyer of a deposit) with the
 * resolver key (SPEC §3: withdrawn before `auctionEnd` → the resolver releases it to the backer; D21:
 * cancelled → released in full to the buyer). Resumable: the port's state is read first, so a call that
 * died after the chain moved only brings the database in line.
 */
async function releaseBack(
  db: Db,
  escrow: EscrowPort,
  record: EscrowRecord,
  evidence: string,
): Promise<{ record: EscrowRecord; txHash?: string }> {
  let state = await escrow.get(record.contractId);
  let txHash: string | undefined;
  if (state.status === 'funded') {
    txHash = await escrow.releaseToReceiver(record.contractId, evidence);
    state = await escrow.get(record.contractId);
  }
  if (state.status !== 'released') {
    throw new Error(`the escrow reports ${state.status} with ${state.funded} base units; expected released`);
  }
  const updated = await updateEscrow(db, record.contractId, { status: 'released', funded: 0n, evidenceRef: evidence });
  return { record: updated, ...(txHash ? { txHash } : {}) };
}

/**
 * `DELETE /api/requests/:id/bids/:bidId`: the backer withdraws a funded bid while `now < auctionEnd`.
 * The bid's escrow is released to the backer and the bid leaves the book. `actor` is the signed-in wallet
 * (undefined only with simulated wallets); it must be the bid's backer.
 */
export async function withdrawBidApi(
  db: Db,
  escrow: EscrowPort,
  id: bigint,
  bidId: bigint,
  actor: string | undefined,
  nowSeconds: number,
): Promise<ApiResult> {
  return withLock(db, lockKey(id), async (tx) => {
    const r = await getRequest(tx, id);
    if (!r) return notFound('Request');
    const bid = await getBid(tx, bidId);
    if (!bid || bid.requestId !== id) return notFound('Bid');
    if (actor !== undefined && actor !== bid.backer) {
      return { status: 403, body: { error: 'Only the backer who placed this bid can withdraw it.' } };
    }
    if (r.status !== 'open' || nowSeconds >= r.auctionEnd) return bad('The auction has ended; bids can no longer be withdrawn.');
    const record = await getEscrowByBid(tx, bidId);
    if (!record) return notFound('Bid escrow');
    if (isWithdrawn(record)) return conflict('This bid was already withdrawn.');
    if (record.status === 'created') return bad('This bid was never funded, so there is nothing to withdraw.');
    if (record.status !== 'funded') return conflict(`This bid's escrow is ${record.status}; it cannot be withdrawn.`);
    let done: { record: EscrowRecord; txHash?: string };
    try {
      done = await releaseBack(tx, escrow, record, withdrawEvidence(bidId));
    } catch (e) {
      return { status: 502, body: { error: `The escrow could not be released: ${(e as Error).message}. Try again.` } };
    }
    return {
      status: 200,
      body: { bid: { id: bidId.toString(), withdrawn: true }, escrow: escrowJson(done.record), txHash: done.txHash ?? null },
    };
  });
}

/**
 * `POST /api/requests/:id/cancel`: the buyer cancels an open request nobody has bid on (no funded bid in
 * the book). A funded deposit escrow is released in full to the buyer and the request becomes `cancelled`.
 * `actor` is the signed-in wallet (undefined only with simulated wallets); it must be the buyer.
 */
export async function cancelRequestApi(db: Db, escrow: EscrowPort, id: bigint, actor: string | undefined): Promise<ApiResult> {
  return withLock(db, lockKey(id), async (tx) => {
    const r = await getRequest(tx, id);
    if (!r) return notFound('Request');
    if (actor !== undefined && actor !== r.buyer) {
      return { status: 403, body: { error: 'Only the buyer who created this request can cancel it.' } };
    }
    if (r.status !== 'open') return bad(`This request is ${r.status}; it can no longer be cancelled.`);
    if ((await getClearingResult(tx, id)) !== undefined) return bad('This request has been cleared; it can no longer be cancelled.');
    const book = await fundedBids(tx, id);
    if (book.length > 0) {
      const n = book.length;
      return bad(`This request has ${n} bid${n === 1 ? '' : 's'}; it can only be cancelled before the first bid.`);
    }
    let deposit = r.depositEscrowId ? await getEscrowRecord(tx, r.depositEscrowId) : undefined;
    let txHash: string | undefined;
    if (deposit && deposit.status !== 'created') {
      try {
        const done = await releaseBack(tx, escrow, deposit, cancelEvidence(id));
        deposit = done.record;
        txHash = done.txHash;
      } catch (e) {
        return { status: 502, body: { error: `The deposit could not be released: ${(e as Error).message}. Try again.` } };
      }
    }
    const updated = await updateRequestStatus(tx, id, 'cancelled');
    return { status: 200, body: { request: requestJson(updated), deposit: escrowJson(deposit), txHash: txHash ?? null } };
  });
}

// ---------- clearing (E1-S3) ----------

/**
 * The deposit split at clearing (D21): fee to the platform, the rest of the price to the backers pro rata
 * (`distributePrice`), the excess back to the buyer. One entry per address; zero amounts dropped.
 */
export function depositSplit(
  price: bigint,
  deposit: bigint,
  shares: Share[],
  feeBps: number,
  platform: string,
  buyer: string,
): Distribution[] {
  const raw: Distribution[] = distributePrice(price, shares, feeBps, platform).map((t) => ({ to: t.to, amount: t.amount }));
  if (deposit > price) raw.push({ to: buyer, amount: deposit - price });
  const merged = new Map<string, bigint>();
  for (const d of raw) merged.set(d.to, (merged.get(d.to) ?? 0n) + d.amount);
  return [...merged].filter(([, amount]) => amount > 0n).map(([to, amount]) => ({ to, amount }));
}

type ClearingInputs = {
  requestId: bigint;
  buyer: string;
  templateId: string;
  limit: bigint;
  minFill: bigint;
  maxRateBps: number;
  termStart: number;
  termEnd: number;
  auctionEnd: number;
  deposit: bigint;
  feeBps: number;
  platform: string;
  bids: Bid[];
};

type StoredResult = ClearingResult & { depositSplit?: Distribution[] };

function clearingJson(rec: ClearingRecord) {
  return { requestId: rec.requestId.toString(), inputs: rec.inputs, result: rec.result, sha256: rec.sha256 };
}

const evidenceFor = (rec: ClearingRecord) => `clearing:${rec.requestId}:${rec.sha256}`;

type StepReport = { escrowId: string; action: string; ok: boolean; error?: string };

/**
 * Moves the escrows the clearing result says to move. Idempotent and resumable: every step checks the
 * escrow's state first, so a second call only does what the first one did not finish.
 * - not accepted (or unfilled) bid → resolver releases it to its backer;
 * - partially filled bid → stays whole until settlement (share = `shares.amount`, rest = unused capacity);
 * - deposit, cleared → resolver opens a dispute, the arbiter signs the D21 split (pending arbiter action);
 * - deposit, unfilled (or nothing to pay) → resolver releases it to the buyer.
 */
async function settleClearing(db: Db, escrow: EscrowPort, r: ProtectionRequestRecord, rec: ClearingRecord): Promise<StepReport[]> {
  const cfg = marketConfig();
  const evidence = evidenceFor(rec);
  const result = rec.result as { status: 'cleared' | 'unfilled'; depositSplit?: { to: string; amount: string }[] };
  const shares = new Map((await listShares(db, r.id)).map((s) => [s.bidId, s]));
  const escrows = await listEscrows(db, r.id);
  const report: StepReport[] = [];

  async function step(e: EscrowRecord, action: string, run: () => Promise<void>) {
    try {
      await run();
      report.push({ escrowId: e.contractId, action, ok: true });
    } catch (err) {
      report.push({ escrowId: e.contractId, action, ok: false, error: (err as Error).message });
    }
  }

  // Brings the database in line with the port before acting (a previous call may have died after the chain moved).
  async function sync(e: EscrowRecord): Promise<EscrowRecord> {
    const state = await escrow.get(e.contractId);
    if (state.status === e.status) return e;
    return updateEscrow(db, e.contractId, { status: state.status, funded: state.funded, ...(state.evidenceRef ? { evidenceRef: state.evidenceRef } : {}) });
  }

  async function release(e: EscrowRecord, action: string) {
    await step(e, action, async () => {
      const cur = await sync(e);
      if (cur.status !== 'funded') return;
      await escrow.releaseToReceiver(cur.contractId, evidence);
      const state = await escrow.get(cur.contractId);
      await updateEscrow(db, cur.contractId, { status: state.status, funded: state.funded, evidenceRef: evidence });
    });
  }

  for (const e of escrows.filter((x) => x.kind === 'bid')) {
    if (e.status === 'created') continue; // never funded: nothing to move
    const share = shares.get(e.bidId!);
    if (result.status === 'unfilled') await release(e, 'release_unfilled');
    else if (!share) await release(e, 'release_not_accepted');
    // Accepted in full or in part: held until settlement (see the comment above).
  }

  const deposit = escrows.find((x) => x.kind === 'deposit');
  if (deposit && deposit.status !== 'created') {
    const split = (result.depositSplit ?? []).map((d) => ({ to: d.to, amount: BigInt(d.amount) }));
    const onlyBuyer = split.length === 1 && split[0]!.to === r.buyer;
    if (result.status === 'unfilled' || onlyBuyer) {
      await release(deposit, 'release_deposit');
    } else {
      await step(deposit, 'dispute_deposit_split', async () => {
        let cur = await sync(deposit);
        const allowed = [cfg.platform, r.buyer, ...[...shares.values()].map((s) => s.backer)];
        if (cur.status === 'funded') {
          assertDistributions(split, cur.funded, allowed);
          // Adapters that enforce recipients on chain (D35) need the accepted backers registered before the dispute freezes them.
          await escrow.addParties?.(cur.contractId, [...new Set(split.map((d) => d.to))]);
          await escrow.openDispute(cur.contractId, evidence);
          cur = await updateEscrow(db, cur.contractId, { status: 'disputed', evidenceRef: evidence });
        }
        if (cur.status !== 'disputed') return;
        assertDistributions(split, cur.funded, allowed);
        await createArbiterAction(db, { requestId: r.id, escrowId: cur.contractId, purpose: 'deposit_split', distributions: split, evidenceRef: evidence });
      });
    }
  }
  return report;
}

/**
 * `POST /api/requests/:id/clear`: anyone may call it once `now ≥ auctionEnd`. Runs `clear()` over the
 * funded bids, stores inputs + result + SHA-256 of their canonical JSON, records the protection and its
 * shares, then moves the escrows. Idempotent: a second call returns the stored result and only finishes
 * escrow steps that did not complete.
 */
export async function clearApi(db: Db, escrow: EscrowPort, id: bigint, nowSeconds: number): Promise<ApiResult> {
  const cfg = marketConfig();
  return withLock(db, lockKey(id), async (tx) => {
    const r = await getRequest(tx, id);
    if (!r) return notFound('Request');
    let rec = await getClearingResult(tx, id);
    const already = rec !== undefined;
    if (!rec) {
      if (r.status !== 'open') return bad(`This request is ${r.status}; there is nothing to clear.`);
      if (nowSeconds < r.auctionEnd) {
        return bad(`The auction is still running; it can be cleared from ${new Date(r.auctionEnd * 1000).toISOString()}.`);
      }
      const bids = (await fundedBids(tx, id)).map(({ bid }) => coreBid(bid));
      const req = auctionRequest(r);
      const deposit = maxPriceDeposit(req);
      const inputs: ClearingInputs = {
        requestId: r.id,
        buyer: r.buyer,
        templateId: r.templateId,
        limit: r.limit,
        minFill: r.minFill,
        maxRateBps: r.maxRateBps,
        termStart: r.termStart,
        termEnd: r.termEnd,
        auctionEnd: r.auctionEnd,
        deposit,
        feeBps: cfg.feeBps,
        platform: cfg.platform,
        bids,
      };
      const cleared = clear(req, r.buyer, bids);
      const result: StoredResult =
        cleared.status === 'cleared'
          ? { ...cleared, depositSplit: depositSplit(cleared.price, deposit, cleared.shares, cfg.feeBps, cfg.platform, r.buyer) }
          : cleared;
      rec = await saveClearingResult(tx, id, inputs, result);
      if (cleared.status === 'cleared') {
        await createProtection(tx, {
          requestId: id,
          filledLimit: cleared.filledLimit,
          clearingRateBps: cleared.clearingRateBps,
          price: cleared.price,
          shares: cleared.shares.map((s) => ({ backer: s.backer, bidId: s.bidId, amount: s.amount })),
        });
      }
      await updateRequestStatus(tx, id, cleared.status);
      logEvent(cleared.status === 'cleared' ? 'auction.cleared' : 'auction.unfilled', {
        protectionId: id,
        status: cleared.status,
        evidenceRef: rec.sha256,
        ...(cleared.status === 'cleared' ? { amount: cleared.filledLimit } : {}),
      });
    }
    const settlement = await settleClearing(tx, escrow, r, rec);
    return { status: already ? 200 : 201, body: { clearing: clearingJson(rec), settlement } };
  });
}

/** `GET /api/requests/:id/clearing`: the published canonical inputs, result and SHA-256 (SPEC §1 invariant 6). */
export async function getClearingApi(db: Db, id: bigint): Promise<ApiResult> {
  const rec = await getClearingResult(db, id);
  if (!rec) return notFound('Clearing result');
  return { status: 200, body: clearingJson(rec) };
}

