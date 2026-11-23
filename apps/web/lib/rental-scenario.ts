// The vacation rental scenario (E10-S2): a guided example on the existing rain.rolling_max template, with figures
// read from their own records. The historical measurement comes from a recorded ERA5 fixture (source, grid cell and
// window verifiable); the Tarrazú replay comes from this deployment's request book, by the id in
// DEMO_RAIN_REPLAY_REQUEST_ID. Nothing here is invented: when a record is missing, the page says so.
import { evaluateRainRollingMax } from '@parasol/core';
import { getProtection, getRequest, type Db } from '@parasol/db';
import { loadEra5Fixture, type Era5Fixture } from '@parasol/resolver';
import { loadFixtures } from './fixtures';

/** The guided terms: SPEC §11 test 8 on the Liberia (Guanacaste) ERA5 cell, 72 h, 200.0 mm. */
export const RENTAL_TERMS = {
  templateId: 'rain.rolling_max',
  region: 'Guanacaste, Costa Rica',
  lat: 10.59,
  lon: -85.54,
  windowHours: 72,
  thresholdTenths: 2000,
} as const;

export type RentalMeasurement = {
  observedTenths: number;
  windowStartUtc: string;
  windowEndUtc: string;
  triggered: boolean;
  gridCell: Era5Fixture['gridCell'];
  period: { startDate: string; endDate: string };
  provider: string;
  dataset: string;
  licence: string;
  attribution: string;
  sourceUrl: string;
  sha256: string;
};

/** The largest 72 h rainfall in the recorded fixture for the rental's point, or null when none is stored. */
export function rentalMeasurement(fixtures: Era5Fixture[] = loadFixtures().era5 as Era5Fixture[]): RentalMeasurement | null {
  const f = fixtures.find((x) => x.requested.latitude === RENTAL_TERMS.lat && x.requested.longitude === RENTAL_TERMS.lon);
  if (!f) return null;
  try {
    const series = loadEra5Fixture(f); // checks the stored SHA-256
    const e = evaluateRainRollingMax(series, RENTAL_TERMS.windowHours, RENTAL_TERMS.thresholdTenths, f.sourceUrl);
    // Only a crossing pins its 72 h window, so show a measurement only when the evaluator returns one.
    if (e.status !== 'triggered' || e.observedValue === undefined || !e.windowStartUtc || !e.windowEndUtc) return null;
    return {
      observedTenths: e.observedValue,
      windowStartUtc: e.windowStartUtc,
      windowEndUtc: e.windowEndUtc,
      triggered: e.status === 'triggered',
      gridCell: f.gridCell,
      period: { startDate: f.requested.startDate, endDate: f.requested.endDate },
      provider: f.source.provider,
      dataset: f.source.dataset,
      licence: f.source.license,
      attribution: f.source.attribution,
      sourceUrl: f.sourceUrl,
      sha256: f.sha256,
    };
  } catch {
    return null;
  }
}

export type TarrazuReplay =
  | {
      available: true;
      id: string;
      status: string;
      limit: bigint;
      filledLimit?: bigint;
      clearingRateBps?: number;
      price?: bigint;
      backers?: number;
      outcome?: { triggered: boolean; observedValue?: number };
    }
  | { available: false; reason: string };

// The Tarrazú replay point (SPEC §10); a configured id must point at a rain request about here.
const TARRAZU = { latMicro: 9_660_000, lonMicro: -84_020_000, toleranceMicro: 50_000 };

export async function tarrazuReplay(db: Db, idText: string | undefined = process.env.DEMO_RAIN_REPLAY_REQUEST_ID): Promise<TarrazuReplay> {
  if (!idText || !/^\d+$/.test(idText)) return { available: false, reason: 'No historical replay is configured on this deployment.' };
  const request = await getRequest(db, BigInt(idText));
  if (!request) return { available: false, reason: `Replay request #${idText} is not in this deployment's request book.` };
  const near = Math.abs(request.latMicro - TARRAZU.latMicro) <= TARRAZU.toleranceMicro && Math.abs(request.lonMicro - TARRAZU.lonMicro) <= TARRAZU.toleranceMicro;
  if (request.templateId !== 'rain.rolling_max' || !near) {
    return { available: false, reason: `Request #${idText} is not the Tarrazú rainfall replay.` };
  }
  const protection = await getProtection(db, request.id);
  return {
    available: true,
    id: idText,
    status: protection?.status ?? request.status,
    limit: request.limit,
    filledLimit: protection?.filledLimit,
    clearingRateBps: protection?.clearingRateBps,
    price: protection?.price,
    backers: protection?.shares.length,
    outcome: protection?.outcome ? { triggered: protection.outcome.triggered, observedValue: protection.outcome.observedValue } : undefined,
  };
}
