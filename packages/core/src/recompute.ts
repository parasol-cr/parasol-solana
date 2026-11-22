// Recompute a published clearing (E5-S2, D10, SPEC §1 invariant 6): anyone downloads the published inputs,
// runs `clear()` and the D21 deposit split themselves, and checks the SHA-256 Parasol published. No trust
// in Parasol's server is needed beyond the inputs, and those are covered by the same hash.
import { createHash } from 'node:crypto';
import { clear, type Bid, type ClearingResult, type Share } from './auction';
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

export const sha256Hex = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');

/** The published hash of a clearing: SHA-256 of `canonicalJson({ inputs, result })`. */
export const clearingSha256 = (inputs: unknown, result: unknown): string => sha256Hex(canonicalJson({ inputs, result }));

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

export type RecomputeReport = {
  /** The published hash equals SHA-256 of the published inputs and result (nothing was edited after hashing). */
  publishedHashValid: boolean;
  /** Our own result from the published inputs equals the published result. */
  resultMatches: boolean;
  /** SHA-256 of the published inputs with our recomputed result. */
  recomputedSha256: string;
  publishedSha256: string;
  match: boolean;
  result: unknown;
};

/** Recomputes one published clearing. `match` is true only when both checks pass. */
export function recomputeClearing(published: PublishedClearing): RecomputeReport {
  const inputs = normalizeJson(published.inputs);
  const publishedResult = normalizeJson(published.result);
  const ours = normalizeJson(computeClearing(parseClearingInputs(inputs)));
  const recomputedSha256 = clearingSha256(inputs, ours);
  const publishedHashValid = clearingSha256(inputs, publishedResult) === published.sha256;
  const resultMatches = canonicalJson(ours) === canonicalJson(publishedResult);
  return {
    publishedHashValid,
    resultMatches,
    recomputedSha256,
    publishedSha256: published.sha256,
    match: publishedHashValid && resultMatches && recomputedSha256 === published.sha256,
    result: ours,
  };
}

/**
 * Where to download a published clearing from: a clearing URL as is; a request page or API URL
 * (`…/requests/34`, `…/api/requests/34`) becomes `…/api/requests/34/clearing`.
 */
export function clearingUrl(arg: string): string {
  const u = new URL(arg);
  if (/\/clearing\/?$/.test(u.pathname)) return u.toString();
  const m = /^(.*?)\/(?:api\/)?requests\/(\d+)\/?$/.exec(u.pathname);
  if (!m) throw new Error(`not a Parasol request or clearing URL: ${arg}`);
  u.pathname = `${m[1]}/api/requests/${m[2]}/clearing`;
  return u.toString();
}

/**
 * The `recompute` command: `recompute <url>` downloads the published clearing, recomputes it and prints
 * match or mismatch. Returns the exit code: 0 match, 1 mismatch, 2 usage or download error.
 */
export async function runRecompute(argv: string[], fetchFn: typeof fetch, log: (line: string) => void): Promise<number> {
  const args = argv[0] === 'recompute' ? argv.slice(1) : argv;
  if (args.length !== 1 || args[0] === '--help' || args[0] === '-h') {
    log('usage: recompute <url>   e.g. recompute https://<parasol-host>/api/requests/34/clearing');
    return 2;
  }
  let published: PublishedClearing;
  let url: string;
  try {
    url = clearingUrl(args[0]!);
    const res = await fetchFn(url, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`GET ${url} → ${res.status}`);
    published = (await res.json()) as PublishedClearing;
    if (typeof published?.sha256 !== 'string') throw new Error('the response has no sha256');
  } catch (e) {
    log(`error: ${(e as Error).message}`);
    return 2;
  }
  let report: RecomputeReport;
  try {
    report = recomputeClearing(published);
  } catch (e) {
    log(`MISMATCH: the published inputs cannot be read (${(e as Error).message})`);
    return 1;
  }
  const r = report.result as { status: string; clearingRateBps?: number; filledLimit?: string; price?: string };
  log(`source     ${url}`);
  log(`published  ${report.publishedSha256}`);
  log(`recomputed ${report.recomputedSha256}`);
  log(`result     ${r.status}${r.status === 'cleared' ? ` · rate ${r.clearingRateBps} bps · filled ${r.filledLimit} · price ${r.price} (USDC base units)` : ''}`);
  if (report.match) {
    log('MATCH: clear() over the published inputs gives the published result and hash.');
    return 0;
  }
  if (!report.publishedHashValid) log('MISMATCH: the published hash does not cover the published inputs and result.');
  if (!report.resultMatches) log('MISMATCH: clear() over the published inputs gives a different result.');
  return 1;
}
