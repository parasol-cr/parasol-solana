// Sample market for the test view (D34, E12-S2): 22 illustrative requests spread over the last 30 days, built by
// running the real request, deposit, bid, clearing, outcome and arbiter flows against a separate in-memory PGlite
// database and an InMemoryEscrow. Nothing here touches the deployment's database or the Stellar network, and the
// commercial view never reads it. Sample ids start at SAMPLE_ID_MIN so they never collide with real requests.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { InMemoryEscrow, type UnsignedTx } from '@parasol/core';
import { listPendingArbiterActions, postOutcome, type Db } from '@parasol/db';
import { Keypair as SolanaKeypair } from '@solana/web3.js';
import { Keypair } from '@stellar/stellar-sdk';
import { isSolana } from './chain';
import { prepareArbiterAction, submitArbiterAction } from './arbiter';
import { clearApi, confirmBidApi, confirmDepositApi, placeBidApi, prepareDepositApi } from './auction-api';
import { marketConfig } from './market-config';
import { createRequestApi } from './requests-api';
import { settleProtection } from './settlement';

/**
 * The first sample request id. Real requests are numbered from 1 (local) or from ID_FLOOR (hosted, 1,000,000), so the
 * sample range starts far above both: a real id must never be read as a sample one.
 */
export const SAMPLE_ID_MIN = 900_000_000_000n;
export const isSampleId = (id: bigint | string): boolean => {
  try {
    return BigInt(id) >= SAMPLE_ID_MIN;
  } catch {
    return false;
  }
};

const HOUR = 3600;
const DAY = 86_400;
const USDC = 1_000_000n;
/** The dispute window the sample outcomes use (an hour, as on the test network). */
const SAMPLE_WINDOW = HOUR;
/** Rebuild the sample market this often so open auctions keep running in the future. */
const MAX_AGE_SECONDS = 6 * HOUR;

type Fate = 'open' | 'cleared' | 'unfilled' | 'triggered' | 'expired';

type SampleSpec = {
  place: string;
  template: 'rain.rolling_max' | 'wildfire.perimeter';
  lat: string;
  lon: string;
  kind: 'home' | 'farm' | 'business';
  limit: number; // USDC
  declared: number; // USDC
  maxRateBps: number;
  daysAgo: number; // when the request was listed
  auctionDays: number;
  /** Rain only: threshold in tenths of a millimetre and the rolling window in hours. */
  rain?: { threshold: number; windowHours: number; observed?: number };
  bids: [capacityUsdc: number, rateBps: number][];
  fate: Fate;
};

// Places with a real flood or wildfire history; amounts and rates are illustrative.
export const SPECS: SampleSpec[] = [
  // Open auctions, listed in the last ten days.
  { place: 'Tamarindo', template: 'rain.rolling_max', lat: '10.299', lon: '-85.837', kind: 'business', limit: 12_000, declared: 60_000, maxRateBps: 900, daysAgo: 2, auctionDays: 9, rain: { threshold: 2000, windowHours: 72 }, bids: [[5_000, 520], [4_000, 610], [6_000, 700]], fate: 'open' },
  { place: 'Nosara', template: 'rain.rolling_max', lat: '9.976', lon: '-85.653', kind: 'home', limit: 8_000, declared: 40_000, maxRateBps: 1_100, daysAgo: 1, auctionDays: 8, rain: { threshold: 1800, windowHours: 72 }, bids: [[3_000, 640], [2_500, 780]], fate: 'open' },
  { place: 'Puerto Viejo', template: 'rain.rolling_max', lat: '9.656', lon: '-82.754', kind: 'business', limit: 15_000, declared: 90_000, maxRateBps: 1_200, daysAgo: 4, auctionDays: 12, rain: { threshold: 2500, windowHours: 72 }, bids: [[6_000, 880], [5_000, 950], [5_000, 1_050], [3_000, 1_150]], fate: 'open' },
  { place: 'San Carlos', template: 'rain.rolling_max', lat: '10.322', lon: '-84.428', kind: 'farm', limit: 20_000, declared: 85_000, maxRateBps: 800, daysAgo: 6, auctionDays: 11, rain: { threshold: 2200, windowHours: 72 }, bids: [[10_000, 450], [8_000, 520]], fate: 'open' },
  { place: 'Quepos', template: 'rain.rolling_max', lat: '9.431', lon: '-84.161', kind: 'home', limit: 6_000, declared: 30_000, maxRateBps: 1_000, daysAgo: 3, auctionDays: 10, rain: { threshold: 1800, windowHours: 48 }, bids: [], fate: 'open' },
  { place: 'Turrialba', template: 'rain.rolling_max', lat: '9.904', lon: '-83.684', kind: 'farm', limit: 9_000, declared: 45_000, maxRateBps: 950, daysAgo: 5, auctionDays: 9, rain: { threshold: 1600, windowHours: 72 }, bids: [[4_000, 590]], fate: 'open' },
  { place: 'Malibu', template: 'wildfire.perimeter', lat: '34.035', lon: '-118.689', kind: 'home', limit: 25_000, declared: 120_000, maxRateBps: 1_400, daysAgo: 2, auctionDays: 10, bids: [[10_000, 980], [9_000, 1_100], [8_000, 1_250]], fate: 'open' },
  { place: 'Santa Rosa', template: 'wildfire.perimeter', lat: '38.464', lon: '-122.714', kind: 'home', limit: 18_000, declared: 95_000, maxRateBps: 1_300, daysAgo: 7, auctionDays: 13, bids: [[7_000, 860], [6_000, 940]], fate: 'open' },
  { place: 'Paradise', template: 'wildfire.perimeter', lat: '39.760', lon: '-121.621', kind: 'business', limit: 10_000, declared: 70_000, maxRateBps: 1_500, daysAgo: 1, auctionDays: 7, bids: [], fate: 'open' },
  { place: 'Altadena', template: 'wildfire.perimeter', lat: '34.190', lon: '-118.131', kind: 'home', limit: 14_000, declared: 80_000, maxRateBps: 1_250, daysAgo: 8, auctionDays: 12, bids: [[5_000, 900], [5_000, 990], [4_000, 1_120]], fate: 'open' },
  // Cleared in the last month; their terms are running.
  { place: 'Liberia', template: 'rain.rolling_max', lat: '10.635', lon: '-85.437', kind: 'business', limit: 10_000, declared: 50_000, maxRateBps: 1_000, daysAgo: 24, auctionDays: 7, rain: { threshold: 2000, windowHours: 72 }, bids: [[4_000, 560], [4_000, 620], [4_000, 760]], fate: 'cleared' },
  { place: 'Tarrazú', template: 'rain.rolling_max', lat: '9.650', lon: '-84.020', kind: 'farm', limit: 16_000, declared: 70_000, maxRateBps: 900, daysAgo: 21, auctionDays: 6, rain: { threshold: 1500, windowHours: 72 }, bids: [[8_000, 480], [6_000, 530], [5_000, 690]], fate: 'cleared' },
  { place: 'Golfito', template: 'rain.rolling_max', lat: '8.639', lon: '-83.183', kind: 'home', limit: 5_000, declared: 25_000, maxRateBps: 1_100, daysAgo: 17, auctionDays: 5, rain: { threshold: 2400, windowHours: 72 }, bids: [[3_000, 700], [3_000, 820]], fate: 'cleared' },
  { place: 'Pacific Palisades', template: 'wildfire.perimeter', lat: '34.046', lon: '-118.527', kind: 'home', limit: 20_000, declared: 110_000, maxRateBps: 1_300, daysAgo: 28, auctionDays: 6, bids: [[9_000, 870], [8_000, 960], [6_000, 1_180]], fate: 'cleared' },
  { place: 'Boulder', template: 'wildfire.perimeter', lat: '40.015', lon: '-105.271', kind: 'home', limit: 12_000, declared: 75_000, maxRateBps: 1_200, daysAgo: 19, auctionDays: 7, bids: [[6_000, 790], [7_000, 880]], fate: 'cleared' },
  { place: 'Jacó', template: 'rain.rolling_max', lat: '9.615', lon: '-84.629', kind: 'business', limit: 7_000, declared: 35_000, maxRateBps: 1_000, daysAgo: 13, auctionDays: 4, rain: { threshold: 2100, windowHours: 72 }, bids: [[4_000, 610], [3_000, 720]], fate: 'cleared' },
  // Settled: one rain and one wildfire payout, two terms that ended without a trigger.
  { place: 'Nicoya', template: 'rain.rolling_max', lat: '10.148', lon: '-85.452', kind: 'farm', limit: 8_000, declared: 40_000, maxRateBps: 1_000, daysAgo: 29, auctionDays: 4, rain: { threshold: 1800, windowHours: 72, observed: 2134 }, bids: [[5_000, 650], [4_000, 790]], fate: 'triggered' },
  { place: 'Ojai', template: 'wildfire.perimeter', lat: '34.448', lon: '-119.243', kind: 'home', limit: 9_000, declared: 60_000, maxRateBps: 1_400, daysAgo: 29, auctionDays: 4, bids: [[5_000, 1_020], [5_000, 1_150]], fate: 'triggered' },
  { place: 'Santa Cruz', template: 'rain.rolling_max', lat: '10.261', lon: '-85.585', kind: 'business', limit: 6_000, declared: 30_000, maxRateBps: 900, daysAgo: 27, auctionDays: 3, rain: { threshold: 2200, windowHours: 72, observed: 1416 }, bids: [[3_500, 540], [3_000, 600]], fate: 'expired' },
  { place: 'Orotina', template: 'rain.rolling_max', lat: '9.912', lon: '-84.524', kind: 'farm', limit: 4_000, declared: 20_000, maxRateBps: 850, daysAgo: 26, auctionDays: 3, rain: { threshold: 2000, windowHours: 48, observed: 1188 }, bids: [[4_000, 500]], fate: 'expired' },
  // Ended without enough funded capacity: the deposit went back to the buyer.
  { place: 'Cañas', template: 'rain.rolling_max', lat: '10.428', lon: '-85.096', kind: 'farm', limit: 11_000, declared: 45_000, maxRateBps: 600, daysAgo: 15, auctionDays: 5, rain: { threshold: 1900, windowHours: 72 }, bids: [[3_000, 580]], fate: 'unfilled' },
  { place: 'Big Sur', template: 'wildfire.perimeter', lat: '36.270', lon: '-121.807', kind: 'home', limit: 15_000, declared: 85_000, maxRateBps: 700, daysAgo: 11, auctionDays: 4, bids: [], fate: 'unfilled' },
];

/** Deterministic accounts in this deployment's chain format: the same sample buyers and backers on every rebuild. */
const account = (n: number): string => {
  const seed = createHash('sha256').update(`parasol-sample-${n}`).digest();
  return isSolana() ? SolanaKeypair.fromSeed(seed).publicKey.toBase58() : Keypair.fromRawEd25519Seed(seed).publicKey();
};
const BACKERS = Array.from({ length: 9 }, (_, i) => account(100 + i));
const signed = (tx: UnsignedTx) => `signed-by:${tx.signer}|${tx.xdr}`;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const iso = (t: number) => new Date(t * 1000).toISOString().replace('.000Z', 'Z');

type Body = Record<string, unknown>;
async function ok(run: Promise<{ status: number; body: unknown }>, what: string): Promise<Body> {
  const res = await run;
  if (res.status >= 300) throw new Error(`sample market: ${what} failed (${res.status}) ${JSON.stringify(res.body)}`);
  return res.body as Body;
}

export type SampleMarket = { db: Db; escrow: InMemoryEscrow; builtAt: number; place: Map<string, string> };

async function signPendingArbiterActions(db: Db, escrow: InMemoryEscrow, requestId: bigint): Promise<void> {
  for (const a of await listPendingArbiterActions(db)) {
    if (a.requestId !== requestId) continue;
    const tx = await prepareArbiterAction(db, escrow, a.id);
    await submitArbiterAction(db, escrow, a.id, tx, signed(tx));
  }
}

async function build(now: number): Promise<SampleMarket> {
  const { openPgliteDb } = await import('@parasol/db/pglite');
  // The web app runs from apps/web, tests and scripts from the repo root.
  const migrationsFolder = [
    process.env.PARASOL_MIGRATIONS_DIR,
    path.resolve(process.cwd(), '../../packages/db/drizzle'),
    path.resolve(process.cwd(), 'packages/db/drizzle'),
  ].find((dir): dir is string => !!dir && existsSync(path.join(dir, 'meta', '_journal.json')));
  const { db, client } = await openPgliteDb(migrationsFolder ? { migrationsFolder } : {});
  await client.exec(`alter sequence requests_id_seq restart with ${SAMPLE_ID_MIN}`);
  const escrow = new InMemoryEscrow(0, marketConfig().arbiter);
  const place = new Map<string, string>();
  const base = now - (now % HOUR);

  for (const [i, s] of SPECS.entries()) {
    const buyer = account(i + 1);
    const listedAt = base - s.daysAgo * DAY + (i % 5) * HOUR;
    const auctionEnd = listedAt + s.auctionDays * DAY;
    const wait = s.template === 'wildfire.perimeter' ? 14 * DAY : DAY;
    const termStart = auctionEnd + wait;
    const settledFate = s.fate === 'triggered' || s.fate === 'expired';
    // Settled terms are short so they have ended; running ones last a year.
    const termEnd = settledFate ? Math.min(termStart + 4 * DAY, base - 2 * DAY) : termStart + 365 * DAY;

    const created = await ok(
      createRequestApi(
        db,
        {
          buyer,
          exposed: true,
          templateId: s.template,
          lat: s.lat,
          lon: s.lon,
          limit: (BigInt(s.limit) * USDC).toString(),
          maxRateBps: s.maxRateBps,
          auctionEnd,
          termStart,
          termEnd,
          exposure: { kind: s.kind, declaredValue: (BigInt(s.declared) * USDC).toString() },
          ...(s.rain ? { threshold: s.rain.threshold, params: { windowHours: s.rain.windowHours } } : {}),
        },
        listedAt,
      ),
      `request ${s.place}`,
    );
    const id = BigInt((created.request as { id: string }).id);
    place.set(id.toString(), s.place);
    await client.query('update requests set created_at = to_timestamp($1) where id = $2', [listedAt, id.toString()]);

    const dep = await ok(prepareDepositApi(db, escrow, id, { from: buyer }, listedAt + 600), `deposit ${s.place}`);
    await ok(confirmDepositApi(db, escrow, id, { tx: dep.tx, signedXdr: signed(dep.tx as UnsignedTx) }, listedAt + 700), `deposit ${s.place}`);

    // Bids arrive spread over the auction so far: never in the future, never after it ends.
    const bidSpan = Math.min(auctionEnd, now - HOUR) - listedAt;
    for (const [j, [capacity, rateBps]] of s.bids.entries()) {
      const at = listedAt + 1_200 + Math.floor(((j + 1) * bidSpan) / (s.bids.length + 1)) - 1_800;
      const backer = BACKERS[(i + j) % BACKERS.length]!;
      const placed = await ok(placeBidApi(db, escrow, id, { backer, capacity: (BigInt(capacity) * USDC).toString(), rateBps }, at), `bid ${s.place}`);
      const bidId = BigInt((placed.bid as { id: string }).id);
      await ok(confirmBidApi(db, escrow, id, bidId, { tx: placed.tx, signedXdr: signed(placed.tx as UnsignedTx) }, at + 60), `bid ${s.place}`);
    }

    if (s.fate === 'open') continue;
    await ok(clearApi(db, escrow, id, auctionEnd + HOUR), `clearing ${s.place}`);
    await signPendingArbiterActions(db, escrow, id); // the clearing split of the buyer's deposit
    if (!settledFate) continue;

    const triggered = s.fate === 'triggered';
    const postedAt = triggered ? Math.min(termStart + 2 * DAY, termEnd - HOUR) : termEnd + HOUR;
    const dataSha256 = sha(`sample:${id}:${postedAt}`);
    await postOutcome(
      db,
      id,
      {
        triggered,
        evidenceRef: `sample://${s.template}/${id}`,
        dataVersion: 'sample-1',
        dataSha256,
        retrievedAtUtc: iso(postedAt - 600),
        postedAt,
        ...(s.rain?.observed !== undefined
          ? { observedValue: s.rain.observed, windowStartUtc: iso(postedAt - s.rain.windowHours * HOUR), windowEndUtc: iso(postedAt) }
          : {}),
      },
      postedAt + SAMPLE_WINDOW,
    );
    await settleProtection(db, escrow, id, postedAt + SAMPLE_WINDOW + 60, SAMPLE_WINDOW);
    await signPendingArbiterActions(db, escrow, id); // the payout to the buyer
  }
  return { db, escrow, builtAt: now, place };
}

type Holder = { pending?: Promise<SampleMarket> };
const holder: Holder = ((globalThis as { __parasolSample?: Holder }).__parasolSample ??= {});

/** The sample market, built on first use and rebuilt every few hours so its open auctions stay open. */
export async function getSampleMarket(now = Math.floor(Date.now() / 1000)): Promise<SampleMarket> {
  const current = holder.pending ? await holder.pending.catch(() => undefined) : undefined;
  if (current && now - current.builtAt < MAX_AGE_SECONDS) return current;
  holder.pending = build(now);
  holder.pending.catch(() => {
    holder.pending = undefined; // try again on the next request instead of caching the failure
  });
  return holder.pending;
}
