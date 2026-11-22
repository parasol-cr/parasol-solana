// Tarrazú coffee farm replay on the test network (SPEC §10, §11 test 9; D29): rain.rolling_max, 72 h ≥ 400.0 mm,
// replayed against the November 2024 storms (ERA5 72 h maximum 462.4 mm, data/era5/tarrazu-2024.json).
// Requires the app running with ESCROW_ADAPTER=trustless-work, DEMO_CLOCK_ENABLED=1 and RESOLVER_TOKEN.
// Run: node scripts/e2e/tarrazu-replay.ts <phase>   phases: setup | clear | outcome | settle | off
import { runReplay, t, U } from './replay.ts';

await runReplay(
  {
    name: 'tarrazu-replay',
    clockAt: '2024-06-01T00:00:00Z',
    request: {
      templateId: 'rain.rolling_max', lat: '9.66', lon: '-84.02', // the farm in Tarrazú (Los Santos)
      threshold: 4000, params: { windowHours: 72 }, // 400.0 mm in tenths
      limit: (100n * U).toString(), maxRateBps: 1000,
      auctionEnd: t('2024-06-10T00:00:00Z'), termStart: t('2024-07-01T00:00:00Z'), termEnd: t('2025-06-30T00:00:00Z'),
      exposure: { kind: 'farm', declaredValue: (500n * U).toString() }, exposed: true,
    },
    clearAt: '2024-06-10T00:05:00Z',
    outcomeAt: '2024-11-20T00:00:00Z', // after the 72 h window ending 2024-11-12T19:00Z
    settleAt: '2024-11-20T01:00:00Z',
  },
  process.argv[2],
);
