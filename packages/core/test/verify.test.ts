// SOL-H03: the browser verifier recomputes a published clearing itself and fails on any tampering.
import { createHash, webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { clearingSha256, computeClearing, normalizeJson, type ClearingInputs } from '../src/recompute';
import { verifyClearing, type CheckKey, type PublishedClearing } from '../src/verify';

const U = 1_000_000n;
const t = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const nodeSha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
// The same Web Crypto call the page makes.
const webSha = async (s: string) =>
  [...new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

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
    { id: 3n, backer: 'B3', capacity: 30n * U, rateBps: 700, placedAt: t('2024-06-01T00:02:00Z') },
  ],
};

function publish(i: ClearingInputs, result: unknown = computeClearing(i)): PublishedClearing {
  const inputsJson = normalizeJson(i);
  const resultJson = normalizeJson(result);
  return { requestId: i.requestId.toString(), inputs: inputsJson, result: resultJson, sha256: clearingSha256(inputsJson, resultJson) };
}

const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
type R = { clearingRateBps: number; price: string; filledLimit: string; shares: { bidId: string; backer: string; amount: string }[]; depositSplit: { to: string; amount: string }[] };
type I = { bids: { id: string; rateBps: number; capacity: string }[] };
const failed = (v: { checks: { key: CheckKey; ok: boolean }[] }) => v.checks.filter((c) => !c.ok).map((c) => c.key);

describe('verifyClearing', () => {
  it('passes every check on an honest clearing, with Web Crypto and with node:crypto', async () => {
    const published = publish(inputs);
    for (const sha of [webSha, nodeSha]) {
      const v = await verifyClearing(published, sha);
      expect(failed(v)).toEqual([]);
      expect(v.ok).toBe(true);
      expect(v.computedCommitment).toBe(published.sha256);
    }
    const r = published.result as R;
    expect(r.clearingRateBps).toBe(400);
    expect(r.shares.map((s) => s.amount)).toEqual([(60n * U).toString(), (40n * U).toString()]); // bid 2 partly filled
  });

  it('accepts JSON that went through a text round trip (what the page verifies)', async () => {
    expect((await verifyClearing(copy(publish(inputs)), webSha)).ok).toBe(true);
  });

  it('fails the commitment when an input is edited, and the recomputed result shows what changed', async () => {
    const p = copy(publish(inputs));
    (p.inputs as I).bids[1]!.rateBps = 350;
    const v = await verifyClearing(p, webSha);
    expect(v.ok).toBe(false);
    expect(failed(v)).toEqual(expect.arrayContaining(['commitment', 'rate', 'price']));
  });

  it('fails when the published rate is raised, even if the fingerprint is recomputed to cover the edit', async () => {
    const p = copy(publish(inputs));
    (p.result as R).clearingRateBps = 700;
    expect(failed(await verifyClearing(p, webSha))).toEqual(expect.arrayContaining(['commitment', 'rate', 'rules']));
    // A server that re-hashes a false result passes the commitment but not the mathematics.
    const rehashed = { ...p, sha256: clearingSha256(p.inputs, p.result) };
    const v = await verifyClearing(rehashed, webSha);
    expect(failed(v)).not.toContain('commitment');
    expect(failed(v)).toEqual(expect.arrayContaining(['rate', 'rules']));
  });

  it('fails when a rejected bid is swapped in for an accepted one', async () => {
    const p = copy(publish(inputs));
    const r = p.result as R;
    r.shares[0] = { bidId: '3', backer: 'B3', amount: r.shares[0]!.amount };
    p.sha256 = clearingSha256(p.inputs, p.result);
    expect(failed(await verifyClearing(p, webSha))).toEqual(expect.arrayContaining(['accepted', 'partial', 'rules']));
  });

  it('fails when the partial fill or the collateral allocation is changed', async () => {
    const a = copy(publish(inputs));
    (a.result as R).shares[1]!.amount = (50n * U).toString();
    a.sha256 = clearingSha256(a.inputs, a.result);
    expect(failed(await verifyClearing(a, webSha))).toEqual(expect.arrayContaining(['partial', 'rules']));

    const b = copy(publish(inputs));
    const split = (b.result as R).depositSplit;
    split[0]!.amount = (BigInt(split[0]!.amount) + 1n).toString();
    b.sha256 = clearingSha256(b.inputs, b.result);
    expect(failed(await verifyClearing(b, webSha))).toEqual(['allocation']);
  });

  it('fails against the original commitment when a bid is dropped from the inputs and the result recomputed', async () => {
    const original = publish(inputs);
    const fewer = publish({ ...inputs, bids: inputs.bids.slice(1) });
    const v = await verifyClearing({ ...fewer, sha256: original.sha256 }, webSha);
    expect(failed(v)).toEqual(['commitment']);
  });

  it('reports unreadable inputs instead of throwing', async () => {
    const p = copy(publish(inputs));
    (p.inputs as I).bids[0]!.capacity = 'lots';
    const v = await verifyClearing(p, webSha);
    expect(v.ok).toBe(false);
    expect(v.error).toMatch(/capacity/);
    expect(v.recomputed).toBeNull();
  });
});
