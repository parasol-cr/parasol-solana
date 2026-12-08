// Place names for the points the market already uses (sample market D34, historical replays, the demo and the guided
// scenario). Requests store only coordinates, so a point is named when it lies within ~5 km of a known place; any
// other point is shown as its coordinates. Offline and free: no geocoding service, no database change.
// Distances compare micro-degrees as integers (SPEC §1); at these latitudes 0.05° is about 5 km.

type KnownPlace = { name: string; region: string; lat: number; lon: number };

const CR = 'Costa Rica';
const CA = 'California';

/** Micro-degrees, as integers. */
const µ = (deg: string | number) => Math.round(Number(deg) * 1_000_000);

export const KNOWN_PLACES: readonly KnownPlace[] = [
  // Costa Rica
  { name: 'Tamarindo', region: CR, lat: 10.299, lon: -85.837 },
  { name: 'Nosara', region: CR, lat: 9.976, lon: -85.653 },
  { name: 'Puerto Viejo', region: CR, lat: 9.656, lon: -82.754 },
  { name: 'San Carlos', region: CR, lat: 10.322, lon: -84.428 },
  { name: 'Quepos', region: CR, lat: 9.431, lon: -84.161 },
  { name: 'Turrialba', region: CR, lat: 9.904, lon: -83.684 },
  { name: 'Liberia', region: CR, lat: 10.635, lon: -85.437 },
  { name: 'Tarrazú', region: CR, lat: 9.65, lon: -84.02 },
  { name: 'Golfito', region: CR, lat: 8.639, lon: -83.183 },
  { name: 'Jacó', region: CR, lat: 9.615, lon: -84.629 },
  { name: 'Nicoya', region: CR, lat: 10.148, lon: -85.452 },
  { name: 'Santa Cruz', region: CR, lat: 10.261, lon: -85.585 },
  { name: 'Orotina', region: CR, lat: 9.912, lon: -84.524 },
  { name: 'Cañas', region: CR, lat: 10.428, lon: -85.096 },
  { name: 'Guanacaste', region: CR, lat: 10.59, lon: -85.54 }, // the vacation rental scenario
  // California and Colorado
  { name: 'Malibu', region: CA, lat: 34.035, lon: -118.689 },
  { name: 'Santa Rosa', region: CA, lat: 38.464, lon: -122.714 },
  { name: 'Paradise', region: CA, lat: 39.76, lon: -121.621 },
  { name: 'Altadena', region: CA, lat: 34.19, lon: -118.131 },
  { name: 'Pacific Palisades', region: CA, lat: 34.046, lon: -118.527 },
  { name: 'Ojai', region: CA, lat: 34.448, lon: -119.243 },
  { name: 'Big Sur', region: CA, lat: 36.27, lon: -121.807 },
  { name: 'Boulder', region: 'Colorado', lat: 40.015, lon: -105.271 },
];

const RADIUS = 50_000; // micro-degrees (0.05°)

/** The name of the known place nearest the point, e.g. "Tarrazú, Costa Rica", or null when none is within ~5 km. */
export function placeName(lat: string | number, lon: string | number): string | null {
  const la = µ(lat);
  const lo = µ(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
  let best: KnownPlace | null = null;
  let bestD = RADIUS * RADIUS;
  for (const p of KNOWN_PLACES) {
    const dLat = µ(p.lat) - la;
    const dLon = µ(p.lon) - lo;
    const d = dLat * dLat + dLon * dLon;
    if (d <= bestD) {
      best = p;
      bestD = d;
    }
  }
  return best ? `${best.name}, ${best.region}` : null;
}
