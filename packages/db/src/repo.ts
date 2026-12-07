// Repository functions over the D26 schema. They speak the SPEC §3 shapes: money as bigint,
// rates and measured values as integer numbers, instants as unix seconds.
//
// Bids, shares, clearing results and outcomes are write-once (locked capacity, determinism and
// evidence; SPEC §1), so they have create and read functions but no update.
import { createHash } from 'node:crypto';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import * as schema from './schema';
import { arbiterActions, bids, clearingResults, disputes, escrows, outcomes, protections, requests, settings, shares } from './schema';

// Any Drizzle Postgres database built with this schema (PGlite in tests, hosted Postgres later).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = PgDatabase<any, typeof schema>;

export type RequestStatus = (typeof schema.requestStatus.enumValues)[number];
export type ExposureKind = (typeof schema.exposureKind.enumValues)[number];
export type ProtectionStatus = (typeof schema.protectionStatus.enumValues)[number];
export type EscrowKind = (typeof schema.escrowKind.enumValues)[number];
export type EscrowStatus = (typeof schema.escrowStatus.enumValues)[number];
export type ArbiterActionStatus = (typeof schema.arbiterActionStatus.enumValues)[number];

export type Attestation = { verifier: string; level: 1; capValue: bigint; expiresAt: number; sig: string };

export type NewProtectionRequest = {
  buyer: string;
  templateId: string;
  templateVersion: number;
  latMicro: number; // int32 micro-degrees, as on chain
  lonMicro: number;
  params: Record<string, number>;
  threshold?: number;
  limit: bigint;
  minFill: bigint;
  maxRateBps: number;
  termStart: number;
  termEnd: number;
  auctionEnd: number;
  depositEscrowId: string | null; // null until the deposit escrow exists (D21, E1-S3)
  exposure: { kind: ExposureKind; declaredValue: bigint; attestation?: Attestation };
  /** Created while the demo clock was on (D29); defaults to false. */
  replay?: boolean;
  /** A demo request of the test view (D36); defaults to false. */
  demo?: boolean;
};

export type ProtectionRequestRecord = NewProtectionRequest & { id: bigint; status: RequestStatus; replay: boolean; demo: boolean };

export type NewBid = { requestId: bigint; backer: string; capacity: bigint; rateBps: number; placedAt: number };
export type BidRecord = NewBid & { id: bigint };

export type ShareRecord = { backer: string; bidId: bigint; amount: bigint };

export type Outcome = {
  triggered: boolean;
  observedValue?: number;
  windowStartUtc?: string;
  windowEndUtc?: string;
  evidenceRef: string;
  dataVersion: string;
  dataSha256: string;
  retrievedAtUtc: string;
  postedAt: number;
};

/** A stored outcome plus the end of its dispute window (unix seconds), fixed when it was posted. */
export type OutcomeRecord = Outcome & { disputeWindowEndsAt?: number };

export type NewProtection = {
  requestId: bigint;
  filledLimit: bigint;
  clearingRateBps: number;
  price: bigint;
  shares: ShareRecord[];
};

export type ProtectionRecord = NewProtection & { status: ProtectionStatus; outcome?: OutcomeRecord };

export type NewEscrow = {
  contractId: string;
  kind: EscrowKind;
  requestId: bigint;
  bidId?: bigint;
  funder: string;
  buyer: string;
  resolver: string;
  platform: string;
  amount: bigint;
};

export type EscrowRecord = NewEscrow & { funded: bigint; status: EscrowStatus; evidenceRef?: string };

export type ClearingRecord = { requestId: bigint; inputs: unknown; result: unknown; sha256: string };

// ---------- helpers ----------

const toDate = (unixSeconds: number): Date => {
  assertInt(unixSeconds, 'timestamp');
  return new Date(unixSeconds * 1000);
};
const toUnix = (d: Date): number => Math.floor(d.getTime() / 1000);

function assertInt(v: number | undefined, field: string): void {
  if (v !== undefined && !Number.isSafeInteger(v)) throw new Error(`${field} must be an integer, got ${v}`);
}

const opt = <T>(v: T | null): T | undefined => (v === null ? undefined : v);

/** Canonical JSON: object keys sorted, bigint written as a decimal string, undefined fields dropped. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalize(value));
}

function normalize(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map((v) => (v === undefined ? null : normalize(v)));
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = normalize(v);
    }
    return out;
  }
  return value;
}

export const sha256Hex = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');

function one<T>(rows: T[], what: string): T {
  const row = rows[0];
  if (!row) throw new Error(`${what} not found`);
  return row;
}

// ---------- requests ----------

type RequestRow = typeof requests.$inferSelect;

function requestFromRow(r: RequestRow): ProtectionRequestRecord {
  const exposure: ProtectionRequestRecord['exposure'] = { kind: r.exposureKind, declaredValue: r.exposureDeclaredValue };
  if (r.attestationVerifier !== null) {
    exposure.attestation = {
      verifier: r.attestationVerifier,
      level: 1,
      capValue: r.attestationCapValue!,
      expiresAt: toUnix(r.attestationExpiresAt!),
      sig: r.attestationSig!,
    };
  }
  const rec: ProtectionRequestRecord = {
    id: r.id,
    buyer: r.buyer,
    templateId: r.templateId,
    templateVersion: r.templateVersion,
    latMicro: r.latMicro,
    lonMicro: r.lonMicro,
    params: r.params,
    limit: r.limit,
    minFill: r.minFill,
    maxRateBps: r.maxRateBps,
    termStart: toUnix(r.termStart),
    termEnd: toUnix(r.termEnd),
    auctionEnd: toUnix(r.auctionEnd),
    depositEscrowId: r.depositEscrowId,
    exposure,
    status: r.status,
    replay: r.replay,
    demo: r.demo,
  };
  if (r.threshold !== null) rec.threshold = r.threshold;
  return rec;
}

export async function createRequest(db: Db, req: NewProtectionRequest): Promise<ProtectionRequestRecord> {
  assertInt(req.templateVersion, 'templateVersion');
  assertInt(req.latMicro, 'latMicro');
  assertInt(req.lonMicro, 'lonMicro');
  assertInt(req.threshold, 'threshold');
  assertInt(req.maxRateBps, 'maxRateBps');
  for (const [k, v] of Object.entries(req.params)) assertInt(v, `params.${k}`);
  const a = req.exposure.attestation;
  const rows = await db
    .insert(requests)
    .values({
      buyer: req.buyer,
      templateId: req.templateId,
      templateVersion: req.templateVersion,
      latMicro: req.latMicro,
      lonMicro: req.lonMicro,
      params: req.params,
      threshold: req.threshold ?? null,
      limit: req.limit,
      minFill: req.minFill,
      maxRateBps: req.maxRateBps,
      termStart: toDate(req.termStart),
      termEnd: toDate(req.termEnd),
      auctionEnd: toDate(req.auctionEnd),
      depositEscrowId: req.depositEscrowId,
      exposureKind: req.exposure.kind,
      exposureDeclaredValue: req.exposure.declaredValue,
      attestationVerifier: a?.verifier ?? null,
      attestationLevel: a?.level ?? null,
      attestationCapValue: a?.capValue ?? null,
      attestationExpiresAt: a ? toDate(a.expiresAt) : null,
      attestationSig: a?.sig ?? null,
      replay: req.replay ?? false,
      demo: req.demo ?? false,
    })
    .returning();
  return requestFromRow(one(rows, 'inserted request'));
}

export async function getRequest(db: Db, id: bigint): Promise<ProtectionRequestRecord | undefined> {
  const rows = await db.select().from(requests).where(eq(requests.id, id));
  return rows[0] ? requestFromRow(rows[0]) : undefined;
}

export async function listRequestsByStatus(db: Db, status: RequestStatus): Promise<ProtectionRequestRecord[]> {
  const rows = await db.select().from(requests).where(eq(requests.status, status)).orderBy(asc(requests.id));
  return rows.map(requestFromRow);
}

/** One of a wallet's active limits: an open request (its full limit) or an active protection (its filled limit). */
export type ActiveLimitRecord = { requestId: bigint; templateId: string; latMicro: number; lonMicro: number; limit: bigint };

/**
 * The wallet's open requests and active protections, as the D24 exposure check needs them.
 * `buyer` is compared exactly (Stellar G… addresses are upper case).
 */
export async function listActiveLimitsByBuyer(db: Db, buyer: string): Promise<ActiveLimitRecord[]> {
  const open = await db
    .select({ requestId: requests.id, templateId: requests.templateId, latMicro: requests.latMicro, lonMicro: requests.lonMicro, limit: requests.limit })
    .from(requests)
    .where(and(eq(requests.buyer, buyer), eq(requests.status, 'open')))
    .orderBy(asc(requests.id));
  const active = await db
    .select({ requestId: requests.id, templateId: requests.templateId, latMicro: requests.latMicro, lonMicro: requests.lonMicro, limit: protections.filledLimit })
    .from(protections)
    .innerJoin(requests, eq(protections.requestId, requests.id))
    .where(and(eq(requests.buyer, buyer), eq(protections.status, 'active')))
    .orderBy(asc(requests.id));
  return [...open, ...active];
}

/**
 * Runs `fn` in a transaction holding a lock on this buyer, so the D24 exposure check and the insert
 * that depends on it cannot interleave with another request from the same wallet.
 * The lock is released at commit or rollback; an error thrown by `fn` rolls the transaction back.
 */
export async function withBuyerLock<T>(db: Db, buyer: string, fn: (tx: Db) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${buyer}))`);
    return fn(tx);
  });
}

/**
 * Runs `fn` in a transaction holding an advisory lock on `key` (e.g. `request:12`), so work on the same
 * key from two calls cannot interleave. Released at commit or rollback.
 */
export async function withLock<T>(db: Db, key: string, fn: (tx: Db) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
    return fn(tx);
  });
}

/** Every wallet's open requests and active protections on one template (SPEC §9 screen 3: "Active protection within 100 m"). */
export async function listActiveLimitsByTemplate(db: Db, templateId: string): Promise<ActiveLimitRecord[]> {
  const open = await db
    .select({ requestId: requests.id, templateId: requests.templateId, latMicro: requests.latMicro, lonMicro: requests.lonMicro, limit: requests.limit })
    .from(requests)
    .where(and(eq(requests.templateId, templateId), eq(requests.status, 'open')))
    .orderBy(asc(requests.id));
  const active = await db
    .select({ requestId: requests.id, templateId: requests.templateId, latMicro: requests.latMicro, lonMicro: requests.lonMicro, limit: protections.filledLimit })
    .from(protections)
    .innerJoin(requests, eq(protections.requestId, requests.id))
    .where(and(eq(requests.templateId, templateId), eq(protections.status, 'active')))
    .orderBy(asc(requests.id));
  return [...open, ...active];
}

/** Sets the buyer's deposit escrow (D21) once it is created. */
export async function setDepositEscrowId(db: Db, id: bigint, depositEscrowId: string): Promise<ProtectionRequestRecord> {
  const rows = await db.update(requests).set({ depositEscrowId }).where(eq(requests.id, id)).returning();
  return requestFromRow(one(rows, `request ${id}`));
}

export async function updateRequestStatus(db: Db, id: bigint, status: RequestStatus): Promise<ProtectionRequestRecord> {
  const rows = await db.update(requests).set({ status }).where(eq(requests.id, id)).returning();
  return requestFromRow(one(rows, `request ${id}`));
}

// ---------- bids ----------

type BidRow = typeof bids.$inferSelect;

const bidFromRow = (b: BidRow): BidRecord => ({
  id: b.id,
  requestId: b.requestId,
  backer: b.backer,
  capacity: b.capacity,
  rateBps: b.rateBps,
  placedAt: toUnix(b.placedAt),
});

export async function createBid(db: Db, bid: NewBid): Promise<BidRecord> {
  assertInt(bid.rateBps, 'rateBps');
  const rows = await db
    .insert(bids)
    .values({ ...bid, placedAt: toDate(bid.placedAt) })
    .returning();
  return bidFromRow(one(rows, 'inserted bid'));
}

export async function getBid(db: Db, id: bigint): Promise<BidRecord | undefined> {
  const rows = await db.select().from(bids).where(eq(bids.id, id));
  return rows[0] ? bidFromRow(rows[0]) : undefined;
}

export async function listBids(db: Db, requestId: bigint): Promise<BidRecord[]> {
  const rows = await db.select().from(bids).where(eq(bids.requestId, requestId)).orderBy(asc(bids.id));
  return rows.map(bidFromRow);
}

// ---------- protections, shares, outcomes ----------

/** Records a cleared protection and its shares in one transaction. */
export async function createProtection(db: Db, p: NewProtection): Promise<ProtectionRecord> {
  assertInt(p.clearingRateBps, 'clearingRateBps');
  await db.transaction(async (tx) => {
    await tx.insert(protections).values({
      requestId: p.requestId,
      filledLimit: p.filledLimit,
      clearingRateBps: p.clearingRateBps,
      price: p.price,
    });
    if (p.shares.length > 0) {
      await tx.insert(shares).values(p.shares.map((s) => ({ requestId: p.requestId, ...s })));
    }
  });
  return (await getProtection(db, p.requestId))!;
}

export async function getProtection(db: Db, requestId: bigint): Promise<ProtectionRecord | undefined> {
  const rows = await db.select().from(protections).where(eq(protections.requestId, requestId));
  const p = rows[0];
  if (!p) return undefined;
  const rec: ProtectionRecord = {
    requestId: p.requestId,
    filledLimit: p.filledLimit,
    clearingRateBps: p.clearingRateBps,
    price: p.price,
    shares: await listShares(db, requestId),
    status: p.status,
  };
  const outcome = await getOutcome(db, requestId);
  if (outcome) rec.outcome = outcome;
  return rec;
}

export async function updateProtectionStatus(db: Db, requestId: bigint, status: ProtectionStatus): Promise<ProtectionRecord> {
  const rows = await db.update(protections).set({ status }).where(eq(protections.requestId, requestId)).returning();
  one(rows, `protection ${requestId}`);
  return (await getProtection(db, requestId))!;
}

/** Protections in request order, optionally filtered by status. */
export async function listProtections(db: Db, status?: ProtectionStatus): Promise<ProtectionRecord[]> {
  const rows = await db
    .select({ requestId: protections.requestId })
    .from(protections)
    .where(status ? eq(protections.status, status) : undefined)
    .orderBy(asc(protections.requestId));
  const out: ProtectionRecord[] = [];
  for (const r of rows) out.push((await getProtection(db, r.requestId))!);
  return out;
}

export async function listShares(db: Db, requestId: bigint): Promise<ShareRecord[]> {
  const rows = await db
    .select({ backer: shares.backer, bidId: shares.bidId, amount: shares.amount })
    .from(shares)
    .where(eq(shares.requestId, requestId))
    .orderBy(asc(shares.id));
  return rows;
}

type OutcomeRow = typeof outcomes.$inferSelect;

function outcomeFromRow(o: OutcomeRow): OutcomeRecord {
  const rec: OutcomeRecord = {
    triggered: o.triggered,
    evidenceRef: o.evidenceRef,
    dataVersion: o.dataVersion,
    dataSha256: o.dataSha256,
    retrievedAtUtc: o.retrievedAtUtc,
    postedAt: toUnix(o.postedAt),
  };
  const observedValue = opt(o.observedValue);
  const windowStartUtc = opt(o.windowStartUtc);
  const windowEndUtc = opt(o.windowEndUtc);
  if (observedValue !== undefined) rec.observedValue = observedValue;
  if (windowStartUtc !== undefined) rec.windowStartUtc = windowStartUtc;
  if (windowEndUtc !== undefined) rec.windowEndUtc = windowEndUtc;
  if (o.disputeWindowEndsAt !== null) rec.disputeWindowEndsAt = toUnix(o.disputeWindowEndsAt);
  return rec;
}

/** Stores an outcome once (write-once evidence); `disputeWindowEndsAt` is unix seconds. */
export async function postOutcome(db: Db, requestId: bigint, o: Outcome, disputeWindowEndsAt?: number): Promise<OutcomeRecord> {
  assertInt(o.observedValue, 'observedValue');
  const rows = await db
    .insert(outcomes)
    .values({
      requestId,
      triggered: o.triggered,
      observedValue: o.observedValue ?? null,
      windowStartUtc: o.windowStartUtc ?? null,
      windowEndUtc: o.windowEndUtc ?? null,
      evidenceRef: o.evidenceRef,
      dataVersion: o.dataVersion,
      dataSha256: o.dataSha256,
      retrievedAtUtc: o.retrievedAtUtc,
      postedAt: toDate(o.postedAt),
      disputeWindowEndsAt: disputeWindowEndsAt === undefined ? null : toDate(disputeWindowEndsAt),
    })
    .returning();
  return outcomeFromRow(one(rows, 'inserted outcome'));
}

export async function getOutcome(db: Db, requestId: bigint): Promise<OutcomeRecord | undefined> {
  const rows = await db.select().from(outcomes).where(eq(outcomes.requestId, requestId));
  return rows[0] ? outcomeFromRow(rows[0]) : undefined;
}

// ---------- escrows ----------

type EscrowRow = typeof escrows.$inferSelect;

function escrowFromRow(e: EscrowRow): EscrowRecord {
  const rec: EscrowRecord = {
    contractId: e.contractId,
    kind: e.kind,
    requestId: e.requestId,
    funder: e.funder,
    buyer: e.buyer,
    resolver: e.resolver,
    platform: e.platform,
    amount: e.amount,
    funded: e.funded,
    status: e.status,
  };
  if (e.bidId !== null) rec.bidId = e.bidId;
  if (e.evidenceRef !== null) rec.evidenceRef = e.evidenceRef;
  return rec;
}

export async function createEscrow(db: Db, e: NewEscrow): Promise<EscrowRecord> {
  if ((e.kind === 'bid') !== (e.bidId !== undefined)) throw new Error('a bid escrow needs bidId; a deposit escrow has none');
  const rows = await db
    .insert(escrows)
    .values({ ...e, bidId: e.bidId ?? null })
    .returning();
  return escrowFromRow(one(rows, 'inserted escrow'));
}

export async function getEscrow(db: Db, contractId: string): Promise<EscrowRecord | undefined> {
  const rows = await db.select().from(escrows).where(eq(escrows.contractId, contractId));
  return rows[0] ? escrowFromRow(rows[0]) : undefined;
}

/** The escrow a bid funded (D19), if any. */
export async function getEscrowByBid(db: Db, bidId: bigint): Promise<EscrowRecord | undefined> {
  const rows = await db.select().from(escrows).where(eq(escrows.bidId, bidId));
  return rows[0] ? escrowFromRow(rows[0]) : undefined;
}

export async function listEscrows(db: Db, requestId: bigint): Promise<EscrowRecord[]> {
  const rows = await db.select().from(escrows).where(eq(escrows.requestId, requestId)).orderBy(asc(escrows.createdAt), asc(escrows.contractId));
  return rows.map(escrowFromRow);
}

/** Mirrors what the chain reports for an escrow (funding, release, payout). */
export async function updateEscrow(
  db: Db,
  contractId: string,
  patch: { funded?: bigint; status?: EscrowStatus; evidenceRef?: string },
): Promise<EscrowRecord> {
  const rows = await db.update(escrows).set(patch).where(eq(escrows.contractId, contractId)).returning();
  return escrowFromRow(one(rows, `escrow ${contractId}`));
}

// ---------- clearing results ----------

/**
 * Stores clearing inputs and result as canonical JSON (bigint as decimal strings) with the
 * SHA-256 of `canonicalJson({ inputs, result })`, so anyone can recompute it.
 */
export async function saveClearingResult(db: Db, requestId: bigint, inputs: unknown, result: unknown): Promise<ClearingRecord> {
  const inputsJson = normalize(inputs);
  const resultJson = normalize(result);
  const sha256 = sha256Hex(canonicalJson({ inputs: inputsJson, result: resultJson }));
  const rows = await db.insert(clearingResults).values({ requestId, inputs: inputsJson, result: resultJson, sha256 }).returning();
  const r = one(rows, 'inserted clearing result');
  return { requestId: r.requestId, inputs: r.inputs, result: r.result, sha256: r.sha256 };
}

export async function getClearingResult(db: Db, requestId: bigint): Promise<ClearingRecord | undefined> {
  const rows = await db.select().from(clearingResults).where(eq(clearingResults.requestId, requestId));
  const r = rows[0];
  return r ? { requestId: r.requestId, inputs: r.inputs, result: r.result, sha256: r.sha256 } : undefined;
}

// ---------- arbiter actions (D22) ----------

export type ArbiterDistribution = { to: string; amount: bigint };

export type NewArbiterAction = {
  requestId: bigint;
  escrowId: string;
  purpose: string; // 'deposit_split' (D21), 'payout' (§7), …
  distributions: ArbiterDistribution[];
  evidenceRef: string;
};

export type ArbiterActionRecord = NewArbiterAction & { id: bigint; status: ArbiterActionStatus; txHash?: string; createdAt: number; submittedAt?: number };

type ArbiterActionRow = typeof arbiterActions.$inferSelect;

function arbiterActionFromRow(r: ArbiterActionRow): ArbiterActionRecord {
  const rec: ArbiterActionRecord = {
    id: r.id,
    requestId: r.requestId,
    escrowId: r.escrowId,
    purpose: r.purpose,
    distributions: r.distributions.map((d) => ({ to: d.to, amount: BigInt(d.amount) })),
    evidenceRef: r.evidenceRef,
    status: r.status,
    createdAt: toUnix(r.createdAt),
  };
  if (r.txHash !== null) rec.txHash = r.txHash;
  if (r.submittedAt !== null) rec.submittedAt = toUnix(r.submittedAt);
  return rec;
}

/**
 * Records a resolution the arbiter must sign. Idempotent: a second call for the same escrow and purpose
 * returns the existing action unchanged.
 */
export async function createArbiterAction(db: Db, a: NewArbiterAction): Promise<ArbiterActionRecord> {
  const inserted = await db
    .insert(arbiterActions)
    .values({ ...a, distributions: a.distributions.map((d) => ({ to: d.to, amount: d.amount.toString() })) })
    .onConflictDoNothing({ target: [arbiterActions.escrowId, arbiterActions.purpose] })
    .returning();
  if (inserted[0]) return arbiterActionFromRow(inserted[0]);
  const rows = await db
    .select()
    .from(arbiterActions)
    .where(and(eq(arbiterActions.escrowId, a.escrowId), eq(arbiterActions.purpose, a.purpose)));
  return arbiterActionFromRow(one(rows, `arbiter action ${a.escrowId}/${a.purpose}`));
}

export async function getArbiterAction(db: Db, id: bigint): Promise<ArbiterActionRecord | undefined> {
  const rows = await db.select().from(arbiterActions).where(eq(arbiterActions.id, id));
  return rows[0] ? arbiterActionFromRow(rows[0]) : undefined;
}

/** Arbiter actions, oldest first, optionally filtered by status and request. */
export async function listArbiterActions(
  db: Db,
  filter: { status?: ArbiterActionStatus; requestId?: bigint } = {},
): Promise<ArbiterActionRecord[]> {
  const conds = [];
  if (filter.status) conds.push(eq(arbiterActions.status, filter.status));
  if (filter.requestId !== undefined) conds.push(eq(arbiterActions.requestId, filter.requestId));
  const rows = await db
    .select()
    .from(arbiterActions)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(asc(arbiterActions.id));
  return rows.map(arbiterActionFromRow);
}

/** Marks an action as signed by the arbiter and submitted on chain. */
export async function markArbiterActionSubmitted(db: Db, id: bigint, txHash: string): Promise<ArbiterActionRecord> {
  const rows = await db
    .update(arbiterActions)
    .set({ status: 'submitted', txHash, submittedAt: new Date() })
    .where(and(eq(arbiterActions.id, id), eq(arbiterActions.status, 'pending')))
    .returning();
  return arbiterActionFromRow(one(rows, `pending arbiter action ${id}`));
}

/** Pending arbiter actions, oldest first. */
export async function listPendingArbiterActions(db: Db): Promise<ArbiterActionRecord[]> {
  return listArbiterActions(db, { status: 'pending' });
}

/** Cancels a pending action (e.g. superseded before the arbiter signed). */
export async function cancelArbiterAction(db: Db, id: bigint): Promise<ArbiterActionRecord> {
  const rows = await db
    .update(arbiterActions)
    .set({ status: 'cancelled' })
    .where(and(eq(arbiterActions.id, id), eq(arbiterActions.status, 'pending')))
    .returning();
  return arbiterActionFromRow(one(rows, `pending arbiter action ${id}`));
}

// ---------- settings (D29 demo clock) ----------

/** The test-network demo clock: when enabled, the app's rule clock is real time + offsetSeconds. */
export type DemoClockSetting = { enabled: boolean; offsetSeconds: number; updatedAt?: number };

const DEMO_CLOCK_KEY = 'demo_clock';

/** The stored demo clock; off with no offset when nothing is stored. */
export async function getDemoClockSetting(db: Db): Promise<DemoClockSetting> {
  const rows = await db.select().from(settings).where(eq(settings.key, DEMO_CLOCK_KEY));
  const row = rows[0];
  if (!row) return { enabled: false, offsetSeconds: 0 };
  const v = row.value as { enabled?: unknown; offsetSeconds?: unknown };
  const offsetSeconds = typeof v.offsetSeconds === 'number' && Number.isSafeInteger(v.offsetSeconds) ? v.offsetSeconds : 0;
  return { enabled: v.enabled === true, offsetSeconds, updatedAt: toUnix(row.updatedAt) };
}

export async function setDemoClockSetting(db: Db, s: { enabled: boolean; offsetSeconds: number }): Promise<DemoClockSetting> {
  assertInt(s.offsetSeconds, 'offsetSeconds');
  const value = { enabled: s.enabled, offsetSeconds: s.offsetSeconds };
  const rows = await db
    .insert(settings)
    .values({ key: DEMO_CLOCK_KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: sql`now()` } })
    .returning();
  const row = one(rows, 'demo clock setting');
  return { ...value, updatedAt: toUnix(row.updatedAt) };
}

// ---------- disputes (E4-S4) ----------

export type DisputeStatus = (typeof schema.disputeStatus.enumValues)[number];

export type NewDispute = { requestId: bigint; text: string; url?: string; fileSha256?: string; submittedBy?: string; submittedAt: number };

export type DisputeRecord = NewDispute & { id: bigint; status: DisputeStatus; resolvedAt?: number };

type DisputeRow = typeof disputes.$inferSelect;

function disputeFromRow(d: DisputeRow): DisputeRecord {
  const rec: DisputeRecord = { id: d.id, requestId: d.requestId, text: d.text, status: d.status, submittedAt: toUnix(d.submittedAt) };
  if (d.url !== null) rec.url = d.url;
  if (d.fileSha256 !== null) rec.fileSha256 = d.fileSha256;
  if (d.submittedBy !== null) rec.submittedBy = d.submittedBy;
  if (d.resolvedAt !== null) rec.resolvedAt = toUnix(d.resolvedAt);
  return rec;
}

/** Stores a challenge to a posted outcome. The caller checks the dispute window. */
export async function createDispute(db: Db, d: NewDispute): Promise<DisputeRecord> {
  const rows = await db
    .insert(disputes)
    .values({
      requestId: d.requestId,
      text: d.text,
      url: d.url ?? null,
      fileSha256: d.fileSha256 ?? null,
      submittedBy: d.submittedBy ?? null,
      submittedAt: toDate(d.submittedAt),
    })
    .returning();
  return disputeFromRow(one(rows, 'inserted dispute'));
}

/** Challenges of one protection, oldest first. */
export async function listDisputes(db: Db, requestId: bigint): Promise<DisputeRecord[]> {
  const rows = await db.select().from(disputes).where(eq(disputes.requestId, requestId)).orderBy(asc(disputes.id));
  return rows.map(disputeFromRow);
}

/** Closes every open challenge of a protection with the arbiter's decision. Returns the closed ones. */
export async function resolveOpenDisputes(db: Db, requestId: bigint, status: 'dismissed' | 'upheld', resolvedAt: number): Promise<DisputeRecord[]> {
  const rows = await db
    .update(disputes)
    .set({ status, resolvedAt: toDate(resolvedAt) })
    .where(and(eq(disputes.requestId, requestId), eq(disputes.status, 'open')))
    .returning();
  return rows.map(disputeFromRow);
}
