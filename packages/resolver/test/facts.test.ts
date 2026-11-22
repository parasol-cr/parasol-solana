import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bpsDisplay, buildFacts, distanceDisplay, tenthsDisplay, type Era5Fixture, type UsgsFixture, type WfigsFixture } from '../src/index';

const load = <T>(p: string): T => JSON.parse(readFileSync(new URL(`../../../data/${p}`, import.meta.url), 'utf8')) as T;
const WFIGS = load<WfigsFixture>('wfigs/palisades-2025.json');
const TARRAZU = load<Era5Fixture>('era5/tarrazu-2024.json');
const LIBERIA = load<Era5Fixture>('era5/liberia-2017.json');
const NICOYA = load<UsgsFixture>('usgs/nicoya-2012.json');

/** Every number anywhere in a value is an integer, except the location coordinates the request gave. */
function nonIntegers(v: unknown, path = ''): string[] {
  if (typeof v === 'number') return Number.isSafeInteger(v) ? [] : [path];
  if (Array.isArray(v)) return v.flatMap((x, i) => nonIntegers(x, `${path}[${i}]`));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => nonIntegers(x, `${path}.${k}`));
  return [];
}
const COORDS = ['.location.lat', '.location.lon', '.gridCell.lat', '.gridCell.lon'];

describe('integer formatting', () => {
  it('formats integers without floating point', () => {
    expect(tenthsDisplay(4624)).toBe('462.4');
    expect(tenthsDisplay(4000)).toBe('400.0');
    expect(tenthsDisplay(7)).toBe('0.7');
    expect(bpsDisplay(420)).toBe('4.20%');
    expect(bpsDisplay(5)).toBe('0.05%');
    expect(distanceDisplay(850)).toBe('850 m');
    expect(distanceDisplay(2091)).toBe('2.1 km');
    expect(() => tenthsDisplay(1.5)).toThrow();
  });
});

describe('wildfire facts (Palisades fixture)', () => {
  it('a point ~2.1 km outside the Palisades perimeter: nearest perimeter and fires within 5 km', () => {
    const { facts, provenance } = buildFacts({ templateId: 'wildfire.perimeter', lat: 34.045, lon: -118.485, fixture: WFIGS, nearbyClearingRatesBps: [420, 380], nearbyRadiusKm: 2 });
    expect(facts).toMatchObject({
      templateId: 'wildfire.perimeter',
      dataPeriod: { start: '2024-07-01', end: '2025-07-01' },
      perimetersInData: 5,
      nearestPerimeter: { fireName: 'PALISADES', distanceM: 2091, distanceDisplay: '2.1 km', acres: 23448, discovered: '2025-01-07' },
      firesWithin: { radiusKm: 5, count: 1 },
      nearbyClearing: { radiusKm: 2, count: 2, ratesBps: [420, 380], ratesDisplay: ['4.20%', '3.80%'] },
    });
    expect(provenance.dataSha256).toBe(WFIGS.sha256);
    expect(provenance.sourceUrls[0]).toBe(WFIGS.perimeters.sourceUrl);
    expect(nonIntegers(facts).filter((p) => !COORDS.includes(p))).toEqual([]);
  });

  it('a point inside the perimeter is at distance 0', () => {
    const { facts } = buildFacts({ templateId: 'wildfire.perimeter', lat: 34.045, lon: -118.535, fixture: WFIGS });
    expect(facts.templateId === 'wildfire.perimeter' && facts.nearestPerimeter).toMatchObject({ fireName: 'PALISADES', distanceM: 0, distanceDisplay: '0 m' });
  });

  it('keeps no hashes or URLs in the facts the AI sees', () => {
    const text = JSON.stringify(buildFacts({ templateId: 'wildfire.perimeter', lat: 34.045, lon: -118.535, fixture: WFIGS }).facts);
    expect(text).not.toMatch(/[0-9a-f]{64}|https?:/);
  });

  it('fails closed on a tampered fixture', () => {
    const bad = { ...WFIGS, perimeters: { ...WFIGS.perimeters, body: WFIGS.perimeters.body.replace('PALISADES', 'PALISADEZ') } };
    expect(() => buildFacts({ templateId: 'wildfire.perimeter', lat: 34.045, lon: -118.535, fixture: bad })).toThrow(/sha256/);
  });
});

describe('rainfall facts (ERA5 fixtures)', () => {
  it('Tarrazú, 72 h, threshold 400.0 mm: largest 462.4 mm in November 2024, reached in 1 of 2 years with data', () => {
    const { facts } = buildFacts({ templateId: 'rain.rolling_max', lat: 9.66, lon: -84.02, windowHours: 72, thresholdTenthsMm: 4000, fixture: TARRAZU });
    expect(facts).toMatchObject({
      windowHours: 72,
      threshold: { tenthsMm: 4000, display: '400.0 mm' },
      yearsWithData: 2,
      yearsReachedThreshold: 1,
      years: [
        { year: 2024, fullYear: false, maxTenthsMm: 4624, maxDisplay: '462.4 mm', reachedThreshold: true },
        { year: 2025, fullYear: false, reachedThreshold: false },
      ],
      largest: { tenthsMm: 4624, display: '462.4 mm' },
      missingHours: 0,
    });
    expect(facts.templateId === 'rain.rolling_max' && facts.largest!.windowEnd.startsWith('2024-11')).toBe(true);
    expect(nonIntegers(facts).filter((p) => !COORDS.includes(p))).toEqual([]);
  });

  it('Liberia, 72 h, threshold 200.0 mm: largest 213.9 mm in the window ending 2017-10-06T18:00Z (SPEC test 8)', () => {
    const { facts } = buildFacts({ templateId: 'rain.rolling_max', lat: 10.59, lon: -85.54, windowHours: 72, thresholdTenthsMm: 2000, fixture: LIBERIA });
    expect(facts).toMatchObject({ yearsWithData: 1, yearsReachedThreshold: 1, largest: { tenthsMm: 2139, windowEnd: '2017-10-06T18:00:00.000Z' } });
  });

  it('a threshold above the largest value is reached in no year', () => {
    const { facts } = buildFacts({ templateId: 'rain.rolling_max', lat: 9.66, lon: -84.02, windowHours: 72, thresholdTenthsMm: 5000, fixture: TARRAZU });
    expect(facts).toMatchObject({ yearsReachedThreshold: 0, largest: { tenthsMm: 4624 } });
  });
});

describe('earthquake facts (USGS fixture)', () => {
  it('Nicoya shop, 50 km, M7.0: largest M7.6 on 2012-09-05', () => {
    const { facts } = buildFacts({ templateId: 'quake.magnitude_radius', lat: 10.15, lon: -85.45, radiusKm: 50, thresholdTenths: 70, fixture: NICOYA });
    expect(facts).toMatchObject({
      radiusKm: 50,
      threshold: { magnitudeTenths: 70, display: 'M7.0' },
      catalogMinMagnitude: { magnitudeTenths: 60, display: 'M6.0' },
      quakesWithinRadius: 2,
      quakesAtOrAboveThreshold: 1,
      largest: { magnitudeTenths: 76, display: 'M7.6', date: '2012-09-05', distanceKm: 16 },
    });
    expect(nonIntegers(facts).filter((p) => !COORDS.includes(p))).toEqual([]);
  });

  it('a small radius with no event in it has no largest quake', () => {
    const { facts } = buildFacts({ templateId: 'quake.magnitude_radius', lat: 10.15, lon: -85.72, radiusKm: 4, thresholdTenths: 70, fixture: NICOYA });
    expect(facts).toMatchObject({ quakesWithinRadius: 0, largest: null });
  });
});
