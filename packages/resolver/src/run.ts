// Runs a protection's template adapter over stored fixtures and returns the evidence an `Outcome` needs
// (SPEC §1 invariants 4–5, §3, §7; D11, D13). Fail closed: any doubt about the data is `insufficient_data`.
import { evaluateRainRollingMax, WILDFIRE_DEFAULTS, type Evaluation, type LonLat, type WildfireParams } from '@parasol/core';
import { ERA5_SOURCE, loadEra5Fixture, parseOpenMeteoEra5, seriesForTerm, type Era5Fixture } from './rain';
import { loadUsgsFixture, resolveQuake } from './quake';
import type { UsgsFixture } from './usgs-query';
import { loadWfigsFixture, resolveWildfire, type WildfireData } from './wildfire';
import type { WfigsFixture } from './wfigs-query';

/** Stored source data the resolver may read, by provider. */
export type ResolverFixtures = { wfigs: WfigsFixture[]; era5: Era5Fixture[]; usgs: UsgsFixture[] };

export type ResolveInput = {
  templateId: string;
  point: LonLat; // [lon, lat] in degrees
  params: Record<string, number>;
  threshold?: number; // template unit (integer)
  termStartUtc: string;
  termEndUtc: string;
};

/** Everything an `Outcome` carries except when it was posted. */
export type ResolvedOutcome = {
  triggered: boolean;
  observedValue?: number;
  windowStartUtc?: string;
  windowEndUtc?: string;
  evidenceRef: string;
  dataVersion: string;
  dataSha256: string;
  retrievedAtUtc: string;
  sourceUrl: string;
};

export type Resolution = { status: 'resolved'; outcome: ResolvedOutcome } | { status: 'insufficient_data'; reason: string };

/** ERA5 grid cells are 0.25°: a point belongs to the cell whose centre is within half a cell. */
const ERA5_HALF_CELL = 0.125;

type Candidate = { evaluation: Evaluation; dataVersion: string; dataSha256: string; retrievedAtUtc: string; sourceUrl: string };

/**
 * Evaluates every fixture that could answer the question. A trigger found in any of them stands (early
 * trigger, SPEC §7); otherwise a fixture that covers the whole question must say "not triggered".
 */
export function resolveProtection(input: ResolveInput, fixtures: ResolverFixtures): Resolution {
  let candidates: Candidate[];
  try {
    candidates = candidatesFor(input, fixtures);
  } catch (e) {
    return { status: 'insufficient_data', reason: `data could not be read: ${(e as Error).message}` };
  }
  if (candidates.length === 0) return { status: 'insufficient_data', reason: `no stored data covers this ${input.templateId} protection` };
  const pick = candidates.find((c) => c.evaluation.status === 'triggered') ?? candidates.find((c) => c.evaluation.status === 'not_triggered');
  if (!pick || pick.evaluation.status === 'insufficient_data') {
    const reasons = candidates.map((c) => (c.evaluation.status === 'insufficient_data' ? c.evaluation.reason : '')).filter(Boolean);
    return { status: 'insufficient_data', reason: reasons.join('; ') || 'no complete data' };
  }
  const e = pick.evaluation;
  const outcome: ResolvedOutcome = {
    triggered: e.status === 'triggered',
    evidenceRef: e.evidenceRef,
    dataVersion: pick.dataVersion,
    dataSha256: pick.dataSha256,
    retrievedAtUtc: pick.retrievedAtUtc,
    sourceUrl: pick.sourceUrl,
  };
  if (e.observedValue !== undefined) outcome.observedValue = e.observedValue;
  if (e.status === 'triggered') {
    if (e.windowStartUtc !== undefined) outcome.windowStartUtc = e.windowStartUtc;
    if (e.windowEndUtc !== undefined) outcome.windowEndUtc = e.windowEndUtc;
  }
  return { status: 'resolved', outcome };
}

function intParam(params: Record<string, number>, name: string): number {
  const v = params[name];
  if (v === undefined || !Number.isSafeInteger(v)) throw new Error(`parameter ${name} must be an integer`);
  return v;
}

function intThreshold(t: number | undefined): number {
  if (t === undefined || !Number.isSafeInteger(t)) throw new Error('threshold must be an integer in the template unit');
  return t;
}

const wildfireCache = new WeakMap<WfigsFixture, WildfireData>();

function candidatesFor(input: ResolveInput, fixtures: ResolverFixtures): Candidate[] {
  const { point, params, termStartUtc, termEndUtc } = input;
  switch (input.templateId) {
    case 'wildfire.perimeter': {
      const wp: WildfireParams = {
        radiusM: params.radiusM ?? WILDFIRE_DEFAULTS.radiusM,
        minAcres: params.minAcres ?? WILDFIRE_DEFAULTS.minAcres,
        minIgnitionDistanceM: params.minIgnitionDistanceM ?? WILDFIRE_DEFAULTS.minIgnitionDistanceM,
      };
      return fixtures.wfigs.map((fx) => {
        let data = wildfireCache.get(fx);
        if (!data) {
          data = loadWfigsFixture(fx); // checks every stored hash
          wildfireCache.set(fx, data);
        }
        return {
          evaluation: resolveWildfire(point, termStartUtc, termEndUtc, data, wp),
          dataVersion: `${fx.source.provider}: ${fx.source.dataset}`,
          dataSha256: data.dataSha256,
          retrievedAtUtc: data.retrievedAtUtc,
          sourceUrl: fx.perimeters.sourceUrl,
        };
      });
    }
    case 'rain.rolling_max': {
      const windowHours = intParam(params, 'windowHours');
      const threshold = intThreshold(input.threshold);
      const [lon, lat] = point;
      return fixtures.era5
        .filter((fx) => Math.abs(fx.gridCell.latitude - lat) <= ERA5_HALF_CELL && Math.abs(fx.gridCell.longitude - lon) <= ERA5_HALF_CELL)
        .map((fx) => {
          loadEra5Fixture(fx); // checks the stored hash
          const series = seriesForTerm(parseOpenMeteoEra5(fx.response), termStartUtc, termEndUtc);
          let evaluation = evaluateRainRollingMax(series, windowHours, threshold, fx.sourceUrl);
          // A missing hour is never zero: "not triggered" needs every hour of the term (SPEC §1 invariant 4).
          const missing = series.tenths.filter((v) => v === null).length;
          if (evaluation.status === 'not_triggered' && missing > 0) {
            evaluation = { status: 'insufficient_data', reason: `${missing} hour(s) of the term are missing from ERA5 data` };
          }
          return { evaluation, dataVersion: ERA5_SOURCE.dataset, dataSha256: fx.sha256, retrievedAtUtc: fx.retrievedAtUtc, sourceUrl: fx.sourceUrl };
        });
    }
    case 'quake.magnitude_radius': {
      const radiusKm = intParam(params, 'radiusKm');
      const threshold = intThreshold(input.threshold);
      return fixtures.usgs.map((fx) => {
        const catalog = loadUsgsFixture(fx); // checks the stored hash
        return {
          evaluation: resolveQuake(point, termStartUtc, termEndUtc, threshold, radiusKm, catalog),
          dataVersion: `${fx.source.provider}: ${fx.source.dataset}`,
          dataSha256: fx.sha256,
          retrievedAtUtc: fx.retrievedAtUtc,
          sourceUrl: fx.sourceUrl,
        };
      });
    }
    default:
      throw new Error(`unknown template ${input.templateId}`);
  }
}
