// Server side of the visual trigger evidence (protection page). Re-reads the exact stored fixture the outcome cites
// (matched by its data SHA-256, after the adapters re-check every hash) and shapes what the charts draw:
// the fire perimeter around the point, the rolling rainfall series, or the quake epicentres around the circle.
// Display only: the outcome itself stays what the resolver posted. Returns null if the cited data cannot be found.
import { distanceToPolygonsM, haversineM, TEMPLATE_INFO, WILDFIRE_DEFAULTS, type MultiPolygon } from '@parasol/core';
import type { OutcomeRecord, ProtectionRequestRecord } from '@parasol/db';
import { loadEra5Fixture, loadUsgsFixture, loadWfigsFixture, parseOpenMeteoEra5, seriesForTerm } from '@parasol/resolver';
import { boundsOf, localProjector, simplify, type XY } from './charts/geo-frame';
import { rainSeries, type RainSeries } from './charts/rain-series';
import { loadFixtures } from './fixtures';

export type EvidenceCommon = {
  triggered: boolean;
  /** The outcome's evidence reference: fire id, USGS event id, or the ERA5 query URL. */
  eventId: string;
  dataSha256: string;
  dataVersion: string;
  retrievedAtUtc: string;
  /** Short source name for captions: WFIGS, ERA5 via Open-Meteo, USGS. */
  sourceShort: string;
  sourceName: string;
  sourceUrl: string;
};

export type WildfireEvidence = EvidenceCommon & {
  kind: 'wildfire';
  radiusM: number;
  /** The fire the outcome cites (or the nearest one when not triggered). */
  fire: null | { id: string; name: string; acres: number; discovered: string };
  /** Perimeter rings in metres east/north of the point, simplified for drawing. */
  rings: XY[][];
  ignition: XY | null;
  distanceM: number | null;
};

export type RainEvidence = EvidenceCommon & {
  kind: 'rain';
  series: RainSeries;
  window: { startUtc: string; endUtc: string } | null;
  observedTenths: number | null;
};

export type QuakeEvidence = EvidenceCommon & {
  kind: 'quake';
  radiusKm: number;
  thresholdTenths: number;
  /** Catalog events within the query circle, in metres east/north of the point. */
  quakes: { id: string; magnitudeTenths: number; xy: XY; distanceKmTenths: number; timeUtc: string; inTerm: boolean }[];
  triggerId: string | null;
  queryRadiusKm: number;
};

export type Evidence = WildfireEvidence | RainEvidence | QuakeEvidence;

const SHORT: Record<string, string> = {
  'wildfire.perimeter': 'WFIGS',
  'rain.rolling_max': 'ERA5 via Open-Meteo',
  'quake.magnitude_radius': 'USGS',
};

const iso = (unix: number) => new Date(unix * 1000).toISOString();
const day = (isoTime: string) => isoTime.slice(0, 10);

function common(request: ProtectionRequestRecord, o: OutcomeRecord, sourceUrl: string): EvidenceCommon {
  const info = TEMPLATE_INFO.find((t) => t.id === request.templateId);
  return {
    triggered: o.triggered,
    eventId: o.evidenceRef,
    dataSha256: o.dataSha256,
    dataVersion: o.dataVersion,
    retrievedAtUtc: o.retrievedAtUtc,
    sourceShort: SHORT[request.templateId] ?? request.templateId,
    sourceName: info?.source.name ?? o.dataVersion,
    sourceUrl,
  };
}

/** About 600 vertices across the drawing at most, so the page stays light at any zoom we draw. */
function simplifyRings(geometry: MultiPolygon, project: (p: [number, number]) => XY): XY[][] {
  const rings = geometry.flatMap((poly) => poly.map((ring) => ring.map((p) => project(p as [number, number]))));
  const [x0, y0, x1, y1] = boundsOf(rings);
  const tolerance = Math.max(x1 - x0, y1 - y0) / 600;
  return rings.map((r) => simplify(r, tolerance).map(([x, y]) => [Math.round(x), Math.round(y)] as XY)).filter((r) => r.length >= 3);
}

export function evidenceFor(request: ProtectionRequestRecord, o: OutcomeRecord | undefined): Evidence | null {
  if (!o) return null;
  try {
    const point: [number, number] = [request.lonMicro / 1_000_000, request.latMicro / 1_000_000];
    const project = localProjector(point);
    const fx = loadFixtures();
    switch (request.templateId) {
      case 'wildfire.perimeter': {
        const f = fx.wfigs.find((w) => w.sha256 === o.dataSha256);
        if (!f) return null;
        const data = loadWfigsFixture(f);
        const radiusM = request.params.radiusM ?? WILDFIRE_DEFAULTS.radiusM;
        const candidates = [
          ...data.fires.map((x) => ({ id: x.id, name: x.name, acres: x.acres, discovered: x.discoveredUtc, ignition: x.ignition as [number, number] | null, geometry: x.geometry })),
          ...data.unresolved.filter((u) => u.geometry).map((u) => ({ id: u.id, name: u.name, acres: u.acres ?? 0, discovered: u.discoveredUtc ?? '', ignition: null, geometry: u.geometry! })),
        ];
        const cited = candidates.find((c) => c.id === o.evidenceRef);
        const fire =
          cited ??
          candidates
            .map((c) => ({ c, d: distanceToPolygonsM(point, c.geometry) }))
            .sort((a, b) => a.d - b.d)[0]?.c;
        return {
          ...common(request, o, f.perimeters.sourceUrl),
          kind: 'wildfire',
          radiusM,
          fire: fire ? { id: fire.id, name: fire.name, acres: Math.round(fire.acres), discovered: fire.discovered ? day(fire.discovered) : '' } : null,
          rings: fire ? simplifyRings(fire.geometry, project) : [],
          ignition: fire?.ignition ? project(fire.ignition) : null,
          distanceM: fire ? Math.round(distanceToPolygonsM(point, fire.geometry)) : null,
        };
      }
      case 'rain.rolling_max': {
        const f = fx.era5.find((e) => e.sha256 === o.dataSha256);
        const windowHours = request.params.windowHours;
        if (!f || windowHours === undefined || request.threshold === undefined) return null;
        loadEra5Fixture(f); // re-checks the stored hash
        const series = seriesForTerm(parseOpenMeteoEra5(f.response), iso(request.termStart), iso(request.termEnd));
        return {
          ...common(request, o, f.sourceUrl),
          kind: 'rain',
          series: rainSeries(series, windowHours, request.threshold),
          window: o.windowStartUtc && o.windowEndUtc ? { startUtc: o.windowStartUtc, endUtc: o.windowEndUtc } : null,
          observedTenths: o.observedValue ?? null,
        };
      }
      case 'quake.magnitude_radius': {
        const f = fx.usgs.find((u) => u.sha256 === o.dataSha256);
        const radiusKm = request.params.radiusKm;
        if (!f || radiusKm === undefined || request.threshold === undefined) return null;
        const catalog = loadUsgsFixture(f);
        const start = request.termStart * 1000, end = request.termEnd * 1000;
        const quakes = catalog.quakes
          .map((q) => ({
            id: q.id,
            magnitudeTenths: q.magnitudeTenths,
            xy: project(q.epicenter).map(Math.round) as XY,
            distanceKmTenths: Math.round(haversineM(point, q.epicenter) / 100),
            timeUtc: q.timeUtc,
            inTerm: Date.parse(q.timeUtc) >= start && Date.parse(q.timeUtc) < end,
          }))
          .sort((a, b) => a.magnitudeTenths - b.magnitudeTenths);
        return {
          ...common(request, o, f.sourceUrl),
          kind: 'quake',
          radiusKm,
          thresholdTenths: request.threshold,
          quakes,
          triggerId: o.triggered ? o.evidenceRef : null,
          queryRadiusKm: f.query.maxRadiusKm,
        };
      }
      default:
        return null;
    }
  } catch (e) {
    console.warn('[evidence]', (e as Error).message);
    return null;
  }
}
