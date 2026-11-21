// WFIGS adapter for `wildfire.perimeter` (SPEC §4, §10, §12; spike docs/spikes/wfigs.md).
// Perimeters come from the WFIGS Interagency Fire Perimeters layer; the point of origin (ignition) is not on
// the perimeter layer, so it is joined from the WFIGS Incident Locations layer on the IRWIN unique fire id.
// Outcomes are computed from stored response bodies (exact bytes + SHA-256), never from a fresh query.
// Fail closed: data we did not query, or a fire we cannot fully read, never counts as "no fire".
import {
  distanceToPolygonsM, evaluateWildfire, WILDFIRE_DEFAULTS,
  type Evaluation, type FirePerimeter, type LonLat, type MultiPolygon, type Polygon, type WildfireParams,
} from '@parasol/core';
import {
  parseFeatureCollection, wfigsDataSha256,
  type BBox, type Geometry, type WfigsFixture, type WfigsQuery,
} from './wfigs-query';
import { sha256Hex } from './hash';

/** The interval and area the data actually cover: the query, cut at the retrieval time. */
export type Coverage = { startUtc: string; endUtc: string; bbox: BBox };

export type WfigsFire = FirePerimeter & { perimeterGlobalId: string };

/** A perimeter we could not turn into a `FirePerimeter` (missing origin, date, acres or geometry). */
export type UnresolvedFire = {
  id: string;
  name: string;
  reason: string;
  discoveredUtc?: string;
  acres?: number;
  geometry?: MultiPolygon;
};

export type WildfireData = {
  fires: WfigsFire[];
  unresolved: UnresolvedFire[];
  coverage: Coverage;
  dataSha256: string;
  retrievedAtUtc: string;
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);

function toMultiPolygon(g: Geometry): MultiPolygon | undefined {
  if (!g || !Array.isArray(g.coordinates)) return undefined;
  if (g.type === 'Polygon') return [g.coordinates as Polygon];
  if (g.type === 'MultiPolygon') return g.coordinates as MultiPolygon;
  return undefined;
}

function toPoint(g: Geometry): LonLat | undefined {
  if (!g || g.type !== 'Point' || !Array.isArray(g.coordinates)) return undefined;
  const [lon, lat] = g.coordinates as unknown[];
  return isNum(lon) && isNum(lat) ? [lon, lat] : undefined;
}

/** Turns stored WFIGS bodies into the core's `FirePerimeter`s, keeping every fire it cannot read as unresolved. */
export function parseWfigs(perimetersBody: string, locationsBody: string | null): { fires: WfigsFire[]; unresolved: UnresolvedFire[] } {
  const perimeters = parseFeatureCollection(perimetersBody).features;
  const origins = new Map<string, LonLat[]>();
  if (locationsBody !== null) {
    for (const f of parseFeatureCollection(locationsBody).features) {
      const id = str(f.properties?.['UniqueFireIdentifier']);
      const p = toPoint(f.geometry);
      if (!id || !p) continue;
      origins.set(id, [...(origins.get(id) ?? []), p]);
    }
  }

  const fires: WfigsFire[] = [];
  const unresolved: UnresolvedFire[] = [];
  for (const f of perimeters) {
    const p = f.properties ?? {};
    const fireId = str(p['attr_UniqueFireIdentifier']);
    const globalId = str(p['GlobalID']);
    const id = fireId ?? `wfigs-perimeter:${globalId ?? String(f.id)}`;
    const name = str(p['poly_IncidentName']) ?? str(p['attr_IncidentName']) ?? '';
    const discovered = p['attr_FireDiscoveryDateTime'];
    const discoveredUtc = isNum(discovered) ? new Date(discovered).toISOString() : undefined;
    const rawAcres = isNum(p['poly_GISAcres']) ? p['poly_GISAcres'] : isNum(p['attr_IncidentSize']) ? p['attr_IncidentSize'] : undefined;
    const acres = rawAcres === undefined ? undefined : Math.floor(rawAcres); // whole acres (SPEC §1)
    const geometry = toMultiPolygon(f.geometry);
    // The perimeter layer's own initial lat/lon wins if WFIGS ever fills it; otherwise the joined location.
    const own: LonLat | undefined = isNum(p['attr_InitialLongitude']) && isNum(p['attr_InitialLatitude'])
      ? [p['attr_InitialLongitude'], p['attr_InitialLatitude']] : undefined;
    const joined = fireId ? origins.get(fireId) ?? [] : [];

    const base = { id, name, ...(discoveredUtc && { discoveredUtc }), ...(acres !== undefined && { acres }), ...(geometry && { geometry }) };
    let reason: string | undefined;
    if (!fireId) reason = 'no unique fire id';
    else if (!discoveredUtc) reason = 'no discovery time';
    else if (acres === undefined) reason = 'no acres';
    else if (!geometry) reason = 'no polygon geometry';
    else if (!own && joined.length === 0) reason = 'no point of origin published';
    else if (!own && joined.length > 1) reason = 'more than one point of origin';
    if (reason) { unresolved.push({ ...base, reason }); continue; }

    fires.push({
      id, name,
      discoveredUtc: discoveredUtc!,
      acres: acres!,
      ignition: own ?? joined[0]!,
      geometry: geometry!,
      perimeterGlobalId: globalId ?? '',
    });
  }
  return { fires, unresolved };
}

/** Loads a stored fixture after checking every hash; a tampered or truncated body throws. */
export function loadWfigsFixture(fx: WfigsFixture): WildfireData {
  for (const r of [fx.perimeters, fx.locations]) {
    if (r && sha256Hex(r.body) !== r.sha256) throw new Error(`sha256 mismatch for ${r.sourceUrl}`);
  }
  const dataSha256 = wfigsDataSha256(fx.perimeters, fx.locations);
  if (dataSha256 !== fx.sha256) throw new Error('fixture sha256 mismatch');
  const { fires, unresolved } = parseWfigs(fx.perimeters.body, fx.locations?.body ?? null);
  if (fx.locations === null && fires.length + unresolved.length > 0) throw new Error('perimeters without a locations query');
  return { fires, unresolved, coverage: coverageOf(fx.query, fx.retrievedAtUtc), dataSha256, retrievedAtUtc: fx.retrievedAtUtc };
}

/** A query only covers fires discovered before it was run. */
export function coverageOf(q: WfigsQuery, retrievedAtUtc: string): Coverage {
  const end = Math.min(Date.parse(q.endUtc), Date.parse(retrievedAtUtc));
  return { startUtc: new Date(Date.parse(q.startUtc)).toISOString(), endUtc: new Date(end).toISOString(), bbox: q.bbox };
}

// ---------- resolution ----------

const M_PER_DEG_LAT = 111_320;

/** True if the circle of `radiusM` around `point` lies inside `bbox` (any perimeter touching it was queried). */
function circleInBBox(point: LonLat, radiusM: number, bbox: BBox): boolean {
  const dLat = radiusM / M_PER_DEG_LAT;
  const dLon = radiusM / (M_PER_DEG_LAT * Math.cos((point[1] * Math.PI) / 180));
  return point[0] - dLon >= bbox[0] && point[1] - dLat >= bbox[1] && point[0] + dLon <= bbox[2] && point[1] + dLat <= bbox[3];
}

/**
 * `evaluateWildfire` plus the checks that make "not triggered" mean something: the data must cover the whole
 * term and the circle around the point, and no unreadable fire may be one that could have triggered.
 * A trigger found in the data stands even with partial coverage (early trigger, SPEC §7).
 */
export function resolveWildfire(point: LonLat, termStartUtc: string, termEndUtc: string, data: WildfireData, params: WildfireParams = WILDFIRE_DEFAULTS): Evaluation {
  const evaluation = evaluateWildfire(point, termStartUtc, termEndUtc, data.fires, params);
  if (evaluation.status === 'triggered') return evaluation;

  const start = Date.parse(termStartUtc), end = Date.parse(termEndUtc);
  const { coverage } = data;
  if (Date.parse(coverage.startUtc) > start || Date.parse(coverage.endUtc) < end) {
    return { status: 'insufficient_data', reason: `WFIGS coverage ${coverage.startUtc}–${coverage.endUtc} does not span the term ${termStartUtc}–${termEndUtc}` };
  }
  if (!circleInBBox(point, params.radiusM, coverage.bbox)) {
    return { status: 'insufficient_data', reason: 'point and radius are outside the queried area' };
  }
  for (const u of data.unresolved) {
    if (u.discoveredUtc) { const t = Date.parse(u.discoveredUtc); if (!(t >= start && t < end)) continue; }
    if (u.acres !== undefined && u.acres < params.minAcres) continue;
    if (u.geometry && distanceToPolygonsM(point, u.geometry) > params.radiusM) continue;
    return { status: 'insufficient_data', reason: `fire ${u.id} could trigger but cannot be evaluated: ${u.reason}` };
  }
  return evaluation;
}
