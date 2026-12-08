// Commercial and test views (D34, E12-S1, E12-S2): the cookie picks the view; samples only reach the test view.
import type { PGlite } from '@electric-sql/pglite';
import type { Db } from '@parasol/db';
import { openPgliteDb } from '@parasol/db/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as marketRoute } from '../app/api/market/route';
import { GET as detailRoute } from '../app/api/requests/[id]/route';
import { GET as listRoute } from '../app/api/requests/route';
import { GET as statsRoute } from '../app/api/stats/route';
import { setDbForTests } from '../lib/db';
import { SAMPLE_ID_MIN } from '../lib/sample-market';
import { parseViewMode, viewModeFromRequest, VIEW_COOKIE } from '../lib/view-mode';

let db: Db;
let client: PGlite;
// The commercial view unless a test names another; the default (no cookie) is the test view.
const req = (path: string, view = 'commercial') => new Request(`http://localhost${path}`, { headers: { cookie: `theme=dark; ${VIEW_COOKIE}=${view}` } });

beforeAll(async () => {
  ({ db, client } = await openPgliteDb());
  setDbForTests(db);
}, 60_000);

afterAll(async () => {
  setDbForTests(undefined);
  await client.close();
});

describe('view mode', () => {
  it('defaults to the test view; the commercial view only when chosen', () => {
    expect(parseViewMode(undefined)).toBe('test');
    expect(parseViewMode('anything')).toBe('test');
    expect(parseViewMode('commercial')).toBe('commercial');
    expect(viewModeFromRequest(new Request('http://localhost/'))).toBe('test');
    expect(viewModeFromRequest(req('/', 'commercial'))).toBe('commercial');
    expect(viewModeFromRequest(req('/', 'test'))).toBe('test');
  });

  it('lists sample requests only in the test view', async () => {
    const commercial = await (await listRoute(req('/api/requests'))).json();
    expect(commercial.requests).toEqual([]);
    const test = await (await listRoute(req('/api/requests', 'test'))).json();
    expect(test.requests.length).toBe(10);
    expect(test.requests.every((r: { sample?: boolean }) => r.sample === true)).toBe(true);

    const map = await (await marketRoute(req('/api/market', 'test'))).json();
    expect(map.points.length).toBeGreaterThanOrEqual(16);
    expect((await (await marketRoute(req('/api/market'))).json()).points).toEqual([]);
  }, 120_000);

  it('answers a sample id with 404 in the commercial view', async () => {
    const ctx = { params: Promise.resolve({ id: SAMPLE_ID_MIN.toString() }) };
    expect((await detailRoute(req(`/api/requests/${SAMPLE_ID_MIN}`), ctx)).status).toBe(404);
    const test = await detailRoute(req(`/api/requests/${SAMPLE_ID_MIN}`, 'test'), ctx);
    expect(test.status).toBe(200);
    expect((await test.json()).sample).toBe(true);
  }, 120_000);

  it('adds the sample market to the figures only in the test view', async () => {
    const commercial = (await (await statsRoute(req('/api/stats'))).json()).stats;
    expect(commercial.openRequests).toBe(0);
    const test = (await (await statsRoute(req('/api/stats', 'test'))).json()).stats;
    expect(test.openRequests).toBe(10);
    expect(test.activeProtections).toBe(6);
    expect(test.triggeredProtections).toBe(2);
    expect(test.listedPerDay.reduce((a: number, b: number) => a + b, 0)).toBe(22);
  }, 120_000);
});
