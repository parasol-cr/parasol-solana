// USGS FDSN event web service query (SPEC §4, D20). No imports so `scripts/fetch-fixtures.ts` can load it with plain Node.
// Catalog: https://earthquake.usgs.gov/fdsnws/event/1/ — US government, public domain.

export const USGS_FDSN_EVENT_URL = 'https://earthquake.usgs.gov/fdsnws/event/1/query';

/** What was asked of the catalog. The adapter uses it as the coverage of the answer. */
export type UsgsQuery = {
  startUtc: string; // inclusive, ISO 8601 UTC
  endUtc: string; // ISO 8601 UTC; FDSN treats it as inclusive, a superset of the half-open term
  latitude: number;
  longitude: number;
  maxRadiusKm: number;
  minMagnitude: number; // the catalog's decimal unit, as sent in the URL; the adapter compares it in tenths
};

export function usgsQueryUrl(q: UsgsQuery): string {
  const p = new URLSearchParams({
    format: 'geojson',
    eventtype: 'earthquake',
    starttime: q.startUtc,
    endtime: q.endUtc,
    latitude: String(q.latitude),
    longitude: String(q.longitude),
    maxradiuskm: String(q.maxRadiusKm),
    minmagnitude: String(q.minMagnitude),
    orderby: 'time-asc',
  });
  return `${USGS_FDSN_EVENT_URL}?${p.toString()}`;
}

/** A stored catalog response with provenance. `body` is the exact response text; `sha256` is its hex digest. */
export type UsgsFixture = {
  source: { provider: 'USGS'; dataset: 'ComCat FDSN event web service'; license: 'public domain' };
  sourceUrl: string;
  retrievedAtUtc: string;
  sha256: string;
  query: UsgsQuery;
  body: string;
};
