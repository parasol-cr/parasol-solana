// E5-S2: anyone recomputes a published clearing from its inputs and checks the published SHA-256.
import { describe, expect, it } from 'vitest';
import {
  canonicalJson,
  clearingSha256,
  clearingUrl,
  computeClearing,
  normalizeJson,
  recomputeClearing,
  runRecompute,
  type ClearingInputs,
} from '../src/recompute';

const U = 1_000_000n;
const t = (iso: string) => Math.floor(Date.parse(iso) / 1000);

const inputs: ClearingInputs = {
  requestId: 34n,
  buyer: 'BUYER',
  templateId: 'wildfire.perimeter',
  limit: 100n * U,
  minFill: 1n * U,
  maxRateBps: 1000,
  termStart: t('2024-07-01T00:00:00Z'),
  termEnd: t('2025-06-30T00:00:00Z'),
  auctionEnd: t('2024-06-10T00:00:00Z'),
  deposit: 9_972_602n,
  feeBps: 500,
  platform: 'PLATFORM',
  bids: [
    { id: 1n, backer: 'B1', capacity: 60n * U, rateBps: 300, placedAt: t('2024-06-01T00:00:00Z') },
    { id: 2n, backer: 'B2', capacity: 60n * U, rateBps: 400, placedAt: t('2024-06-01T00:01:00Z') },
  ],
};

/** What the server publishes: normalized JSON of inputs and result plus their hash. */
function publish(i: ClearingInputs, result: unknown = computeClearing(i)) {
  const inputsJson = normalizeJson(i);
  const resultJson = normalizeJson(result);
  return { requestId: i.requestId.toString(), inputs: inputsJson, result: resultJson, sha256: clearingSha256(inputsJson, resultJson) };
}

describe('recomputeClearing', () => {
  it('matches a published clearing (Palisades shape: 4 %, backer 2 partly filled)', () => {
    const published = publish(inputs);
    const result = published.result as { status: string; clearingRateBps: number; shares: { amount: string }[]; depositSplit: unknown[] };
    expect(result.status).toBe('cleared');
    expect(result.clearingRateBps).toBe(400);
    expect(result.shares.map((s) => s.amount)).toEqual([(60n * U).toString(), (40n * U).toString()]);
    expect(result.depositSplit.length).toBeGreaterThan(0);
    const r = recomputeClearing(JSON.parse(JSON.stringify(published)));
    expect(r).toMatchObject({ match: true, publishedHashValid: true, resultMatches: true, recomputedSha256: published.sha256 });
  });

  it('reports a mismatch when the published result was not what clear() gives', () => {
    const honest = computeClearing(inputs) as Extract<ReturnType<typeof computeClearing>, { status: 'cleared' }>;
    const forged = { ...honest, clearingRateBps: 450 };
    const r = recomputeClearing(publish(inputs, forged));
    expect(r.publishedHashValid).toBe(true); // the hash covers the forged result...
    expect(r.resultMatches).toBe(false); // ...but the rules do not give it
    expect(r.match).toBe(false);
  });

  it('reports a mismatch when the inputs were edited after hashing', () => {
    const published = publish(inputs);
    (published.inputs as { feeBps: number }).feeBps = 0;
    const r = recomputeClearing(published);
    expect(r.publishedHashValid).toBe(false);
    expect(r.match).toBe(false);
  });

  it('recomputes an unfilled clearing', () => {
    const r = recomputeClearing(publish({ ...inputs, minFill: 200n * U, limit: 200n * U }));
    expect((r.result as { status: string }).status).toBe('unfilled');
    expect(r.match).toBe(true);
  });

  it('canonical JSON sorts keys and writes bigint as decimal strings', () => {
    expect(canonicalJson({ b: 1n, a: [2n, undefined], c: undefined })).toBe('{"a":["2",null],"b":"1"}');
  });
});

describe('clearingUrl', () => {
  it('accepts a clearing URL, a request page or a request API URL', () => {
    expect(clearingUrl('https://p.example/api/requests/34/clearing')).toBe('https://p.example/api/requests/34/clearing');
    expect(clearingUrl('https://p.example/requests/34')).toBe('https://p.example/api/requests/34/clearing');
    expect(clearingUrl('http://localhost:3000/api/requests/7/')).toBe('http://localhost:3000/api/requests/7/clearing');
    expect(() => clearingUrl('https://p.example/templates')).toThrow(/not a Parasol/);
  });
});

describe('runRecompute (the CLI)', () => {
  const published = publish(inputs);
  const fetchOf = (body: unknown, status = 200) =>
    (async (url: string | URL | Request) => {
      expect(String(url)).toBe('https://p.example/api/requests/34/clearing');
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;

  it('prints MATCH and exits 0', async () => {
    const lines: string[] = [];
    expect(await runRecompute(['recompute', 'https://p.example/requests/34'], fetchOf(published), (l) => lines.push(l))).toBe(0);
    expect(lines.join('\n')).toContain('MATCH');
    expect(lines.join('\n')).toContain(published.sha256);
  });

  it('prints MISMATCH and exits 1 on a tampered result', async () => {
    const tampered = { ...published, result: { ...(published.result as object), price: '1' } };
    const lines: string[] = [];
    expect(await runRecompute(['https://p.example/api/requests/34/clearing'], fetchOf(tampered), (l) => lines.push(l))).toBe(1);
    expect(lines.join('\n')).toContain('MISMATCH');
  });

  it('exits 2 on usage or download errors', async () => {
    const log = () => {};
    expect(await runRecompute([], fetchOf(published), log)).toBe(2);
    expect(await runRecompute(['https://p.example/requests/34'], fetchOf({ error: 'not found' }, 404), log)).toBe(2);
  });
});
