// Recompute a published clearing (E5-S2, D10, SPEC §1 invariant 6): anyone downloads the published inputs,
// runs `clear()` and the D21 deposit split themselves, and checks the SHA-256 Parasol published. No trust
// in Parasol's server is needed beyond the inputs, and those are covered by the same hash.
import { createHash } from 'node:crypto';
import {
  canonicalJson,
  computeClearing,
  normalizeJson,
  parseClearingInputs,
  type PublishedClearing,
} from './verify';

// The pure parts live in ./verify (browser-safe) and are re-exported here for existing callers.
export {
  canonicalJson,
  computeClearing,
  depositSplit,
  normalizeJson,
  parseClearingInputs,
  type ClearingInputs,
  type PublishedClearing,
  type StoredClearingResult,
} from './verify';

export const sha256Hex = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');

/** The published hash of a clearing: SHA-256 of `canonicalJson({ inputs, result })`. */
export const clearingSha256 = (inputs: unknown, result: unknown): string => sha256Hex(canonicalJson({ inputs, result }));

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
