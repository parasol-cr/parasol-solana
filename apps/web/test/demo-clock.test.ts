// The test-network demo clock (D29, pending approval) on PGlite + InMemoryEscrow: replaying the Palisades
// fire end to end with every market rule intact, and real time whenever the clock is off or unavailable.
import type { PGlite } from '@electric-sql/pglite';
import { InMemoryEscrow, type UnsignedTx } from '@parasol/core';
import { getRequest, type Db } from '@parasol/db';
import { openPgliteDb } from '@parasol/db/pglite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DemoClock } from '../app/_demo/DemoClock';
import { GET as getClock, POST as postClock } from '../app/api/demo-clock/route';
import { POST as postOutcome } from '../app/api/ops/outcomes/route';
import { POST as createRequestRoute } from '../app/api/requests/route';
import { GET as detailRoute } from '../app/api/requests/[id]/route';
import { POST as bidsRoute } from '../app/api/requests/[id]/bids/route';
import { POST as confirmBidRoute } from '../app/api/requests/[id]/bids/[bidId]/confirm/route';
import { POST as clearRoute } from '../app/api/requests/[id]/clear/route';
import { POST as depositRoute } from '../app/api/requests/[id]/deposit/route';
import { POST as confirmDepositRoute } from '../app/api/requests/[id]/deposit/confirm/route';
import { ProtectionView } from '../app/protections/[id]/ProtectionView';
import { setDbForTests } from '../lib/db';
import { clearDemoClockCache, realNowSeconds, ruleNow } from '../lib/demo-clock';
import { getEscrow, setEscrowForTests } from '../lib/escrow';
import { loadProtectionView } from '../lib/protection-view';

const USDC = 1_000_000n;
const TOKEN = 'test-resolver-token';
const addr = (c: string) => `G${c.repeat(55)}`;
const BUYER = addr('B');
const BACKER = addr('C');
const ARBITER = 'arbiter';
const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);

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
const req = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, init);
const p = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });
async function call(res: Promise<Response>) {
  const r = await res;
  return { status: r.status, body: await r.json() };
}

const setClock = (body: { enabled: boolean; at?: number }) => call(postClock(req('/api/demo-clock', json(body))));

// The Palisades replay request: a home inside the January 2025 perimeter.
const AUCTION_END = unix('2024-06-10T00:00:00Z');
const TERM_START = unix('2024-07-01T00:00:00Z');
const TERM_END = unix('2025-06-30T00:00:00Z');

const createPalisades = () =>
  call(
    createRequestRoute(
      req(
        '/api/requests',
        json({
          buyer: BUYER,
          templateId: 'wildfire.perimeter',
          lat: '34.045',
          lon: '-118.535',
          limit: (100_000n * USDC).toString(),
          maxRateBps: 500,
          auctionEnd: AUCTION_END,
          termStart: TERM_START,
          termEnd: TERM_END,
          exposure: { kind: 'home', declaredValue: (450_000n * USDC).toString() },
          exposed: true,
        }),
      ),
    ),
  );

const sign = (tx: UnsignedTx) => InMemoryEscrow.sign(tx, tx.signer);

async function fundDeposit(id: string) {
  const prep = await call(depositRoute(req(`/api/requests/${id}/deposit`, json({ from: BUYER })), p({ id })));
  expect(prep.status).toBe(200);
  const conf = await call(confirmDepositRoute(req(`/api/requests/${id}/deposit/confirm`, json({ tx: prep.body.tx, signedXdr: sign(prep.body.tx) })), p({ id })));
  expect(conf.status).toBe(200);
}

const placeBid = (id: string) =>
  call(bidsRoute(req(`/api/requests/${id}/bids`, json({ backer: BACKER, capacity: (100_000n * USDC).toString(), rateBps: 400 })), p({ id })));

describe('demo clock replay (D29)', () => {
  it('replays Palisades: request at 2024-06-01, bids before the demo auction end, clearing, then a triggered outcome at 2025-01-20', async () => {
    const on = await setClock({ enabled: true, at: unix('2024-06-01T00:00:00Z') });
    expect(on.status).toBe(200);
    expect(on.body).toMatchObject({ available: true, enabled: true });
    expect(Math.abs(on.body.now - unix('2024-06-01T00:00:00Z'))).toBeLessThanOrEqual(2);

    // Same rules (D7 waiting period, auction in the future), checked against demo time.
    const created = await createPalisades();
    expect(created.status).toBe(201);
    expect(created.body.request.replay).toBe(true);
    const id = created.body.request.id as string;
    expect((await getRequest(db, BigInt(id)))?.replay).toBe(true);

    await fundDeposit(id);
    const placed = await placeBid(id);
    expect(placed.status).toBe(201);
    expect((await call(confirmBidRoute(req(`/api/requests/${id}/bids/${placed.body.bid.id}/confirm`, json({ tx: placed.body.tx, signedXdr: sign(placed.body.tx) })), p({ id, bidId: placed.body.bid.id })))).status).toBe(200);

    // The auction cannot clear before its (demo) end.
    expect((await call(clearRoute(req(`/api/requests/${id}/clear`, { method: 'POST' }), p({ id })))).status).toBe(400);

    // Demo time moves on: bidding is closed, clearing runs.
    await setClock({ enabled: true, at: unix('2024-06-11T00:00:00Z') });
    expect((await placeBid(id)).status).toBe(400);
    const cleared = await call(clearRoute(req(`/api/requests/${id}/clear`, { method: 'POST' }), p({ id })));
    expect(cleared.status).toBe(201);
    expect(cleared.body.clearing.result.status).toBe('cleared');

    // Jump past the fire: the outcome is computed from the stored WFIGS record and triggers.
    await setClock({ enabled: true, at: unix('2025-01-20T00:00:00Z') });
    const res = await postOutcome(req('/api/ops/outcomes', { ...json({ requestId: id }), headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` } }));
    expect(res.status).toBe(201);
    const posted = await res.json();
    expect(posted.outcome).toMatchObject({ triggered: true, evidenceRef: '2025-CALFD-000738' });
    expect(Math.abs(posted.outcome.postedAt - unix('2025-01-20T00:00:00Z'))).toBeLessThanOrEqual(2);

    // The request and protection pages carry the REPLAY badge.
    const detail = await call(detailRoute(req(`/api/requests/${id}`), p({ id })));
    expect(detail.body.request.replay).toBe(true);
    const view = await loadProtectionView(db, getEscrow(), BigInt(id), 600);
    expect(renderToStaticMarkup(createElement(ProtectionView, { view: view!, now: await ruleNow(), testView: true }))).toContain('REPLAY');
  });

  it('with the clock off the same request runs on real time: refused at creation, and closed once switched off', async () => {
    const off = await createPalisades();
    expect(off.status).toBe(400);
    expect(off.body.error).toMatch(/auction must end in the future/);

    await setClock({ enabled: true, at: unix('2024-06-01T00:00:00Z') });
    const id = (await createPalisades()).body.request.id as string;
    await fundDeposit(id);

    await setClock({ enabled: false });
    expect(Math.abs((await ruleNow()) - realNowSeconds())).toBeLessThanOrEqual(1);
    expect((await placeBid(id)).status).toBe(400);
    const detail = await call(detailRoute(req(`/api/requests/${id}`), p({ id })));
    expect(Math.abs(detail.body.now - realNowSeconds())).toBeLessThanOrEqual(1);

    // A request created while off is not a replay.
    await setClock({ enabled: true, at: unix('2024-06-01T00:00:00Z') });
    await setClock({ enabled: false });
    const later = await call(
      createRequestRoute(
        req(
          '/api/requests',
          json({
            buyer: addr('D'),
            templateId: 'wildfire.perimeter',
            lat: '34.045',
            lon: '-118.535',
            limit: (1_000n * USDC).toString(),
            maxRateBps: 500,
            auctionEnd: realNowSeconds() + 3 * 86_400,
            termStart: realNowSeconds() + 18 * 86_400,
            termEnd: realNowSeconds() + 383 * 86_400,
            exposure: { kind: 'home', declaredValue: (450_000n * USDC).toString() },
            exposed: true,
          }),
        ),
      ),
    );
    expect(later.status).toBe(201);
    expect(later.body.request.replay).toBe(false);
  });

  it('keeps running from the chosen point and never goes past real time', async () => {
    const future = await setClock({ enabled: true, at: realNowSeconds() + 30 * 86_400 });
    expect(future.status).toBe(200);
    expect(future.body.now).toBeLessThanOrEqual(realNowSeconds());
    expect(future.body.offsetSeconds).toBeLessThanOrEqual(0);

    const set = await setClock({ enabled: true, at: unix('2012-08-01T00:00:00Z') });
    expect(set.body.offsetSeconds).toBe(set.body.now - set.body.realNow);
    expect((await setClock({ enabled: true, at: 12.5 })).status).toBe(400);
    expect((await call(postClock(req('/api/demo-clock', json({ enabled: 'yes' }))))).status).toBe(400);
  });
});

describe('demo clock availability', () => {
  it('is unavailable without DEMO_CLOCK_ENABLED=1 or off the test network: 404, real time, widget hidden', async () => {
    await setClock({ enabled: true, at: unix('2024-06-01T00:00:00Z') });
    for (const env of [{ DEMO_CLOCK_ENABLED: '0' }, { DEMO_CLOCK_ENABLED: '1', STELLAR_NETWORK: 'public' }]) {
      Object.assign(process.env, env);
      clearDemoClockCache();
      expect((await call(getClock())).status).toBe(404);
      expect((await setClock({ enabled: true, at: unix('2024-06-01T00:00:00Z') })).status).toBe(404);
      expect(Math.abs((await ruleNow()) - realNowSeconds())).toBeLessThanOrEqual(1);
      expect((await createPalisades()).status).toBe(400);
      process.env.STELLAR_NETWORK = 'testnet';
    }
  });

  it('the widget renders nothing when unavailable, a switch when off, and the REPLAY banner when on', () => {
    expect(renderToStaticMarkup(createElement(DemoClock))).toBe('');
    const off = renderToStaticMarkup(createElement(DemoClock, { initial: { available: true, enabled: false, offsetSeconds: 0 } }));
    expect(off).toContain('Demo clock · Off');
    expect(off).not.toContain('REPLAY');
    const on = renderToStaticMarkup(createElement(DemoClock, { initial: { available: true, enabled: true, offsetSeconds: unix('2025-01-08T00:00:00Z') - realNowSeconds() } }));
    expect(on).toContain('REPLAY');
    expect(on).toContain('demo clock: 2025-01-08');
  });
});
