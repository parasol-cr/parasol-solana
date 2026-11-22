// Nicoya shop replay on the test network (SPEC §10, §11 test 10; D29): quake.magnitude_radius, M ≥ 7.0 within 50 km,
// replayed against the M7.6 Nicoya earthquake of 5 September 2012 (USGS catalog, data/usgs/nicoya-2012.json).
// Requires the app running with ESCROW_ADAPTER=trustless-work, DEMO_CLOCK_ENABLED=1 and RESOLVER_TOKEN.
// Run: node scripts/e2e/nicoya-replay.ts <phase>   phases: setup | clear | outcome | settle | off
import { runReplay, t, U } from './replay.ts';

await runReplay(
  {
    name: 'nicoya-replay',
    clockAt: '2011-12-01T00:00:00Z',
    request: {
      templateId: 'quake.magnitude_radius', lat: '10.15', lon: '-85.45', // the shop in Nicoya
      threshold: 70, params: { radiusKm: 50 }, // M7.0 in tenths
      limit: (100n * U).toString(), maxRateBps: 1000,
      auctionEnd: t('2011-12-10T00:00:00Z'), termStart: t('2012-01-01T00:00:00Z'), termEnd: t('2012-12-31T00:00:00Z'),
      exposure: { kind: 'business', declaredValue: (500n * U).toString() }, exposed: true,
    },
    clearAt: '2011-12-10T00:05:00Z',
    outcomeAt: '2012-09-10T00:00:00Z', // after the 5 September 2012 event
    settleAt: '2012-09-10T01:00:00Z',
  },
  process.argv[2],
);
