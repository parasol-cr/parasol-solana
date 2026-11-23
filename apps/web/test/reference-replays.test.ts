// The Tarrazú and Nicoya reference scenarios (SPEC §10, §11 tests 9–10) replayed end to end with the test-network
// demo clock (D29) on PGlite + InMemoryEscrow, through the same routes as scripts/e2e/{tarrazu,nicoya}-replay.ts:
// request → deposit → bids → clearing → outcome from the stored fixture → dispute window → arbiter payout queued.
import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { InMemoryEscrow, type UnsignedTx } from '@parasol/core';
import { listArbiterActions, type Db } from '@parasol/db';
import { openPgliteDb } from '@parasol/db/pglite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as postClock } from '../app/api/demo-clock/route';
import { POST as postOutcome } from '../app/api/ops/outcomes/route';
import { POST as postSettlement } from '../app/api/ops/settlements/route';
import { POST as createRequestRoute } from '../app/api/requests/route';
import { POST as bidsRoute } from '../app/api/requests/[id]/bids/route';
import { POST as confirmBidRoute } from '../app/api/requests/[id]/bids/[bidId]/confirm/route';
import { POST as clearRoute } from '../app/api/requests/[id]/clear/route';
import { POST as depositRoute } from '../app/api/requests/[id]/deposit/route';
import { POST as confirmDepositRoute } from '../app/api/requests/[id]/deposit/confirm/route';
import { ProtectionView } from '../app/protections/[id]/ProtectionView';
import { setDbForTests } from '../lib/db';
import { clearDemoClockCache, ruleNow } from '../lib/demo-clock';
import { getEscrow, setEscrowForTests } from '../lib/escrow';
import { loadProtectionView } from '../lib/protection-view';
import { isRetiredTemplate } from '../lib/request-templates';
import { createRequestApi } from '../lib/requests-api';

const USDC = 1_000_000n;
const TOKEN = 'test-resolver-token';
const addr = (c: string) => `G${c.repeat(55)}`;
const BUYER = addr('B');
const BACKER1 = addr('C');
const BACKER2 = addr('D');
const ARBITER = 'arbiter';
const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const sha = (file: string) => (JSON.parse(readFileSync(new URL(`../../../data/${file}`, import.meta.url), 'utf8')) as { sha256: string }).sha256;

const ENV_KEYS = ['STELLAR_NETWORK', 'DEMO_CLOCK_ENABLED', 'RESOLVER_TOKEN', 'DISPUTE_WINDOW_SECONDS', 'ESCROW_ADAPTER'] as const;
const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

let db: Db;
let client: PGlite;
let escrow: InMemoryEscrow;

beforeAll(async () => {
  ({ db, client } = await openPgliteDb());
  setDbForTests(db);
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  process.env.RESOLVER_TOKEN = TOKEN;
  process.env.DISPUTE_WINDOW_SECONDS = '600';
  process.env.ESCROW_ADAPTER = 'memory';
}, 60_000);

afterAll(async () => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  setDbForTests(undefined);
  await client.close();
});

beforeEach(async () => {
  await client.exec(
    'truncate table settings, arbiter_actions, outcomes, shares, clearing_results, escrows, protections, bids, requests restart identity cascade',
  );
  process.env.STELLAR_NETWORK = 'testnet';
  process.env.DEMO_CLOCK_ENABLED = '1';
  clearDemoClockCache();
  escrow = new InMemoryEscrow(0, ARBITER);
  setEscrowForTests(escrow);
});

afterEach(() => {
  setEscrowForTests(undefined);
});

// ---------- HTTP helpers ----------

const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const authed = (body: unknown): RequestInit => ({ ...json(body), headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` } });
const req = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, init);
const p = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });
async function call(res: Promise<Response>) {
  const r = await res;
  return { status: r.status, body: await r.json() };
}
const sign = (tx: UnsignedTx) => InMemoryEscrow.sign(tx, tx.signer);
const setClock = (iso: string) => call(postClock(req('/api/demo-clock', json({ enabled: true, at: unix(iso) }))));
const outcome = (id: string) => call(postOutcome(req('/api/ops/outcomes', authed({ requestId: id }))));
const settle = (id: string) => call(postSettlement(req('/api/ops/settlements', authed({ requestId: id }))));

type Scenario = {
  clockAt: string;
  request: Record<string, unknown>;
  clearAt: string;
  outcomeAt: string;
  settleAt: string;
};

// The same terms as the replay scripts: 100 USDC limit, two backers of 60 USDC at 300 and 400 bps.
const TARRAZU: Scenario = {
  clockAt: '2024-06-01T00:00:00Z',
  request: {
    templateId: 'rain.rolling_max',
    lat: '9.66',
    lon: '-84.02',
    threshold: 4000,
    params: { windowHours: 72 },
    limit: (100n * USDC).toString(),
    maxRateBps: 1000,
    auctionEnd: unix('2024-06-10T00:00:00Z'),
    termStart: unix('2024-07-01T00:00:00Z'),
    termEnd: unix('2025-06-30T00:00:00Z'),
    exposure: { kind: 'farm', declaredValue: (500n * USDC).toString() },
    exposed: true,
  },
  clearAt: '2024-06-10T00:05:00Z',
  outcomeAt: '2024-11-20T00:00:00Z',
  settleAt: '2024-11-20T01:00:00Z',
};

const NICOYA: Scenario = {
  clockAt: '2011-12-01T00:00:00Z',
  request: {
    templateId: 'quake.magnitude_radius',
    lat: '10.15',
    lon: '-85.45',
    threshold: 70,
    params: { radiusKm: 50 },
    limit: (100n * USDC).toString(),
    maxRateBps: 1000,
    auctionEnd: unix('2011-12-10T00:00:00Z'),
    termStart: unix('2012-01-01T00:00:00Z'),
    termEnd: unix('2012-12-31T00:00:00Z'),
    exposure: { kind: 'business', declaredValue: (500n * USDC).toString() },
    exposed: true,
  },
  clearAt: '2011-12-10T00:05:00Z',
  outcomeAt: '2012-09-10T00:00:00Z',
  settleAt: '2012-09-10T01:00:00Z',
};

/** Request, deposit, two bids and clearing on the demo clock; returns the protection id. */
async function listAndClear(s: Scenario, request: Record<string, unknown> = s.request): Promise<string> {
  expect((await setClock(s.clockAt)).status).toBe(200);
  // Earthquake is retired for new requests (E10-S1): seed it as a legacy record, then run the rest over HTTP to
  // prove existing earthquake protections still clear, resolve and settle under their original terms.
  const created = isRetiredTemplate(String(request.templateId))
    ? await createRequestApi(db, { buyer: BUYER, ...request }, await ruleNow(), { replay: true, allowRetired: true })
    : await call(createRequestRoute(req('/api/requests', json({ buyer: BUYER, ...request }))));
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  expect(created.body.request.replay).toBe(true);
  const id = created.body.request.id as string;

  const prep = await call(depositRoute(req(`/api/requests/${id}/deposit`, json({ from: BUYER })), p({ id })));
  expect(prep.status).toBe(200);
  expect((await call(confirmDepositRoute(req(`/api/requests/${id}/deposit/confirm`, json({ tx: prep.body.tx, signedXdr: sign(prep.body.tx) })), p({ id })))).status).toBe(200);

  for (const [backer, rateBps] of [[BACKER1, 300], [BACKER2, 400]] as const) {
    const placed = await call(bidsRoute(req(`/api/requests/${id}/bids`, json({ backer, capacity: (60n * USDC).toString(), rateBps })), p({ id })));
    expect(placed.status, JSON.stringify(placed.body)).toBe(201);
    const bidId = placed.body.bid.id as string;
    expect((await call(confirmBidRoute(req(`/api/requests/${id}/bids/${bidId}/confirm`, json({ tx: placed.body.tx, signedXdr: sign(placed.body.tx) })), p({ id, bidId })))).status).toBe(200);
  }

  await setClock(s.clearAt);
  const cleared = await call(clearRoute(req(`/api/requests/${id}/clear`, { method: 'POST' }), p({ id })));
  expect(cleared.status, JSON.stringify(cleared.body)).toBe(201);
  expect(cleared.body.clearing.result.status).toBe('cleared');
  return id;
}

/** After the dispute window, every share escrow is disputed and a payout to the buyer is queued for the arbiter. */
async function expectPayoutQueued(s: Scenario, id: string, evidenceSha: string) {
  await setClock(s.settleAt);
  const report = await settle(id);
  expect(report.status).toBe(200);
  expect(report.body.shares.map((r: { result: string }) => r.result)).toEqual(['queued_for_arbiter', 'queued_for_arbiter']);
  // The deposit escrow has its own 'deposit_split' action from clearing (D21); the payouts are one per share.
  const actions = (await listArbiterActions(db, { requestId: BigInt(id) })).filter((a) => a.purpose === 'payout');
  expect(actions).toHaveLength(2);
  const toBuyer = actions.flatMap((a) => a.distributions).filter((d) => d.to === BUYER).reduce((sum, d) => sum + d.amount, 0n);
  expect(toBuyer).toBe(100n * USDC); // the whole limit, split across the two shares
  for (const a of actions) expect(a.evidenceRef).toBe(evidenceSha);
}

describe('reference scenario replays on the demo clock (SPEC §10)', () => {
  it('Tarrazú: rain.rolling_max 72 h ≥ 400.0 mm triggers on the November 2024 storms, observed 462.4 mm', async () => {
    const id = await listAndClear(TARRAZU);

    await setClock(TARRAZU.outcomeAt);
    const posted = await outcome(id);
    expect(posted.status, JSON.stringify(posted.body)).toBe(201);
    expect(posted.body.outcome).toMatchObject({
      triggered: true,
      observedValue: 4624,
      windowStartUtc: '2024-11-09T19:00:00.000Z',
      windowEndUtc: '2024-11-12T19:00:00.000Z',
      dataVersion: 'ERA5 hourly precipitation (models=era5)',
      dataSha256: sha('era5/tarrazu-2024.json'),
    });
    expect(posted.body.outcome.evidenceRef).toMatch(/^https:\/\/archive-api\.open-meteo\.com\/v1\/archive\?latitude=9\.66&longitude=-84\.02/);
    // The window that triggered closed before the outcome was posted on the demo clock.
    expect(Date.parse(posted.body.outcome.windowEndUtc) / 1000).toBeLessThan(unix(TARRAZU.outcomeAt));
    expect(Math.abs(posted.body.outcome.postedAt - unix(TARRAZU.outcomeAt))).toBeLessThanOrEqual(2);

    // The protection page shows the terms and the observed value in millimetres.
    const view = await loadProtectionView(db, getEscrow(), BigInt(id), 600);
    const html = renderToStaticMarkup(createElement(ProtectionView, { view: view!, now: await ruleNow(), testView: true }));
    expect(html).toContain('462.4 mm');
    expect(html).toContain('≥ 400.0 mm in any 72 h window');
    // E10-S3: price from clearing at six decimals, 100 filled vs 120 offered, the marginal bid's rest locked, and
    // no transfer claimed before the arbiter signs.
    expect(html).toContain('Price set at auction');
    expect(html).toContain('3.989041');
    expect(html).toContain('120');
    expect(html).toContain('locked until');
    expect(html).not.toContain('Transfer confirmed');
    // E10-S4: the measurement, the threshold and the source together, and who acts.
    expect(html).toContain('Trigger met');
    expect(html).toContain('Recorded rainfall: 462.4 mm in 72 hours. Trigger threshold: 400.0 mm. Source:');
    expect(html).toContain('The operator publishes the result using public data. An arbiter signs the testnet payout.');

    await expectPayoutQueued(TARRAZU, id, sha('era5/tarrazu-2024.json'));
    // CW-05: once queued, the result says what remains: the arbiter's signature, never a confirmed transfer.
    const queued = renderToStaticMarkup(createElement(ProtectionView, { view: (await loadProtectionView(db, getEscrow(), BigInt(id), 600))!, now: await ruleNow() }));
    expect(queued).toContain('Awaiting arbiter signature');
    expect(queued).not.toContain('View confirmed Stellar transaction');
  });

  it('Nicoya: quake.magnitude_radius M ≥ 7.0 within 50 km triggers on the 5 September 2012 earthquake', async () => {
    const id = await listAndClear(NICOYA);

    await setClock(NICOYA.outcomeAt);
    const posted = await outcome(id);
    expect(posted.status, JSON.stringify(posted.body)).toBe(201);
    expect(posted.body.outcome).toMatchObject({
      triggered: true,
      observedValue: 76,
      evidenceRef: 'usp000jrsw',
      dataVersion: 'USGS: ComCat FDSN event web service',
      dataSha256: sha('usgs/nicoya-2012.json'),
    });
    expect(posted.body.sourceUrl).toMatch(/^https:\/\/earthquake\.usgs\.gov\/fdsnws\/event\/1\/query\?/);

    const view = await loadProtectionView(db, getEscrow(), BigInt(id), 600);
    const html = renderToStaticMarkup(createElement(ProtectionView, { view: view!, now: await ruleNow(), testView: true }));
    expect(html).toContain('M7.6');
    expect(html).toContain('M7.0 or stronger within 50 km');

    await expectPayoutQueued(NICOYA, id, sha('usgs/nicoya-2012.json'));
  });
});

describe('rain and quake outcomes fail closed when the stored data do not cover the term', () => {
  it('rain: no ERA5 fixture for the point → no outcome', async () => {
    const id = await listAndClear(TARRAZU, { ...TARRAZU.request, lat: '9.20', lon: '-83.50' }); // ~70 km from the stored cell
    await setClock('2025-07-01T00:00:00Z');
    const r = await outcome(id);
    expect(r.status).toBe(422);
    expect(r.body).toMatchObject({ code: 'insufficient_data' });
    expect(r.body.error).toMatch(/no stored data covers this rain\.rolling_max protection/);
  });

  it('rain: a term running past the stored hours without a trigger → no outcome, never "not triggered"', async () => {
    const id = await listAndClear(TARRAZU, { ...TARRAZU.request, threshold: 50_000, termEnd: unix('2025-08-31T00:00:00Z') });
    await setClock('2025-09-01T00:00:00Z');
    const r = await outcome(id);
    expect(r.status).toBe(422);
    expect(r.body.error).toMatch(/hour\(s\) of the term are missing from ERA5 data/);
  });

  it('quake: a term the USGS query does not cover → no outcome', async () => {
    const shifted: Scenario = {
      ...NICOYA,
      clockAt: '2012-12-01T00:00:00Z',
      clearAt: '2012-12-10T00:05:00Z',
      request: { ...NICOYA.request, auctionEnd: unix('2012-12-10T00:00:00Z'), termStart: unix('2013-01-01T00:00:00Z'), termEnd: unix('2013-12-31T00:00:00Z') },
    };
    const id = await listAndClear(shifted);
    await setClock('2014-01-10T00:00:00Z');
    const r = await outcome(id);
    expect(r.status).toBe(422);
    expect(r.body.error).toMatch(/does not cover term/);
  });
});
