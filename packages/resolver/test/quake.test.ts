import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LonLat } from '@parasol/core';
import { loadUsgsFixture, magnitudeToTenths, parseUsgsGeoJson, resolveQuake, sha256Hex, usgsQueryUrl, type UsgsFixture } from '../src/index';

const FIXTURE = JSON.parse(readFileSync(new URL('../../../data/usgs/nicoya-2012.json', import.meta.url), 'utf8')) as UsgsFixture;
const catalog = loadUsgsFixture(FIXTURE);

const NICOYA_SHOP: LonLat = [-85.45, 10.15];
const TERM_START = '2012-01-01T00:00:00Z';
const TERM_END = '2013-01-01T00:00:00Z';

describe('USGS fixture (data/usgs/nicoya-2012.json)', () => {
  it('stores provenance and its body matches the recorded SHA-256', () => {
    expect(FIXTURE.source).toEqual({ provider: 'USGS', dataset: 'ComCat FDSN event web service', license: 'public domain' });
    expect(FIXTURE.sourceUrl).toBe(usgsQueryUrl(FIXTURE.query));
    expect(FIXTURE.retrievedAtUtc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    expect(sha256Hex(FIXTURE.body)).toBe(FIXTURE.sha256);
    expect(FIXTURE.query).toEqual({ startUtc: TERM_START, endUtc: TERM_END, latitude: 10.15, longitude: -85.45, maxRadiusKm: 50, minMagnitude: 6 });
  });

  it('holds the 5 September 2012 Nicoya earthquake with id, time, magnitude and epicentre', () => {
    expect(catalog.quakes).toContainEqual({ id: 'usp000jrsw', timeUtc: '2012-09-05T14:42:07.800Z', magnitudeTenths: 76, epicenter: [-85.315, 10.085] });
  });

  it('rejects a tampered body', () => {
    expect(() => loadUsgsFixture({ ...FIXTURE, body: FIXTURE.body.replace('7.6', '5.6') })).toThrow(/sha256/);
  });
});

describe('quake.magnitude_radius against the USGS catalog (SPEC §11)', () => {
  it('10. Nicoya shop, magnitude ≥ 7.0 (70 tenths) within 50 km, term 2012 → triggered by usp000jrsw', () => {
    expect(resolveQuake(NICOYA_SHOP, TERM_START, TERM_END, 70, 50, catalog)).toEqual({ status: 'triggered', observedValue: 76, evidenceRef: 'usp000jrsw' });
  });

  it('outside the radius → not triggered', () => {
    // A 4 km circle ~45 km west of the epicentre, ~30 km from the query centre: covered by the 50 km query, no event in it.
    const west: LonLat = [-85.72, 10.15];
    expect(resolveQuake(west, TERM_START, TERM_END, 70, 4, catalog)).toMatchObject({ status: 'not_triggered' });
  });

  it('below the magnitude → not triggered', () => {
    expect(resolveQuake(NICOYA_SHOP, TERM_START, TERM_END, 80, 50, catalog)).toEqual({ status: 'not_triggered', evidenceRef: FIXTURE.sourceUrl });
  });

  it('a term the catalog was not searched for → insufficient data, never "no event"', () => {
    expect(resolveQuake(NICOYA_SHOP, '2013-01-01T00:00:00Z', '2014-01-01T00:00:00Z', 70, 50, catalog)).toMatchObject({ status: 'insufficient_data' });
  });

  it('a circle the query did not cover → insufficient data', () => {
    expect(resolveQuake(NICOYA_SHOP, TERM_START, TERM_END, 80, 80, catalog)).toMatchObject({ status: 'insufficient_data' });
    expect(resolveQuake([-84.08, 9.93], TERM_START, TERM_END, 70, 50, catalog)).toMatchObject({ status: 'insufficient_data' });
  });

  it('a threshold below the query minimum magnitude → insufficient data', () => {
    expect(resolveQuake(NICOYA_SHOP, '2012-01-01T00:00:00Z', '2012-09-01T00:00:00Z', 50, 50, catalog)).toMatchObject({ status: 'insufficient_data' });
  });

  it('an empty answer read before the term ended → insufficient data', () => {
    const early = { ...catalog, quakes: [], retrievedAtUtc: '2012-06-01T00:00:00Z' };
    expect(resolveQuake(NICOYA_SHOP, TERM_START, TERM_END, 70, 50, early)).toMatchObject({ status: 'insufficient_data' });
  });
});

describe('magnitudes in integer tenths (SPEC §1, C3)', () => {
  it('rounds catalog magnitudes down to tenths, without float drift', () => {
    expect([7.6, 6.9, 0.3, 6.45, 6.0, -0.55].map(magnitudeToTenths)).toEqual([76, 69, 3, 64, 60, -6]);
  });
  it('a 6.95 quake does not meet a 7.0 threshold', () => {
    const q = [{ id: 'q', timeUtc: '2012-06-01T00:00:00Z', magnitudeTenths: magnitudeToTenths(6.95), epicenter: NICOYA_SHOP }];
    expect(resolveQuake(NICOYA_SHOP, TERM_START, TERM_END, 70, 50, { ...catalog, quakes: q })).toMatchObject({ status: 'not_triggered' });
  });
  it('rejects a decimal threshold', () => {
    expect(() => resolveQuake(NICOYA_SHOP, TERM_START, TERM_END, 7.5, 50, catalog)).toThrow(/integer tenths/);
  });
});

describe('parseUsgsGeoJson fails closed', () => {
  const fc = (features: unknown[], count = features.length) => JSON.stringify({ type: 'FeatureCollection', metadata: { status: 200, count }, features });
  const feat = (props: Record<string, unknown>, coords: unknown = [-85.3, 10.1, 20]) => ({ type: 'Feature', id: 'x1', properties: { mag: 7, time: 0, type: 'earthquake', ...props }, geometry: { type: 'Point', coordinates: coords } });

  it('rejects a truncated response', () => {
    expect(() => parseUsgsGeoJson(fc([feat({})], 2))).toThrow(/truncated/);
  });
  it('rejects an event without magnitude, time or epicentre', () => {
    expect(() => parseUsgsGeoJson(fc([feat({ mag: null })]))).toThrow(/magnitude/);
    expect(() => parseUsgsGeoJson(fc([feat({ time: null })]))).toThrow(/time/);
    expect(() => parseUsgsGeoJson(fc([feat({}, null)]))).toThrow(/epicentre/);
  });
  it('rejects anything that is not a FeatureCollection', () => {
    expect(() => parseUsgsGeoJson('{"error":"bad request"}')).toThrow(/FeatureCollection/);
  });
  it('skips non-earthquake events', () => {
    expect(parseUsgsGeoJson(fc([feat({ type: 'quarry blast' })]))).toEqual([]);
  });
});
