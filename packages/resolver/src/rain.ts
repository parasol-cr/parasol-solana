// ERA5 hourly precipitation adapter for `rain.rolling_max` (SPEC §4 rainfall rules, D13).
// Source: Open-Meteo historical archive API, pinned to `models=era5` and `timezone=GMT`.
// Data: Copernicus Climate Change Service (ERA5) via Open-Meteo, CC BY 4.0.
import { createHash } from 'node:crypto';
import type { HourlySeries } from '@parasol/core';

/** The parts of an Open-Meteo archive response this adapter reads. */
export type OpenMeteoHourlyResponse = {
  latitude: number; // resolved grid cell, not the requested point
  longitude: number;
  elevation?: number;
  utc_offset_seconds: number;
  timezone: string;
  hourly_units: { time: string; precipitation: string };
  hourly: { time: string[]; precipitation: (number | null)[] };
};

/** A stored ERA5 fixture: the response's hourly block plus provenance (D13). */
export type Era5Fixture = {
  template: 'rain.rolling_max';
  source: { provider: string; dataset: string; license: string; attribution: string };
  sourceUrl: string;
  retrievedAtUtc: string;
  requested: { latitude: number; longitude: number; startDate: string; endDate: string };
  gridCell: { latitude: number; longitude: number; elevationM: number | null };
  term: { startUtc: string; endUtc: string };
  /** SHA-256 of `canonicalHourly(response.hourly)`. */
  sha256: string;
  response: OpenMeteoHourlyResponse;
};

export const ERA5_SOURCE = {
  provider: 'Open-Meteo',
  dataset: 'ERA5 hourly precipitation (models=era5)',
  license: 'CC BY 4.0',
  attribution: 'Weather data by Open-Meteo.com; Copernicus Climate Change Service (ERA5)',
} as const;

const HOUR = 3600_000;

/** The Open-Meteo archive URL for one point and date range, with the pins required by SPEC §4. */
export function era5ArchiveUrl(latitude: number, longitude: number, startDate: string, endDate: string): string {
  const q = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    start_date: startDate,
    end_date: endDate,
    hourly: 'precipitation',
    models: 'era5',
    timezone: 'GMT',
  });
  return `https://archive-api.open-meteo.com/v1/archive?${q.toString()}`;
}

/**
 * Canonical bytes of the hourly data: what `sha256` covers. It ignores per-request fields such as
 * `generationtime_ms`, so a re-fetch of the same ERA5 hours gives the same hash.
 */
export function canonicalHourly(h: OpenMeteoHourlyResponse['hourly']): string {
  return JSON.stringify({ time: h.time, precipitation: h.precipitation });
}

export function era5Sha256(h: OpenMeteoHourlyResponse['hourly']): string {
  return createHash('sha256').update(canonicalHourly(h), 'utf8').digest('hex');
}

/** Millimetres with at most one decimal → integer tenths. Anything else fails closed. */
export function mmToTenths(mm: number): number {
  if (typeof mm !== 'number' || !Number.isFinite(mm) || mm < 0) throw new Error(`invalid precipitation value ${String(mm)}`);
  const tenths = Math.round(mm * 10);
  if (Math.abs(mm * 10 - tenths) > 1e-6) throw new Error(`precipitation ${mm} has more than one decimal`);
  return tenths;
}

/** Open-Meteo GMT local time ('2017-10-01T00:00') → ISO UTC ('2017-10-01T00:00:00.000Z'). */
function toUtcIso(t: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t)) throw new Error(`unexpected time format ${t}`);
  return new Date(`${t}:00Z`).toISOString();
}

/**
 * Turns an Open-Meteo ERA5 response into the core's `HourlySeries`. Each timestamp `T` is the end of
 * its hour and covers `[T−1h, T)`. Values become integer tenths of mm; `null` stays `null`, never zero.
 */
export function parseOpenMeteoEra5(r: OpenMeteoHourlyResponse): HourlySeries {
  if (r.utc_offset_seconds !== 0 || (r.timezone !== 'GMT' && r.timezone !== 'UTC')) {
    throw new Error(`response must use timezone=GMT (got ${r.timezone}, offset ${r.utc_offset_seconds})`);
  }
  if (r.hourly_units.precipitation !== 'mm') throw new Error(`unexpected unit ${r.hourly_units.precipitation}`);
  const { time, precipitation } = r.hourly;
  if (time.length !== precipitation.length) throw new Error('hourly time and precipitation lengths differ');
  const endUtc = time.map(toUtcIso);
  for (let i = 1; i < endUtc.length; i++) {
    if (Date.parse(endUtc[i]!) <= Date.parse(endUtc[i - 1]!)) throw new Error(`timestamps not increasing at ${time[i]}`);
  }
  const tenths = precipitation.map((v) => (v === null ? null : mmToTenths(v)));
  return { endUtc, tenths };
}

/**
 * The hours of a term `[termStartUtc, termEndUtc)`: one entry per hour whose interval lies inside the
 * term, keyed by its end time. Hours the source did not return are `null` (missing is never zero).
 */
export function seriesForTerm(s: HourlySeries, termStartUtc: string, termEndUtc: string): HourlySeries {
  const start = Date.parse(termStartUtc), end = Date.parse(termEndUtc);
  if (!(end > start) || (end - start) % HOUR !== 0 || start % HOUR !== 0) {
    throw new Error('term must be a positive whole number of hours on hour boundaries');
  }
  const byEnd = new Map<number, number | null>();
  s.endUtc.forEach((t, i) => byEnd.set(Date.parse(t), s.tenths[i] ?? null));
  const endUtc: string[] = [];
  const tenths: (number | null)[] = [];
  for (let t = start + HOUR; t <= end; t += HOUR) {
    endUtc.push(new Date(t).toISOString());
    const v = byEnd.get(t);
    tenths.push(v === undefined ? null : v);
  }
  return { endUtc, tenths };
}

/** Checks a stored fixture's hash and returns its hourly series for the stored term. */
export function loadEra5Fixture(f: Era5Fixture): HourlySeries {
  const sha = era5Sha256(f.response.hourly);
  if (sha !== f.sha256) throw new Error(`fixture hash mismatch: stored ${f.sha256}, computed ${sha}`);
  return seriesForTerm(parseOpenMeteoEra5(f.response), f.term.startUtc, f.term.endUtc);
}
