// WFIGS query URLs, stored-response types and hashing for `wildfire.perimeter` (spike docs/spikes/wfigs.md).
// No dependency on @parasol/core, so `node scripts/fetch-fixtures.ts` can import it with native type stripping.
import { createHash } from 'node:crypto';

const SERVICES = 'https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services';
export const WFIGS_PERIMETERS_LAYER = `${SERVICES}/WFIGS_Interagency_Perimeters/FeatureServer/0`;
export const WFIGS_LOCATIONS_LAYER = `${SERVICES}/WFIGS_Incident_Locations/FeatureServer/0`;

export const WFIGS_SOURCE = {
  provider: 'NIFC WFIGS',
  dataset: 'WFIGS Interagency Fire Perimeters + WFIGS Incident Locations',
  license: 'US federal government data, public domain (NIFC disclaimer applies)',
} as const;

/** [minLon, minLat, maxLon, maxLat], EPSG:4326. */
export type BBox = [number, number, number, number];

/** What we ask WFIGS: wildfires discovered in [startUtc, endUtc) whose perimeter intersects `bbox`. */
export type WfigsQuery = { startUtc: string; endUtc: string; bbox: BBox };

export type StoredResponse = { sourceUrl: string; sha256: string; body: string };

export type WfigsFixture = {
  template: 'wildfire.perimeter';
  source: typeof WFIGS_SOURCE;
  query: WfigsQuery;
  retrievedAtUtc: string;
  /** sha256 over both stored bodies' hashes, the value an `Outcome.dataSha256` carries. */
  sha256: string;
  perimeters: StoredResponse;
  /** null when the perimeter query returned no fire, so there was nothing to join. */
  locations: StoredResponse | null;
};

// ---------- query URLs ----------

const PERIMETER_FIELDS = [
  'OBJECTID', 'GlobalID', 'poly_IncidentName', 'poly_GISAcres', 'poly_FeatureCategory', 'poly_DateCurrent',
  'poly_PolygonDateTime', 'attr_IncidentName', 'attr_UniqueFireIdentifier', 'attr_IrwinID',
  'attr_FireDiscoveryDateTime', 'attr_IncidentSize', 'attr_InitialLatitude', 'attr_InitialLongitude',
];
const LOCATION_FIELDS = [
  'OBJECTID', 'IrwinID', 'UniqueFireIdentifier', 'IncidentName', 'FireDiscoveryDateTime', 'IncidentSize',
  'InitialLatitude', 'InitialLongitude',
];

/** ArcGIS `TIMESTAMP` literal (UTC) for an ISO instant. */
function sqlTimestamp(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) throw new Error(`invalid time ${iso}`);
  return `TIMESTAMP '${new Date(t).toISOString().slice(0, 19).replace('T', ' ')}'`;
}

function query(layer: string, params: [string, string][]): string {
  return `${layer}/query?${new URLSearchParams(params).toString()}`;
}

export function wfigsPerimetersUrl(q: WfigsQuery): string {
  const [minLon, minLat, maxLon, maxLat] = q.bbox;
  if (!(minLon < maxLon && minLat < maxLat)) throw new Error('invalid bbox');
  return query(WFIGS_PERIMETERS_LAYER, [
    ['where', `attr_IncidentTypeCategory='WF' AND attr_FireDiscoveryDateTime >= ${sqlTimestamp(q.startUtc)} AND attr_FireDiscoveryDateTime < ${sqlTimestamp(q.endUtc)}`],
    ['geometry', q.bbox.join(',')],
    ['geometryType', 'esriGeometryEnvelope'],
    ['inSR', '4326'],
    ['spatialRel', 'esriSpatialRelIntersects'],
    ['outFields', PERIMETER_FIELDS.join(',')],
    ['returnGeometry', 'true'],
    ['orderByFields', 'OBJECTID'],
    ['outSR', '4326'],
    ['f', 'geojson'],
  ]);
}

const FIRE_ID = /^\d{4}-[A-Z0-9]+-[A-Z0-9]+$/;

export function wfigsLocationsUrl(uniqueFireIds: string[]): string {
  if (uniqueFireIds.length === 0) throw new Error('no fire ids');
  const ids = [...new Set(uniqueFireIds)].sort();
  for (const id of ids) if (!FIRE_ID.test(id)) throw new Error(`unexpected fire id ${id}`);
  return query(WFIGS_LOCATIONS_LAYER, [
    ['where', `UniqueFireIdentifier IN (${ids.map((id) => `'${id}'`).join(',')})`],
    ['outFields', LOCATION_FIELDS.join(',')],
    ['returnGeometry', 'true'],
    ['orderByFields', 'OBJECTID'],
    ['outSR', '4326'],
    ['f', 'geojson'],
  ]);
}

// ---------- parsing ----------

export type Geometry = { type: string; coordinates: unknown } | null;
export type Feature = { id?: number; geometry: Geometry; properties: Record<string, unknown> | null };
export type FeatureCollection = { type: string; features: Feature[]; properties?: { exceededTransferLimit?: boolean } };

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Parses an ArcGIS GeoJSON body; throws on service errors or truncated results (never a silent partial list). */
export function parseFeatureCollection(body: string): FeatureCollection {
  const j = JSON.parse(body) as Partial<FeatureCollection> & { error?: unknown };
  if (j.error) throw new Error(`WFIGS error: ${JSON.stringify(j.error)}`);
  if (j.type !== 'FeatureCollection' || !Array.isArray(j.features)) throw new Error('WFIGS body is not a FeatureCollection');
  if (j.properties?.exceededTransferLimit) throw new Error('WFIGS result truncated (exceededTransferLimit)');
  return j as FeatureCollection;
}

/** Unique fire ids in a perimeter body: the join keys for the locations query. */
export function perimeterFireIds(perimetersBody: string): string[] {
  const ids = parseFeatureCollection(perimetersBody).features
    .map((f) => f.properties?.['attr_UniqueFireIdentifier'])
    .filter((v): v is string => typeof v === 'string' && v.length > 0);
  return [...new Set(ids)].sort();
}

/** Combined hash of the stored bodies: the `dataSha256` of any outcome computed from them. */
export function wfigsDataSha256(perimeters: StoredResponse, locations: StoredResponse | null): string {
  return sha256Hex(`${perimeters.sha256}\n${locations?.sha256 ?? ''}`);
}
