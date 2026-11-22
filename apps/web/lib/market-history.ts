// Server side of "market price vs history": picks the stored fixture that covers a request and runs the risk brief's
// own `buildFacts` (E8) on it, then reduces the facts to a HistoryView. Never throws: no covering data means no history.
import { haversineM, WILDFIRE_DEFAULTS } from '@parasol/core';
import { buildFacts, type FactsInput } from '@parasol/resolver';
import { historyFromFacts, type HistoryView } from './charts/history';
import { loadFixtures } from './fixtures';

/** ERA5 cells are 0.25°; the resolver uses the same half-cell match. */
const ERA5_HALF_CELL = 0.125;

export type HistoryRequest = {
  templateId: string;
  lat: number;
  lon: number;
  params: Record<string, number>;
  threshold?: number;
};

/** The facts input for a request, or null when no stored fixture covers its point. */
export function factsInputFor(r: HistoryRequest): FactsInput | null {
  const fx = loadFixtures();
  const point: [number, number] = [r.lon, r.lat];
  switch (r.templateId) {
    case 'rain.rolling_max': {
      const f = fx.era5.find((e) => Math.abs(e.gridCell.latitude - r.lat) <= ERA5_HALF_CELL && Math.abs(e.gridCell.longitude - r.lon) <= ERA5_HALF_CELL);
      const windowHours = r.params.windowHours;
      if (!f || windowHours === undefined || r.threshold === undefined) return null;
      return { templateId: 'rain.rolling_max', lat: r.lat, lon: r.lon, windowHours, thresholdTenthsMm: r.threshold, fixture: f };
    }
    case 'quake.magnitude_radius': {
      const radiusKm = r.params.radiusKm;
      if (radiusKm === undefined || r.threshold === undefined) return null;
      const f = fx.usgs.find((u) => haversineM(point, [u.query.longitude, u.query.latitude]) / 1000 + radiusKm <= u.query.maxRadiusKm);
      if (!f) return null;
      return { templateId: 'quake.magnitude_radius', lat: r.lat, lon: r.lon, radiusKm, thresholdTenths: r.threshold, fixture: f };
    }
    case 'wildfire.perimeter': {
      const f = fx.wfigs.find((w) => {
        const [x0, y0, x1, y1] = w.query.bbox;
        return r.lon >= x0 && r.lon <= x1 && r.lat >= y0 && r.lat <= y1;
      });
      return f ? { templateId: 'wildfire.perimeter', lat: r.lat, lon: r.lon, fixture: f } : null;
    }
    default:
      return null;
  }
}

/** History for the request page, or null when there is nothing to compare with. */
export function historyForRequest(r: HistoryRequest): HistoryView | null {
  try {
    const input = factsInputFor(r);
    if (!input) return null;
    return historyFromFacts(buildFacts(input).facts, { radiusM: r.params.radiusM ?? WILDFIRE_DEFAULTS.radiusM });
  } catch (e) {
    console.warn('[market-history]', (e as Error).message);
    return null;
  }
}
