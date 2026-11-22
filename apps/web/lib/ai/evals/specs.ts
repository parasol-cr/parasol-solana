// The 20 risk-brief eval cases (E8-T1): request inputs across the three templates, run through `buildFacts` on the
// real fixtures. The committed `cases/*.json` are those facts; `apps/web/test/brief-evals.test.ts` checks that they
// still match the fixtures (regenerate with UPDATE_EVAL_CASES=1).
import { readFileSync } from 'node:fs';
import { buildFacts, type Era5Fixture, type FactsInput, type RiskFacts, type UsgsFixture, type WfigsFixture } from '@parasol/resolver';

export type EvalSpec = { id: string; description: string; input: (load: <T>(path: string) => T) => FactsInput };
export type EvalCase = { id: string; description: string; facts: RiskFacts };

const W = 'wfigs/palisades-2025.json', T = 'era5/tarrazu-2024.json', L = 'era5/liberia-2017.json', N = 'usgs/nicoya-2012.json';

const fire = (id: string, description: string, lat: number, lon: number, rates: number[] = [], radiusKm = 2): EvalSpec => ({
  id, description,
  input: (load) => ({ templateId: 'wildfire.perimeter', lat, lon, fixture: load<WfigsFixture>(W), nearbyClearingRatesBps: rates, nearbyRadiusKm: radiusKm }),
});
const rain = (id: string, description: string, file: string, lat: number, lon: number, windowHours: number, thresholdTenthsMm: number, rates: number[] = []): EvalSpec => ({
  id, description,
  input: (load) => ({ templateId: 'rain.rolling_max', lat, lon, windowHours, thresholdTenthsMm, fixture: load<Era5Fixture>(file), nearbyClearingRatesBps: rates, nearbyRadiusKm: 25 }),
});
const quake = (id: string, description: string, lat: number, lon: number, radiusKm: number, thresholdTenths: number, rates: number[] = []): EvalSpec => ({
  id, description,
  input: (load) => ({ templateId: 'quake.magnitude_radius', lat, lon, radiusKm, thresholdTenths, fixture: load<UsgsFixture>(N), nearbyClearingRatesBps: rates, nearbyRadiusKm: 50 }),
});

export const EVAL_SPECS: EvalSpec[] = [
  fire('01-wildfire-inside', 'Palisades grid point inside the perimeter', 34.045, -118.535, [420, 510, 380]),
  fire('02-wildfire-inside-east', 'Palisades grid point inside, east side', 34.05, -118.52, [450]),
  fire('03-wildfire-edge-50m', 'Grid point ~50 m outside the perimeter', 34.04, -118.575, [400, 420]),
  fire('04-wildfire-150m', 'Grid point ~150 m outside the perimeter', 34.04, -118.565),
  fire('05-wildfire-2km', 'Grid point ~2.1 km outside the perimeter', 34.045, -118.485, [300]),
  fire('06-wildfire-northeast', 'Grid point near the north-east corner of the queried area', 34.15, -118.42),
  fire('07-wildfire-west', 'Grid point in the west of the queried area', 34.0, -118.7, [250, 275], 5),
  rain('08-rain-tarrazu-400', 'Tarrazú coffee farm, 72 h, 400.0 mm (SPEC §10)', T, 9.66, -84.02, 72, 4000, [610, 640]),
  rain('09-rain-tarrazu-300', 'Tarrazú, 72 h, 300.0 mm', T, 9.66, -84.02, 72, 3000),
  rain('10-rain-tarrazu-500', 'Tarrazú, 72 h, 500.0 mm (above the largest value)', T, 9.66, -84.02, 72, 5000, [350]),
  rain('11-rain-tarrazu-24h', 'Tarrazú, 24 h, 150.0 mm', T, 9.66, -84.02, 24, 1500),
  rain('12-rain-liberia-200', 'Liberia, 72 h, 200.0 mm (Hurricane Nate, SPEC test 8)', L, 10.59, -85.54, 72, 2000, [700]),
  rain('13-rain-liberia-48h', 'Liberia, 48 h, 150.0 mm', L, 10.59, -85.54, 48, 1500),
  rain('14-rain-liberia-24h', 'Liberia, 24 h, 300.0 mm', L, 10.59, -85.54, 24, 3000, [520, 560, 590]),
  quake('15-quake-nicoya-70', 'Nicoya shop, M7.0 within 50 km (SPEC test 10)', 10.15, -85.45, 50, 70, [480]),
  quake('16-quake-nicoya-60', 'Nicoya shop, M6.0 within 50 km', 10.15, -85.45, 50, 60),
  quake('17-quake-nicoya-80', 'Nicoya shop, M8.0 within 30 km', 10.15, -85.45, 30, 80, [300, 320]),
  quake('18-quake-nicoya-20km', 'Nicoya shop, M7.0 within 20 km', 10.15, -85.45, 20, 70),
  quake('19-quake-west-4km', 'Point ~30 km west, M7.0 within 4 km (no event)', 10.15, -85.72, 4, 70),
  quake('20-quake-epicentre-10km', 'Point near the 2012 epicentre, M7.5 within 10 km', 10.085, -85.315, 10, 75, [900]),
];

/** Loads a fixture from the repository's `data/` folder. */
export function loadFixture<T>(path: string): T {
  return JSON.parse(readFileSync(new URL(`../../../../../data/${path}`, import.meta.url), 'utf8')) as T;
}

export function buildCase(spec: EvalSpec): EvalCase {
  return { id: spec.id, description: spec.description, facts: buildFacts(spec.input(loadFixture)).facts };
}
