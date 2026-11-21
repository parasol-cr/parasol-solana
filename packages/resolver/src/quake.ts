// USGS adapter for `quake.magnitude_radius` (SPEC §4, D20). Turns an FDSN event GeoJSON response into the core's
// `Quake[]` and keeps the query that produced it, so an empty list is only "no event" when the query covered the
// whole term, the whole circle and every magnitude that could trigger. Anything else is insufficient data (fail closed).
import { sha256Hex } from './hash';
import { evaluateQuake, haversineM, type Evaluation, type LonLat, type Quake } from '@parasol/core';
import type { UsgsFixture, UsgsQuery } from './usgs-query';

export * from './usgs-query';

/** Parsed catalog answer plus what it covers. */
export type QuakeCatalog = {
  query: UsgsQuery;
  quakes: Quake[];
  retrievedAtUtc: string;
  sourceUrl: string;
  sha256: string;
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Catalog magnitude → integer tenths, rounded down (6.45 → 64). Rounding down keeps "magnitude ≥ threshold" exact for
 * a threshold in tenths: M ≥ T/10 ⇔ floor(10·M) ≥ T. The 1e-9 absorbs binary float error that lands just below a whole tenth.
 */
export function magnitudeToTenths(mag: number): number {
  if (!isNum(mag)) throw new Error(`usgs: invalid magnitude ${String(mag)}`);
  return Math.floor(mag * 10 + 1e-9);
}

/**
 * Parse an FDSN event GeoJSON body. Throws on anything malformed or truncated: a feature we cannot read could be
 * the triggering event, so it is never silently dropped. Non-earthquake events (quarry blasts, explosions) are skipped.
 */
export function parseUsgsGeoJson(body: string): Quake[] {
  const doc = JSON.parse(body) as unknown;
  if (typeof doc !== 'object' || doc === null) throw new Error('usgs: response is not an object');
  const fc = doc as { type?: unknown; metadata?: { count?: unknown; status?: unknown }; features?: unknown };
  if (fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) throw new Error('usgs: not a FeatureCollection');
  if (fc.metadata?.status !== undefined && fc.metadata.status !== 200) throw new Error(`usgs: status ${String(fc.metadata.status)}`);
  if (!isNum(fc.metadata?.count) || fc.metadata.count !== fc.features.length) {
    throw new Error('usgs: metadata.count does not match the features returned (truncated response)');
  }
  const out: Quake[] = [];
  for (const f of fc.features as unknown[]) {
    const feat = f as { id?: unknown; properties?: { mag?: unknown; time?: unknown; type?: unknown }; geometry?: { type?: unknown; coordinates?: unknown } };
    if (typeof feat.id !== 'string' || feat.id === '') throw new Error('usgs: feature without id');
    const p = feat.properties;
    if (!p) throw new Error(`usgs: ${feat.id} has no properties`);
    if (p.type !== undefined && p.type !== 'earthquake') continue;
    if (!isNum(p.mag)) throw new Error(`usgs: ${feat.id} has no magnitude`);
    if (!isNum(p.time)) throw new Error(`usgs: ${feat.id} has no time`);
    const g = feat.geometry;
    const c = g?.coordinates;
    if (g?.type !== 'Point' || !Array.isArray(c) || !isNum(c[0]) || !isNum(c[1])) throw new Error(`usgs: ${feat.id} has no epicentre`);
    out.push({ id: feat.id, timeUtc: new Date(p.time).toISOString(), magnitudeTenths: magnitudeToTenths(p.mag), epicenter: [c[0], c[1]] });
  }
  return out;
}

/** Load a stored fixture, checking that the body still matches its recorded SHA-256. */
export function loadUsgsFixture(fx: UsgsFixture): QuakeCatalog {
  const actual = sha256Hex(fx.body);
  if (actual !== fx.sha256) throw new Error(`usgs: fixture sha256 mismatch (stored ${fx.sha256}, actual ${actual})`);
  return { query: fx.query, quakes: parseUsgsGeoJson(fx.body), retrievedAtUtc: fx.retrievedAtUtc, sourceUrl: fx.sourceUrl, sha256: fx.sha256 };
}

/** Why the catalog query cannot answer this question, or null if it covers it. */
export function quakeCoverageGap(point: LonLat, termStartUtc: string, termEndUtc: string, minMagnitudeTenths: number, radiusKm: number, q: UsgsQuery): string | null {
  if (Date.parse(q.startUtc) > Date.parse(termStartUtc) || Date.parse(q.endUtc) < Date.parse(termEndUtc)) {
    return `query time ${q.startUtc}..${q.endUtc} does not cover term ${termStartUtc}..${termEndUtc}`;
  }
  const centreOffsetKm = haversineM(point, [q.longitude, q.latitude]) / 1000;
  if (centreOffsetKm + radiusKm > q.maxRadiusKm) {
    return `query circle (${q.maxRadiusKm} km) does not cover ${radiusKm} km around the point`;
  }
  // The query keeps the catalog's decimal unit (it is a URL parameter); compare in tenths.
  if (magnitudeToTenths(q.minMagnitude) > minMagnitudeTenths) return `query minimum magnitude ${q.minMagnitude} is above the threshold of ${minMagnitudeTenths} tenths`;
  return null;
}

/**
 * Evaluate `quake.magnitude_radius` against a catalog answer. A trigger is a trigger whenever it was read; "not
 * triggered" needs a query that covers the question and was retrieved after the term ended.
 */
export function resolveQuake(point: LonLat, termStartUtc: string, termEndUtc: string, minMagnitudeTenths: number, radiusKm: number, catalog: QuakeCatalog): Evaluation {
  const gap = quakeCoverageGap(point, termStartUtc, termEndUtc, minMagnitudeTenths, radiusKm, catalog.query);
  const e = evaluateQuake(point, termStartUtc, termEndUtc, catalog.quakes, minMagnitudeTenths, radiusKm);
  if (e.status === 'triggered') return e;
  if (gap) return { status: 'insufficient_data', reason: gap };
  if (Date.parse(catalog.retrievedAtUtc) < Date.parse(termEndUtc)) {
    return { status: 'insufficient_data', reason: `catalog retrieved at ${catalog.retrievedAtUtc}, before the term ended` };
  }
  return { status: 'not_triggered', evidenceRef: catalog.sourceUrl };
}
