// E10-S2: the vacation rental scenario reads its figures from their own records and says so when one is missing.
import type { PGlite } from '@electric-sql/pglite';
import type { Db } from '@parasol/db';
import { createRequest } from '@parasol/db';
import { openPgliteDb } from '@parasol/db/pglite';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import VacationRentalScenario from '../app/scenarios/vacation-rental/page';
import { rentalMeasurement, tarrazuReplay } from '../lib/rental-scenario';

// Pages read the visitor's view (D34) from a cookie; these tests choose it.
const view = vi.hoisted(() => ({ mode: 'test' as 'test' | 'commercial' }));
vi.mock('../lib/view-mode-server', () => ({ getViewMode: async () => view.mode }));

let db: Db;
let client: PGlite;

beforeAll(async () => {
  ({ db, client } = await openPgliteDb());
}, 60_000);

afterAll(async () => {
  await client.close();
});

describe('rentalMeasurement', () => {
  it('reads the Liberia (Guanacaste) ERA5 record: 213.9 mm in 72 h in October 2017 (SPEC test 8)', () => {
    const m = rentalMeasurement();
    expect(m).toMatchObject({
      observedTenths: 2139,
      windowStartUtc: '2017-10-03T18:00:00.000Z',
      windowEndUtc: '2017-10-06T18:00:00.000Z',
      triggered: true,
      gridCell: { latitude: 10.5, longitude: -85.5 },
      licence: 'CC BY 4.0',
    });
    expect(m?.sourceUrl).toContain('archive-api.open-meteo.com');
  });

  it('shows nothing when no record exists for the point', () => {
    expect(rentalMeasurement([])).toBeNull();
  });
});

describe('tarrazuReplay', () => {
  it('reports a missing configuration, a missing request and a request that is not the replay', async () => {
    expect(await tarrazuReplay(db, undefined)).toMatchObject({ available: false, reason: /No historical replay is configured/ });
    expect(await tarrazuReplay(db, '999')).toMatchObject({ available: false, reason: /not in this deployment/ });
    const wildfire = await createRequest(db, {
      buyer: `G${'A'.repeat(55)}`, templateId: 'wildfire.perimeter', templateVersion: 1, latMicro: 34_045_000, lonMicro: -118_535_000,
      params: {}, limit: 100_000_000n, minFill: 0n, maxRateBps: 1000, termStart: 2, termEnd: 3, auctionEnd: 1,
      exposure: { kind: 'home', declaredValue: 500_000_000n },
    } as never);
    expect(await tarrazuReplay(db, wildfire.id.toString())).toMatchObject({ available: false, reason: /not the Tarrazú rainfall replay/ });
  });
});

describe('/scenarios/vacation-rental', () => {
  it('is a labeled guided example with the verified measurement, the workflow sentence and an explicit missing replay', async () => {
    delete process.env.DEMO_RAIN_REPLAY_REQUEST_ID;
    const html = renderToStaticMarkup(await VacationRentalScenario());
    expect(html).toContain('Illustrative scenario · Guanacaste vacation rental');
    expect(html).toContain('Historical rainfall observation · Liberia');
    expect(html).toContain('illustrative example');
    expect(html).toContain('not connected to Airbnb or any booking platform');
    expect(html).toContain('213.9 mm');
    expect(html).toContain('The operator publishes the result using public data. An arbiter signs the testnet payout.');
    // Without a cleared replay the page does not claim a completed auction.
    expect(html).toContain('Separate auction · Tarrazú rainfall replay');
    expect(html).not.toContain('See a completed auction');
    expect(html).toContain('You’ve seen how a rental owner could define a trigger.');
    expect(html).toContain('No historical replay is configured on this deployment.');
  });

  it('leaves test-network wording out of the commercial view (D34)', async () => {
    view.mode = 'commercial';
    try {
      const html = renderToStaticMarkup(await VacationRentalScenario());
      expect(html).toContain('An arbiter signs the payout.');
      expect(html).not.toMatch(/test network|testnet|test USDC/i);
    } finally {
      view.mode = 'test';
    }
  });
});
