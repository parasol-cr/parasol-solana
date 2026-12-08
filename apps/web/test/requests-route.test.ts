// Integration tests for /api/requests on an in-memory PGlite database (E1-S1, SPEC §11 test 5).
import type { PGlite } from '@electric-sql/pglite';
import { getRequest, type Db } from '@parasol/db';
import { openPgliteDb } from '@parasol/db/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET, POST } from '../app/api/requests/route';
import { setDbForTests } from '../lib/db';
import { createRequestApi } from '../lib/requests-api';

const DAY = 86_400;
const USDC = 1_000_000n;
const BUYER = `G${'A'.repeat(55)}`;

let db: Db;
let client: PGlite;

beforeAll(async () => {
  ({ db, client } = await openPgliteDb());
  setDbForTests(db);
}, 60_000);

afterAll(async () => {
  setDbForTests(undefined);
  await client.close();
});

beforeEach(async () => {
  await client.exec('truncate table outcomes, shares, clearing_results, escrows, protections, bids, requests restart identity cascade');
});

const now = () => Math.floor(Date.now() / 1000);

function validBody(over: Record<string, unknown> = {}) {
  const auctionEnd = now() + 3 * DAY;
  return {
    buyer: BUYER,
    templateId: 'wildfire.perimeter',
    lat: '34.052235',
    lon: '-118.5',
    limit: (100_000n * USDC).toString(),
    maxRateBps: 500,
    auctionEnd,
    termStart: auctionEnd + 14 * DAY,
    termEnd: auctionEnd + 14 * DAY + 365 * DAY,
    exposure: { kind: 'home', declaredValue: (450_000n * USDC).toString() },
    exposed: true,
    ...over,
  };
}

const post = (body: unknown) =>
  POST(new Request('http://localhost/api/requests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
// The deployment's own requests: the commercial view, without the test view's sample market (D34).
const listOwn = () => GET(new Request('http://localhost/api/requests', { headers: { cookie: 'parasol_view=commercial' } }));

describe('POST /api/requests', () => {
  it('stores a valid wildfire request as open and returns it with money as decimal strings', async () => {
    const body = validBody();
    const res = await post(body);
    expect(res.status).toBe(201);
    const { request } = await res.json();
    expect(request).toMatchObject({
      id: '1',
      status: 'open',
      buyer: BUYER,
      templateId: 'wildfire.perimeter',
      templateVersion: 1,
      latMicro: 34_052_235,
      lonMicro: -118_500_000,
      lat: '34.052235',
      lon: '-118.5',
      params: { radiusM: 100, minAcres: 100, minIgnitionDistanceM: 2000 },
      limit: '100000000000',
      minFill: '100000000000',
      maxRateBps: 500,
      auctionEnd: body.auctionEnd,
      termStart: body.termStart,
      depositEscrowId: null,
      exposure: { kind: 'home', declaredValue: '450000000000' },
    });

    const stored = await getRequest(db, 1n);
    expect(stored?.limit).toBe(100_000n * USDC);
    expect(stored?.status).toBe('open');

    const list = await (await listOwn()).json();
    expect(list.requests.map((r: { id: string }) => r.id)).toEqual(['1']);
  });

  it('rejects a limit above the declared value with 400', async () => {
    const res = await post(validBody({ exposure: { kind: 'home', declaredValue: (50_000n * USDC).toString() } }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/limit cannot be higher than the declared value/);
    expect(await (await listOwn()).json()).toEqual({ requests: [] });
  });

  it('rejects a wildfire term that starts less than 14 days after the auction ends, in plain words', async () => {
    const auctionEnd = now() + 3 * DAY;
    const res = await post(validBody({ auctionEnd, termStart: auctionEnd + 13 * DAY, termEnd: auctionEnd + 400 * DAY }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/must start at least 14 days after the auction ends/);
  });

  it('rejects an unknown template with 400', async () => {
    const res = await post(validBody({ templateId: 'hail.size' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Unknown template.');
  });

  it("rejects stacking past the declared value with the same wallet's open requests within 100 m", async () => {
    expect((await post(validBody({ limit: (300_000n * USDC).toString() }))).status).toBe(201);
    // ~11 m away, same template and wallet: 300k + 200k > 450k declared.
    const res = await post(validBody({ lat: '34.052335', limit: (200_000n * USDC).toString() }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/would exceed the declared value/);
    // Another wallet is not affected.
    expect((await post(validBody({ buyer: `G${'B'.repeat(55)}`, limit: (200_000n * USDC).toString() }))).status).toBe(201);
  });

  it('lets only one of two concurrent requests from the same wallet use the same declared value', async () => {
    const limit = (300_000n * USDC).toString(); // 300k + 300k > 450k declared
    const results = await Promise.all([post(validBody({ limit })), post(validBody({ limit }))]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    expect((await (await listOwn()).json()).requests).toHaveLength(1);
  });

  it('rejects malformed input before touching the rules', async () => {
    const res = await post(validBody({ limit: 100.5, exposed: false }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.issues.map((i: { path: string }) => i.path).sort()).toEqual(['exposed', 'limit']);
  });

  it('rejects a body that is not JSON', async () => {
    const res = await POST(new Request('http://localhost/api/requests', { method: 'POST', body: 'nope' }));
    expect(res.status).toBe(400);
  });
});

// Rain and quake have no waiting period (D20, SPEC §4): the term may start when the auction ends.
function rainBody(over: Record<string, unknown> = {}) {
  const auctionEnd = now() + 3 * DAY;
  return validBody({
    templateId: 'rain.rolling_max',
    lat: '9.66',
    lon: '-84.02',
    threshold: 4000,
    params: { windowHours: 72 },
    auctionEnd,
    termStart: auctionEnd,
    termEnd: auctionEnd + 364 * DAY,
    exposure: { kind: 'farm', declaredValue: (450_000n * USDC).toString() },
    ...over,
  });
}

/**
 * Earthquake is retired for new requests (E10-S1). Its validation still guards legacy seeding, so the quake
 * cases below go through createRequestApi with allowRetired; the HTTP route rejects them (tested separately).
 */
async function legacy(body: unknown) {
  const r = await createRequestApi(db, body, now(), { allowRetired: true });
  return { status: r.status, json: async () => r.body as any };
}

function quakeBody(over: Record<string, unknown> = {}) {
  return rainBody({
    templateId: 'quake.magnitude_radius',
    lat: '10.15',
    lon: '-85.45',
    threshold: 70,
    params: { radiusKm: 50 },
    exposure: { kind: 'business', declaredValue: (450_000n * USDC).toString() },
    ...over,
  });
}

describe('POST /api/requests for rain.rolling_max and quake.magnitude_radius', () => {
  it('stores a rain request with its threshold in tenths of mm and its window', async () => {
    const res = await post(rainBody());
    expect(res.status).toBe(201);
    const { request } = await res.json();
    expect(request).toMatchObject({ templateId: 'rain.rolling_max', templateVersion: 1, threshold: 4000, params: { windowHours: 72 }, exposure: { kind: 'farm' } });
    const stored = await getRequest(db, BigInt(request.id));
    expect(stored?.threshold).toBe(4000);
    expect(stored?.params).toEqual({ windowHours: 72 });
  });

  it('rejects a new earthquake request over HTTP: the template is retired (E10-S1)', async () => {
    const res = await post(quakeBody());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/template is retired for new requests/);
    expect(await (await listOwn()).json()).toEqual({ requests: [] });
  });

  it('stores a quake request with its threshold in tenths of magnitude and its radius', async () => {
    const res = await legacy(quakeBody());
    expect(res.status).toBe(201);
    const { request } = await res.json();
    expect(request).toMatchObject({ templateId: 'quake.magnitude_radius', threshold: 70, params: { radiusKm: 50 }, exposure: { kind: 'business' } });
    expect((await getRequest(db, BigInt(request.id)))?.threshold).toBe(70);
  });

  it.each([
    ['rain, decimal mm instead of tenths', () => rainBody({ threshold: 400.5 }), /threshold must be a whole number of tenths of a millimetre/],
    ['rain, missing threshold', () => rainBody({ threshold: undefined }), /threshold/],
    ['rain, zero threshold', () => rainBody({ threshold: 0 }), /threshold must be at least 1 tenths \(0\.1 mm\)/],
    ['rain, threshold as a string', () => rainBody({ threshold: '400.0' }), /threshold must be a number/],
    ['quake, magnitude instead of tenths', () => quakeBody({ threshold: 7 }), /threshold must be at least 40 tenths \(M4\.0\)/],
    ['quake, magnitude above M9.5', () => quakeBody({ threshold: 100 }), /threshold must be at most 95 tenths \(M9\.5\)/],
    ['quake, fractional tenths', () => quakeBody({ threshold: 70.5 }), /threshold must be a whole number of tenths of magnitude/],
  ])('rejects a bad threshold: %s', async (_name, body, message) => {
    const res = await (_name.startsWith('quake') ? legacy(body()) : post(body()));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(message);
    expect(await (await listOwn()).json()).toEqual({ requests: [] });
  });

  it.each([
    ['rain with a quake parameter', () => rainBody({ params: { radiusKm: 50 } }), /params/],
    ['rain with an extra parameter', () => rainBody({ params: { windowHours: 72, radiusKm: 5 } }), /params/],
    ['rain without params', () => rainBody({ params: undefined }), /params must be \{ "windowHours": <hours> \}/],
    ['rain with a fractional window', () => rainBody({ params: { windowHours: 71.5 } }), /params\.windowHours must be a whole number of hours/],
    ['quake with a rain parameter', () => quakeBody({ params: { windowHours: 72 } }), /params/],
    ['quake with a radius too large', () => quakeBody({ params: { radiusKm: 5000 } }), /params\.radiusKm must be at most 300/],
    ['wildfire with a threshold', () => validBody({ threshold: 10 }), /threshold is not used for wildfire/],
    ['wildfire with params', () => validBody({ params: { radiusM: 5000 } }), /params cannot be set for wildfire/],
  ])('rejects wrong params: %s', async (_name, body, message) => {
    const res = await (_name.startsWith('quake') ? legacy(body()) : post(body()));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(message);
    expect(json.issues.length).toBeGreaterThan(0);
    expect(await (await listOwn()).json()).toEqual({ requests: [] });
  });

  it('rejects a rain term that starts before the auction ends, in plain words', async () => {
    const auctionEnd = now() + 3 * DAY;
    const res = await post(rainBody({ auctionEnd, termStart: auctionEnd - DAY }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('The protection term cannot start before the auction ends.');
  });
});

describe('when the database fails', () => {
  it('answers JSON 500 instead of an empty body', async () => {
    const broken = new Proxy({} as Db, { get: () => () => { throw new Error('db down'); } });
    setDbForTests(broken);
    try {
      const res = await listOwn();
      expect(res.status).toBe(500);
      expect((await res.json()).error).toMatch(/went wrong/);
    } finally {
      setDbForTests(db);
    }
  });
});
