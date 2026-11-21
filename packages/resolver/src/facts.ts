// Facts JSON for the risk brief (SPEC §8, D17). Built only from the stored fixtures the adapters already trust
// (hash-checked on load), so every number a backer reads comes from public data. The AI sees `facts` only;
// provenance (URLs, hashes, retrieval times) travels beside it for the trust panel and is never given to the AI,
// so long hex strings cannot make an invented number look "present in the JSON".
//
// Values are integers in the template's unit (SPEC §1): metres, whole acres, tenths of mm, tenths of magnitude,
// basis points. Each measured value also carries a `display` string formatted from that integer (no floating
// point), so a brief can say "462.4 mm" and the validator still finds the number in the JSON.
import { distanceToPolygonsM, haversineM, rollingSums, type LonLat, type MultiPolygon } from '@parasol/core';
import { loadEra5Fixture, type Era5Fixture } from './rain';
import { loadUsgsFixture, magnitudeToTenths } from './quake';
import type { UsgsFixture } from './usgs-query';
import { loadWfigsFixture } from './wildfire';
import type { WfigsFixture } from './wfigs-query';

/** Radius for "fires within" in the wildfire facts (SPEC §8). */
export const NEARBY_FIRE_RADIUS_KM = 5;

export type FactsRequest = {
  lat: number;
  lon: number;
  /** Clearing rates (bps) of nearby requests on the same template; supplied by the caller from the database. */
  nearbyClearingRatesBps?: readonly number[];
  /** Radius the caller used to pick those requests, in km. */
  nearbyRadiusKm?: number;
};

export type WildfireFactsInput = FactsRequest & { templateId: 'wildfire.perimeter'; fixture: WfigsFixture };
export type RainFactsInput = FactsRequest & { templateId: 'rain.rolling_max'; windowHours: number; thresholdTenthsMm: number; fixture: Era5Fixture };
export type QuakeFactsInput = FactsRequest & { templateId: 'quake.magnitude_radius'; radiusKm: number; thresholdTenths: number; fixture: UsgsFixture };
export type FactsInput = WildfireFactsInput | RainFactsInput | QuakeFactsInput;

export type NearbyClearing = {
  radiusKm: number;
  count: number;
  ratesBps: number[];
  /** Same rates as annual percentages, e.g. 420 → "4.20%". */
  ratesDisplay: string[];
};

type Common = {
  location: { lat: number; lon: number };
  dataPeriod: { start: string; end: string }; // YYYY-MM-DD, end exclusive
  source: string; // provider and dataset, for attribution in the text
  nearbyClearing: NearbyClearing;
};

export type WildfireFacts = Common & {
  templateId: 'wildfire.perimeter';
  perimetersInData: number;
  nearestPerimeter: null | { fireName: string; distanceM: number; distanceDisplay: string; acres: number; discovered: string | null };
  firesWithin: { radiusKm: number; count: number; fires: { fireName: string; distanceM: number; acres: number }[] };
  /** Perimeters published without a polygon: not counted in the distances above. */
  perimetersWithoutGeometry: number;
};

export type RainYear = { year: number; fullYear: boolean; maxTenthsMm: number; maxDisplay: string; reachedThreshold: boolean };

export type RainFacts = Common & {
  templateId: 'rain.rolling_max';
  gridCell: { lat: number; lon: number };
  windowHours: number;
  threshold: { tenthsMm: number; display: string };
  /** Calendar years (UTC, by window end) with at least one complete window. */
  years: RainYear[];
  yearsWithData: number;
  yearsReachedThreshold: number;
  largest: null | { tenthsMm: number; display: string; windowStart: string; windowEnd: string };
  missingHours: number;
};

export type QuakeFacts = Common & {
  templateId: 'quake.magnitude_radius';
  radiusKm: number;
  threshold: { magnitudeTenths: number; display: string };
  /** The catalog query only lists events at or above this magnitude, so "none" means none this large. */
  catalogMinMagnitude: { magnitudeTenths: number; display: string };
  quakesWithinRadius: number;
  quakesAtOrAboveThreshold: number;
  largest: null | { magnitudeTenths: number; display: string; date: string; distanceKm: number };
};

export type RiskFacts = WildfireFacts | RainFacts | QuakeFacts;

export type FactsProvenance = { sourceUrls: string[]; retrievedAtUtc: string; dataSha256: string; license: string };

export type FactsResult = { facts: RiskFacts; provenance: FactsProvenance };

// ---------- integer formatting ----------

const day = (iso: string): string => new Date(Date.parse(iso)).toISOString().slice(0, 10);

/** 4624 → "462.4" */
export function tenthsDisplay(tenths: number): string {
  if (!Number.isSafeInteger(tenths) || tenths < 0) throw new Error(`expected non-negative integer tenths, got ${tenths}`);
  return `${Math.floor(tenths / 10)}.${tenths % 10}`;
}

/** 420 → "4.20%" */
export function bpsDisplay(bps: number): string {
  if (!Number.isSafeInteger(bps) || bps < 0) throw new Error(`expected non-negative integer bps, got ${bps}`);
  return `${Math.floor(bps / 100)}.${String(bps % 100).padStart(2, '0')}%`;
}

/** Whole metres → "850 m" or "2.1 km" (km rounded to tenths, from the integer). */
export function distanceDisplay(m: number): string {
  if (m < 1000) return `${m} m`;
  return `${tenthsDisplay(Math.round(m / 100))} km`;
}

function nearbyClearing(r: FactsRequest): NearbyClearing {
  const rates = [...(r.nearbyClearingRatesBps ?? [])];
  for (const b of rates) if (!Number.isSafeInteger(b) || b < 0) throw new Error(`invalid clearing rate ${b}`);
  return { radiusKm: r.nearbyRadiusKm ?? 0, count: rates.length, ratesBps: rates, ratesDisplay: rates.map(bpsDisplay) };
}

// ---------- per template ----------

function wildfireFacts(i: WildfireFactsInput): FactsResult {
  const data = loadWfigsFixture(i.fixture);
  const point: LonLat = [i.lon, i.lat];
  const withGeometry: { fireName: string; acres: number | undefined; discovered: string | null; geometry: MultiPolygon }[] = [];
  let withoutGeometry = 0;
  for (const f of data.fires) withGeometry.push({ fireName: f.name, acres: f.acres, discovered: day(f.discoveredUtc), geometry: f.geometry });
  for (const u of data.unresolved) {
    if (u.geometry) withGeometry.push({ fireName: u.name, acres: u.acres, discovered: u.discoveredUtc ? day(u.discoveredUtc) : null, geometry: u.geometry });
    else withoutGeometry++;
  }
  const measured = withGeometry
    .map((f) => ({ ...f, distanceM: Math.round(distanceToPolygonsM(point, f.geometry)) }))
    .sort((a, b) => a.distanceM - b.distanceM || a.fireName.localeCompare(b.fireName));
  const nearest = measured[0];
  const within = measured.filter((f) => f.distanceM <= NEARBY_FIRE_RADIUS_KM * 1000);
  const facts: WildfireFacts = {
    templateId: 'wildfire.perimeter',
    location: { lat: i.lat, lon: i.lon },
    dataPeriod: { start: day(data.coverage.startUtc), end: day(data.coverage.endUtc) },
    source: 'WFIGS Interagency Fire Perimeters (NIFC)',
    nearbyClearing: nearbyClearing(i),
    perimetersInData: withGeometry.length + withoutGeometry,
    nearestPerimeter: nearest
      ? { fireName: nearest.fireName, distanceM: nearest.distanceM, distanceDisplay: distanceDisplay(nearest.distanceM), acres: nearest.acres ?? 0, discovered: nearest.discovered }
      : null,
    firesWithin: {
      radiusKm: NEARBY_FIRE_RADIUS_KM,
      count: within.length,
      fires: within.map((f) => ({ fireName: f.fireName, distanceM: f.distanceM, acres: f.acres ?? 0 })),
    },
    perimetersWithoutGeometry: withoutGeometry,
  };
  const urls = [i.fixture.perimeters.sourceUrl, ...(i.fixture.locations ? [i.fixture.locations.sourceUrl] : [])];
  return { facts, provenance: { sourceUrls: urls, retrievedAtUtc: data.retrievedAtUtc, dataSha256: data.dataSha256, license: 'public domain' } };
}

function rainFacts(i: RainFactsInput): FactsResult {
  if (!Number.isSafeInteger(i.windowHours) || i.windowHours <= 0) throw new Error('windowHours must be a positive integer');
  if (!Number.isSafeInteger(i.thresholdTenthsMm) || i.thresholdTenthsMm < 0) throw new Error('threshold must be integer tenths of mm');
  const series = loadEra5Fixture(i.fixture);
  const windows = rollingSums(series, i.windowHours);
  const termStart = Date.parse(i.fixture.term.startUtc), termEnd = Date.parse(i.fixture.term.endUtc);

  const byYear = new Map<number, number>();
  let largest: (typeof windows)[number] | undefined;
  for (const w of windows) {
    const y = new Date(Date.parse(w.endUtc) - 1).getUTCFullYear(); // a window ending at 00:00 on 1 Jan belongs to the year before
    byYear.set(y, Math.max(byYear.get(y) ?? 0, w.sumTenths));
    if (!largest || w.sumTenths > largest.sumTenths) largest = w; // ties: earliest wins, as in the core
  }
  const years: RainYear[] = [...byYear.entries()].sort((a, b) => a[0] - b[0]).map(([year, max]) => ({
    year,
    fullYear: termStart <= Date.UTC(year, 0, 1) && termEnd >= Date.UTC(year + 1, 0, 1),
    maxTenthsMm: max,
    maxDisplay: `${tenthsDisplay(max)} mm`,
    reachedThreshold: max >= i.thresholdTenthsMm,
  }));
  const facts: RainFacts = {
    templateId: 'rain.rolling_max',
    location: { lat: i.lat, lon: i.lon },
    dataPeriod: { start: day(i.fixture.term.startUtc), end: day(i.fixture.term.endUtc) },
    source: 'ERA5 hourly precipitation via Open-Meteo',
    nearbyClearing: nearbyClearing(i),
    gridCell: { lat: i.fixture.gridCell.latitude, lon: i.fixture.gridCell.longitude },
    windowHours: i.windowHours,
    threshold: { tenthsMm: i.thresholdTenthsMm, display: `${tenthsDisplay(i.thresholdTenthsMm)} mm` },
    years,
    yearsWithData: years.length,
    yearsReachedThreshold: years.filter((y) => y.reachedThreshold).length,
    largest: largest
      ? { tenthsMm: largest.sumTenths, display: `${tenthsDisplay(largest.sumTenths)} mm`, windowStart: largest.startUtc, windowEnd: largest.endUtc }
      : null,
    missingHours: series.tenths.filter((v) => v === null).length,
  };
  return {
    facts,
    provenance: { sourceUrls: [i.fixture.sourceUrl], retrievedAtUtc: i.fixture.retrievedAtUtc, dataSha256: i.fixture.sha256, license: i.fixture.source.license },
  };
}

const magDisplay = (tenths: number) => `M${tenthsDisplay(tenths)}`;

function quakeFacts(i: QuakeFactsInput): FactsResult {
  if (!Number.isSafeInteger(i.thresholdTenths)) throw new Error('magnitude threshold must be integer tenths');
  const catalog = loadUsgsFixture(i.fixture);
  const point: LonLat = [i.lon, i.lat];
  const within = catalog.quakes
    .map((q) => ({ q, distanceKm: Math.round(haversineM(point, q.epicenter) / 1000), exactM: haversineM(point, q.epicenter) }))
    .filter((x) => x.exactM <= i.radiusKm * 1000)
    .sort((a, b) => b.q.magnitudeTenths - a.q.magnitudeTenths || Date.parse(a.q.timeUtc) - Date.parse(b.q.timeUtc));
  const top = within[0];
  const minTenths = magnitudeToTenths(catalog.query.minMagnitude);
  const facts: QuakeFacts = {
    templateId: 'quake.magnitude_radius',
    location: { lat: i.lat, lon: i.lon },
    dataPeriod: { start: day(catalog.query.startUtc), end: day(catalog.query.endUtc) },
    source: 'USGS earthquake catalog (ComCat)',
    nearbyClearing: nearbyClearing(i),
    radiusKm: i.radiusKm,
    threshold: { magnitudeTenths: i.thresholdTenths, display: magDisplay(i.thresholdTenths) },
    catalogMinMagnitude: { magnitudeTenths: minTenths, display: magDisplay(minTenths) },
    quakesWithinRadius: within.length,
    quakesAtOrAboveThreshold: within.filter((x) => x.q.magnitudeTenths >= i.thresholdTenths).length,
    largest: top ? { magnitudeTenths: top.q.magnitudeTenths, display: magDisplay(top.q.magnitudeTenths), date: day(top.q.timeUtc), distanceKm: top.distanceKm } : null,
  };
  return { facts, provenance: { sourceUrls: [catalog.sourceUrl], retrievedAtUtc: catalog.retrievedAtUtc, dataSha256: catalog.sha256, license: i.fixture.source.license } };
}

/** The public facts for one request, from its template's stored fixture. Throws on a tampered fixture (fail closed). */
export function buildFacts(input: FactsInput): FactsResult {
  switch (input.templateId) {
    case 'wildfire.perimeter': return wildfireFacts(input);
    case 'rain.rolling_max': return rainFacts(input);
    case 'quake.magnitude_radius': return quakeFacts(input);
  }
}
