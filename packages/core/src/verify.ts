// Independent verification of a published clearing (SOL-H03, D10, SPEC §1 invariant 6). Browser-safe: no Node
// built-ins. The caller supplies SHA-256 (Web Crypto in the browser, node:crypto in the CLI), so the verdict is
// computed by whoever runs this code, never taken from Parasol's server.
import { clear, protectionPrice, type Bid, type ClearingResult, type Share } from './auction';
import type { Distribution } from './escrow';
import { distributePrice } from './settlement';

/** Canonical JSON: object keys sorted, bigint as a decimal string, undefined fields dropped (same as @parasol/db). */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalizeJson(value));
}

export function normalizeJson(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map((v) => (v === undefined ? null : normalizeJson(v)));
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = normalizeJson(v);
    }
    return out;
  }
  return value;
}

/**
 * The deposit split at clearing (D21): fee to the platform, the rest of the price to the backers pro rata
 * (`distributePrice`), the excess back to the buyer. One entry per address; zero amounts dropped.
 */
export function depositSplit(price: bigint, deposit: bigint, shares: Share[], feeBps: number, platform: string, buyer: string): Distribution[] {
  const raw: Distribution[] = distributePrice(price, shares, feeBps, platform).map((t) => ({ to: t.to, amount: t.amount }));
  if (deposit > price) raw.push({ to: buyer, amount: deposit - price });
  const merged = new Map<string, bigint>();
  for (const d of raw) merged.set(d.to, (merged.get(d.to) ?? 0n) + d.amount);
  return [...merged].filter(([, amount]) => amount > 0n).map(([to, amount]) => ({ to, amount }));
}

/** The clearing inputs Parasol publishes (`GET /api/requests/:id/clearing`), with money as bigint. */
export type ClearingInputs = {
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

export type StoredClearingResult = ClearingResult & { depositSplit?: Distribution[] };

export type PublishedClearing = { requestId?: string; inputs: unknown; result: unknown; sha256: string };

const big = (v: unknown, field: string): bigint => {
  if (typeof v === 'string' && /^-?\d+$/.test(v)) return BigInt(v);
  if (typeof v === 'number' && Number.isSafeInteger(v)) return BigInt(v);
  throw new Error(`inputs.${field} must be an integer amount`);
};
const int = (v: unknown, field: string): number => {
  if (typeof v === 'number' && Number.isSafeInteger(v)) return v;
  throw new Error(`inputs.${field} must be an integer`);
};
const str = (v: unknown, field: string): string => {
  if (typeof v === 'string') return v;
  throw new Error(`inputs.${field} must be a string`);
};

/** Reads published (JSON) clearing inputs back into typed values. Throws on anything malformed. */
export function parseClearingInputs(json: unknown): ClearingInputs {
  if (json === null || typeof json !== 'object') throw new Error('inputs must be an object');
  const o = json as Record<string, unknown>;
  if (!Array.isArray(o.bids)) throw new Error('inputs.bids must be an array');
  return {
    requestId: big(o.requestId, 'requestId'),
    buyer: str(o.buyer, 'buyer'),
    templateId: str(o.templateId, 'templateId'),
    limit: big(o.limit, 'limit'),
    minFill: big(o.minFill, 'minFill'),
    maxRateBps: int(o.maxRateBps, 'maxRateBps'),
    termStart: int(o.termStart, 'termStart'),
    termEnd: int(o.termEnd, 'termEnd'),
    auctionEnd: int(o.auctionEnd, 'auctionEnd'),
    deposit: big(o.deposit, 'deposit'),
    feeBps: int(o.feeBps, 'feeBps'),
    platform: str(o.platform, 'platform'),
    bids: o.bids.map((b, i) => {
      if (b === null || typeof b !== 'object') throw new Error(`inputs.bids[${i}] must be an object`);
      const x = b as Record<string, unknown>;
      return {
        id: big(x.id, `bids[${i}].id`),
        backer: str(x.backer, `bids[${i}].backer`),
        capacity: big(x.capacity, `bids[${i}].capacity`),
        rateBps: int(x.rateBps, `bids[${i}].rateBps`),
        placedAt: int(x.placedAt, `bids[${i}].placedAt`),
      };
    }),
  };
}

/** Runs the market rules over the inputs: `clear()`, then the D21 deposit split when cleared. */
export function computeClearing(inputs: ClearingInputs): StoredClearingResult {
  const cleared = clear(inputs, inputs.buyer, inputs.bids);
  if (cleared.status !== 'cleared') return cleared;
  return { ...cleared, depositSplit: depositSplit(cleared.price, inputs.deposit, cleared.shares, inputs.feeBps, inputs.platform, inputs.buyer) };
}

/** The published hash of a clearing: SHA-256 of `canonicalJson({ inputs, result })`, given a SHA-256 of UTF-8 text. */
export const clearingCommitment = (inputs: unknown, result: unknown, sha256Hex: (s: string) => Promise<string> | string) =>
  Promise.resolve(sha256Hex(canonicalJson({ inputs, result })));

/** What each check covers. Completeness and on-chain enforcement are not checkable from the published data. */
export type CheckKey = 'commitment' | 'status' | 'rate' | 'accepted' | 'partial' | 'filled' | 'price' | 'allocation' | 'rules';
export type Check = { key: CheckKey; ok: boolean; detail?: string };

export type Verification = {
  /** True only when every check passes. */
  ok: boolean;
  /** SHA-256 over the inputs and result as given. */
  computedCommitment: string;
  publishedCommitment: string;
  checks: Check[];
  /** The result recomputed from the inputs alone, or null when the inputs cannot be read. */
  recomputed: unknown;
  /** Set when the inputs cannot be read or the market rules reject them. */
  error?: string;
};

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b);
const sharesKey = (v: unknown) => arr(v).map((s) => `${String(obj(s).bidId)}:${String(obj(s).backer)}`).sort();

/**
 * Rules checked straight from the published numbers, without `clear()`: every accepted bid asks at most the
 * clearing rate and gets at most its capacity; only the marginal (highest-rate) accepted bid may be partly
 * filled; every bid left out asks at least the clearing rate; the shares sum to the filled limit, at most the
 * limit; the price follows SPEC §6 step 5. Returns the first broken rule, or undefined.
 */
function ruleViolation(inputs: ClearingInputs, result: Json): string | undefined {
  if (result.status !== 'cleared') return undefined;
  const rate = Number(result.clearingRateBps);
  const shares = arr(result.shares).map((s) => ({ bidId: String(obj(s).bidId), amount: BigInt(String(obj(s).amount ?? '0')) }));
  const byId = new Map(inputs.bids.map((b) => [b.id.toString(), b]));
  let sum = 0n;
  let partial = 0;
  for (const s of shares) {
    const b = byId.get(s.bidId);
    if (!b) return `share for bid ${s.bidId}, which is not in the inputs`;
    if (b.rateBps > rate) return `bid ${s.bidId} asks ${b.rateBps} bps, above the clearing rate`;
    if (s.amount <= 0n || s.amount > b.capacity) return `bid ${s.bidId} gets ${s.amount}, outside 1…${b.capacity}`;
    if (s.amount < b.capacity) {
      partial++;
      if (b.rateBps !== rate) return `bid ${s.bidId} is partly filled but is not the marginal bid`;
    }
    sum += s.amount;
  }
  if (partial > 1) return 'more than one bid is partly filled';
  const accepted = new Set(shares.map((s) => s.bidId));
  for (const b of inputs.bids) if (!accepted.has(b.id.toString()) && b.rateBps < rate) return `bid ${b.id} asks ${b.rateBps} bps, below the clearing rate, but was left out`;
  if (String(sum) !== String(result.filledLimit)) return `shares sum to ${sum}, not the filled limit ${String(result.filledLimit)}`;
  if (sum > inputs.limit) return 'shares exceed the limit';
  if (String(protectionPrice(sum, rate, inputs.termStart, inputs.termEnd)) !== String(result.price)) return 'the price does not follow filled limit × rate × term';
  return undefined;
}

/**
 * Verifies one published clearing on the caller's machine: the commitment over the inputs and result as given,
 * then the result recomputed from the inputs by the same deterministic engine Parasol runs, compared field by
 * field, plus engine-free rule checks. It says nothing about whether the inputs list every bid placed.
 */
export async function verifyClearing(published: PublishedClearing, sha256Hex: (s: string) => Promise<string> | string): Promise<Verification> {
  const inputs = normalizeJson(published.inputs);
  const result = normalizeJson(published.result);
  const computedCommitment = await clearingCommitment(inputs, result, sha256Hex);
  const commitment: Check = { key: 'commitment', ok: computedCommitment === published.sha256 };
  let parsed: ClearingInputs;
  let ours: Json;
  try {
    parsed = parseClearingInputs(inputs);
    ours = obj(normalizeJson(computeClearing(parsed)));
  } catch (e) {
    const error = (e as Error).message;
    return { ok: false, computedCommitment, publishedCommitment: published.sha256, recomputed: null, error, checks: [commitment] };
  }
  const pub = obj(result);
  const refundsOf = (r: Json, reason: string) => arr(r.refunds).filter((x) => obj(x).reason === reason);
  const rule = ruleViolation(parsed, pub);
  const checks: Check[] = [
    commitment,
    { key: 'status', ok: ours.status === pub.status, detail: String(ours.status) },
    { key: 'rate', ok: same(ours.clearingRateBps, pub.clearingRateBps), detail: ours.clearingRateBps === undefined ? undefined : `${String(ours.clearingRateBps)} bps` },
    { key: 'accepted', ok: same(sharesKey(ours.shares), sharesKey(pub.shares)), detail: String(arr(ours.shares).length) },
    { key: 'partial', ok: same(ours.shares, pub.shares) && same(refundsOf(ours, 'unused_capacity'), refundsOf(pub, 'unused_capacity')) },
    { key: 'filled', ok: same(ours.filledLimit, pub.filledLimit), detail: ours.filledLimit === undefined ? undefined : String(ours.filledLimit) },
    { key: 'price', ok: same(ours.price, pub.price), detail: ours.price === undefined ? undefined : String(ours.price) },
    { key: 'allocation', ok: same(ours.depositSplit, pub.depositSplit) && same(ours.refunds, pub.refunds) },
    { key: 'rules', ok: rule === undefined, detail: rule },
  ];
  return { ok: checks.every((c) => c.ok), computedCommitment, publishedCommitment: published.sha256, checks, recomputed: ours };
}
