import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { distanceToPolygonsM, haversineM, type LonLat } from '@parasol/core';
import {
  coverageOf, loadWfigsFixture, parseWfigs, perimeterFireIds, resolveWildfire, sha256Hex, wfigsDataSha256,
  wfigsLocationsUrl, wfigsPerimetersUrl, type StoredResponse, type WfigsFixture, type WildfireData,
} from '../src/index';

const FIXTURE_PATH = fileURLToPath(new URL('../../../data/wfigs/palisades-2025.json', import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as WfigsFixture;
const data = loadWfigsFixture(fixture);
const PALISADES_ID = '2025-CALFD-000738';
const palisades = data.fires.find((f) => f.id === PALISADES_ID)!;

// Reference term (SPEC §10). Fixture coverage is exactly this term.
const TERM = ['2024-07-01T00:00:00.000Z', '2025-07-01T00:00:00.000Z'] as const;

// Synthetic grid points on a 0.005° lattice in and around Pacific Palisades (SPEC §10, §12): never addresses.
// Distances to the Palisades perimeter are asserted below so the choice of each point is checkable.
const P = {
  inside1: [-118.535, 34.045],
  inside2: [-118.52, 34.05],
  inside3: [-118.575, 34.05],
  edge50mOut: [-118.575, 34.04], // ~50 m outside: the 100 m radius reaches it (buffer counts)
  edge14mOut: [-118.505, 34.06], // ~14 m outside
  out150m: [-118.565, 34.04], // ~150 m outside: beyond the radius
  out2km: [-118.485, 34.045], // ~2.1 km outside
  nearOrigin: [-118.55, 34.06], // inside, but < 2 km from the point of origin (anti-manipulation)
} satisfies Record<string, LonLat>;

const resolve = (p: LonLat, start: string = TERM[0], end: string = TERM[1], d: WildfireData = data) => resolveWildfire(p, start, end, d);

describe('Palisades fixture (E4-S1)', () => {
  it('keeps the exact WFIGS bodies with source URL, UTC retrieval time and SHA-256', () => {
    expect(fixture.perimeters.sourceUrl).toBe(wfigsPerimetersUrl(fixture.query));
    expect(fixture.perimeters.sourceUrl.startsWith('https://services3.arcgis.com/')).toBe(true);
    expect(fixture.locations!.sourceUrl).toBe(wfigsLocationsUrl(perimeterFireIds(fixture.perimeters.body)));
    expect(fixture.retrievedAtUtc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(sha256Hex(fixture.perimeters.body)).toBe(fixture.perimeters.sha256);
    expect(sha256Hex(fixture.locations!.body)).toBe(fixture.locations!.sha256);
    expect(data.dataSha256).toBe(fixture.sha256);
  });

  it('reads the Palisades Fire with its discovery time, acres and point of origin (spike E0-S3)', () => {
    expect(palisades.name).toBe('PALISADES');
    expect(palisades.discoveredUtc).toBe('2025-01-07T18:30:00.000Z');
    expect(palisades.acres).toBe(23_448);
    expect(haversineM(palisades.ignition, [-118.551123, 34.067783])).toBeLessThan(1);
    expect(palisades.geometry.length).toBeGreaterThan(0);
    expect(data.unresolved).toEqual([]);
  });

  it('reports the queried coverage: the reference term and the Palisades box', () => {
    expect(data.coverage).toEqual({ startUtc: TERM[0], endUtc: TERM[1], bbox: fixture.query.bbox });
  });

  it('rejects a tampered body', () => {
    const body = fixture.perimeters.body.replace('"poly_GISAcres":23448', '"poly_GISAcres":99');
    expect(body).not.toBe(fixture.perimeters.body);
    expect(() => loadWfigsFixture({ ...fixture, perimeters: { ...fixture.perimeters, body } })).toThrow(/sha256/);
  });

  it('the synthetic points sit where their names say', () => {
    const d = (p: LonLat) => distanceToPolygonsM(p, palisades.geometry);
    expect(d(P.inside1)).toBe(0);
    expect(d(P.inside2)).toBe(0);
    expect(d(P.inside3)).toBe(0);
    expect(d(P.nearOrigin)).toBe(0);
    expect(d(P.edge50mOut)).toBeGreaterThan(30);
    expect(d(P.edge50mOut)).toBeLessThan(100);
    expect(d(P.edge14mOut)).toBeGreaterThan(0);
    expect(d(P.edge14mOut)).toBeLessThan(100);
    expect(d(P.out150m)).toBeGreaterThan(100);
    expect(d(P.out2km)).toBeGreaterThan(2_000);
    expect(haversineM(P.nearOrigin, palisades.ignition)).toBeLessThan(2_000);
    for (const p of [P.inside1, P.inside2, P.inside3, P.edge50mOut, P.edge14mOut]) {
      expect(haversineM(p, palisades.ignition)).toBeGreaterThan(2_000);
    }
  });
});

describe('wildfire.perimeter against the Palisades fixture (SPEC tests 6–7)', () => {
  it('6. inside points trigger with radius 100 m, citing the WFIGS fire id', () => {
    for (const p of [P.inside1, P.inside2, P.inside3]) {
      expect(resolve(p)).toEqual({ status: 'triggered', evidenceRef: PALISADES_ID });
    }
  });

  it('6. edge points within 100 m of the perimeter trigger (buffer counts)', () => {
    expect(resolve(P.edge50mOut).status).toBe('triggered');
    expect(resolve(P.edge14mOut).status).toBe('triggered');
  });

  it('6. points beyond the radius do not trigger: 150 m and 2 km outside', () => {
    expect(resolve(P.out150m).status).toBe('not_triggered');
    expect(resolve(P.out2km).status).toBe('not_triggered');
  });

  it('a point inside the perimeter but within 2 km of the origin does not trigger (anti-manipulation)', () => {
    expect(resolve(P.nearOrigin).status).toBe('not_triggered');
  });

  it('7. a fire that started before termStart does not trigger', () => {
    expect(resolve(P.inside1, '2025-01-08T00:00:00.000Z', '2025-07-01T00:00:00.000Z').status).toBe('not_triggered');
  });

  it('a term the fixture does not cover is insufficient data, not "not triggered"', () => {
    const r = resolve(P.inside1, '2025-02-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z');
    expect(r.status).toBe('insufficient_data');
  });

  it('a point whose radius leaves the queried box is insufficient data', () => {
    expect(resolve([-118.3, 34.05]).status).toBe('insufficient_data');
  });

  it('two runs on the same fixture agree (SPEC test 16)', () => {
    const again = loadWfigsFixture(JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as WfigsFixture);
    expect(again.dataSha256).toBe(data.dataSha256);
    for (const p of Object.values(P)) expect(resolve(p, TERM[0], TERM[1], again)).toEqual(resolve(p));
  });
});

// ---------- synthetic bodies: coverage and fail-closed rules ----------

const SQUARE = [[[-118.54, 34.04], [-118.53, 34.04], [-118.53, 34.05], [-118.54, 34.05], [-118.54, 34.04]]];
const BOX: [number, number, number, number] = [-118.6, 34.0, -118.4, 34.1];
const INSIDE_SQUARE: LonLat = [-118.535, 34.045];

function perimeterBody(props: Record<string, unknown>[]): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: props.map((p, i) => ({ type: 'Feature', id: i + 1, geometry: { type: 'Polygon', coordinates: SQUARE }, properties: p })),
  });
}
function locationBody(points: [string, LonLat][]): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: points.map(([id, c], i) => ({ type: 'Feature', id: i + 1, geometry: { type: 'Point', coordinates: c }, properties: { UniqueFireIdentifier: id } })),
  });
}
const FIRE = {
  GlobalID: 'g-1', poly_IncidentName: 'SYNTH', attr_UniqueFireIdentifier: '2025-TEST-000001',
  attr_FireDiscoveryDateTime: Date.parse('2025-01-07T18:30:00Z'), poly_GISAcres: 500.7,
};
const FAR_ORIGIN: LonLat = [-118.58, 34.07];

function synthetic(perimeters: string, locations: string | null, retrievedAtUtc = '2026-01-01T00:00:00.000Z'): WildfireData {
  const store = (body: string): StoredResponse => ({ sourceUrl: 'synthetic', sha256: sha256Hex(body), body });
  const fx: WfigsFixture = {
    template: 'wildfire.perimeter', source: fixture.source, query: { startUtc: TERM[0], endUtc: TERM[1], bbox: BOX }, retrievedAtUtc,
    perimeters: store(perimeters), locations: locations === null ? null : store(locations), sha256: '',
  };
  fx.sha256 = wfigsDataSha256(fx.perimeters, fx.locations);
  return loadWfigsFixture(fx);
}

describe('WFIGS adapter coverage and fail-closed rules (synthetic)', () => {
  it('joins the point of origin from the locations layer and floors acres', () => {
    const d = synthetic(perimeterBody([FIRE]), locationBody([['2025-TEST-000001', FAR_ORIGIN]]));
    expect(d.fires).toEqual([expect.objectContaining({ id: '2025-TEST-000001', acres: 500, ignition: FAR_ORIGIN, perimeterGlobalId: 'g-1' })]);
    expect(resolve(INSIDE_SQUARE, TERM[0], TERM[1], d).status).toBe('triggered');
  });

  it('an empty fire list with full coverage is "not triggered"', () => {
    const d = synthetic(perimeterBody([]), null);
    expect(d.fires).toEqual([]);
    expect(resolve(INSIDE_SQUARE, TERM[0], TERM[1], d).status).toBe('not_triggered');
  });

  it('an empty fire list whose coverage stops before termEnd is insufficient data', () => {
    const d = synthetic(perimeterBody([]), null, '2025-03-01T00:00:00.000Z'); // retrieved mid-term
    expect(d.coverage.endUtc).toBe('2025-03-01T00:00:00.000Z');
    const r = resolve(INSIDE_SQUARE, TERM[0], TERM[1], d);
    expect(r.status).toBe('insufficient_data');
  });

  it('a trigger in partial coverage still stands (early trigger)', () => {
    const d = synthetic(perimeterBody([FIRE]), locationBody([['2025-TEST-000001', FAR_ORIGIN]]), '2025-03-01T00:00:00.000Z');
    expect(resolve(INSIDE_SQUARE, TERM[0], TERM[1], d).status).toBe('triggered');
  });

  it('a fire without a published point of origin is insufficient data where it could trigger', () => {
    const d = synthetic(perimeterBody([FIRE]), locationBody([]));
    expect(d.fires).toEqual([]);
    expect(d.unresolved).toEqual([expect.objectContaining({ id: '2025-TEST-000001', reason: 'no point of origin published' })]);
    expect(resolve(INSIDE_SQUARE, TERM[0], TERM[1], d).status).toBe('insufficient_data');
    expect(resolve([-118.45, 34.05], TERM[0], TERM[1], d).status).toBe('not_triggered'); // far from it
  });

  it('an unreadable fire that could not trigger anyway is ignored (too small or outside the term)', () => {
    const small = synthetic(perimeterBody([{ ...FIRE, poly_GISAcres: 5 }]), locationBody([]));
    expect(resolve(INSIDE_SQUARE, TERM[0], TERM[1], small).status).toBe('not_triggered');
    const early = synthetic(perimeterBody([{ ...FIRE, attr_FireDiscoveryDateTime: Date.parse('2024-07-02T00:00:00Z') }]), locationBody([]));
    expect(resolve(INSIDE_SQUARE, '2024-08-01T00:00:00.000Z', TERM[1], early).status).toBe('not_triggered');
  });

  it('missing discovery time or acres leaves the fire unresolved', () => {
    const { unresolved } = parseWfigs(perimeterBody([{ ...FIRE, attr_FireDiscoveryDateTime: null }, { ...FIRE, attr_UniqueFireIdentifier: '2025-TEST-000002', poly_GISAcres: null }]), locationBody([]));
    expect(unresolved.map((u) => u.reason)).toEqual(['no discovery time', 'no acres']);
  });

  it('a truncated or error response throws instead of returning a partial list', () => {
    expect(() => parseWfigs(JSON.stringify({ type: 'FeatureCollection', features: [], properties: { exceededTransferLimit: true } }), null)).toThrow(/truncated/);
    expect(() => parseWfigs(JSON.stringify({ error: { code: 400, message: 'bad' } }), null)).toThrow(/WFIGS error/);
  });

  it('coverage never extends past the retrieval time', () => {
    expect(coverageOf({ startUtc: TERM[0], endUtc: TERM[1], bbox: BOX }, '2025-01-01T00:00:00Z').endUtc).toBe('2025-01-01T00:00:00.000Z');
  });

  it('rejects unexpected fire ids in the locations query', () => {
    expect(() => wfigsLocationsUrl(["2025-X-1' OR 1=1 --"])).toThrow();
  });
});
