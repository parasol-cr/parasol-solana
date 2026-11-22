// "Market says X % a year, history says Y %": the clearing rate (or the best current rate) next to how often the
// trigger happened in the stored public data, from the same facts JSON the risk brief reads (E8, SPEC §8).
// Integer arithmetic only: rates and frequencies in basis points, durations in whole days, years in tenths.
// Pure and client-safe: it takes the facts object, never the fixtures.
import type { RiskFacts } from '@parasol/resolver';

/** Fewer whole years of data than this and the frequency is shown with a "too little history" note. */
export const THIN_HISTORY_YEARS = 10;

export type HistoryView = {
  templateId: RiskFacts['templateId'];
  /** Qualifying events (quake, wildfire) or calendar years that reached the threshold (rain). */
  hits: number;
  /** Length of the record in tenths of a year (rain: number of calendar years × 10). */
  yearsTenths: number;
  /** How often a year had a trigger, in bps of a year (10 000 = every year); null without data. */
  frequencyBps: number | null;
  thin: boolean;
  /** One plain sentence saying what was counted. */
  basis: string;
  period: { start: string; end: string };
  source: string;
};

const DAY_MS = 86_400_000;

/** Whole days between two YYYY-MM-DD dates (end exclusive). */
export function periodDays(start: string, end: string): number {
  const d = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_MS;
  if (!Number.isSafeInteger(d) || d <= 0) throw new Error(`invalid data period ${start} → ${end}`);
  return d;
}

/** 25 → "2.5", 10 → "1". */
export function yearsDisplay(tenths: number): string {
  return tenths % 10 === 0 ? String(tenths / 10) : `${Math.floor(tenths / 10)}.${tenths % 10}`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * History for one request. `radiusM` is the wildfire trigger radius (the facts list fires within 5 km; only those
 * reaching the trigger circle count).
 */
export function historyFromFacts(facts: RiskFacts, opts: { radiusM?: number } = {}): HistoryView {
  const period = facts.dataPeriod;
  const base = { templateId: facts.templateId, period, source: facts.source };

  if (facts.templateId === 'rain.rolling_max') {
    const years = facts.yearsWithData;
    const partial = facts.years.filter((y) => !y.fullYear).length;
    const hits = facts.yearsReachedThreshold;
    const frequencyBps = years === 0 ? null : Math.floor((hits * 10_000) / years);
    const partialNote = partial === 0 ? '' : partial === years ? (years === 1 ? ' (a partial year)' : ' (all partial)') : ` (${partial} partial)`;
    return {
      ...base,
      hits,
      yearsTenths: years * 10,
      frequencyBps,
      thin: years < THIN_HISTORY_YEARS,
      basis: `${hits} of ${plural(years, 'calendar year', 'calendar years')}${partialNote} had a ${facts.windowHours} h total of at least ${facts.threshold.display}.`,
    };
  }

  const days = periodDays(period.start, period.end);
  const yearsTenths = Math.max(1, Math.round((days * 10) / 365));
  let hits: number;
  let basis: string;
  if (facts.templateId === 'quake.magnitude_radius') {
    hits = facts.quakesAtOrAboveThreshold;
    basis = `${plural(hits, 'earthquake', 'earthquakes')} of ${facts.threshold.display} or stronger within ${facts.radiusKm} km in ${yearsDisplay(yearsTenths)} ${yearsTenths === 10 ? 'year' : 'years'} of the USGS catalog.`;
  } else {
    const radiusM = opts.radiusM ?? 100;
    hits = facts.firesWithin.fires.filter((f) => f.distanceM <= radiusM).length;
    basis = `${plural(hits, 'fire perimeter', 'fire perimeters')} reached within ${radiusM} m of the point in ${yearsDisplay(yearsTenths)} ${yearsTenths === 10 ? 'year' : 'years'} of WFIGS data.`;
  }
  // Events per year, capped at "every year": with a short record this is the best the data can say.
  const frequencyBps = Math.min(10_000, Math.floor((hits * 10_000 * 365) / days));
  return { ...base, hits, yearsTenths, frequencyBps, thin: yearsTenths < THIN_HISTORY_YEARS * 10, basis };
}

export type Comparison = 'cheaper' | 'close' | 'dearer' | 'not_comparable';

/**
 * Where the market price sits against history. Within a fifth of the historical frequency counts as "close".
 * Thin history or a missing number is never compared: the chart says so instead of picking a side.
 */
export function compareToHistory(marketBps: number | null, h: HistoryView): Comparison {
  if (marketBps === null || h.frequencyBps === null || h.thin) return 'not_comparable';
  const band = Math.floor(h.frequencyBps / 5);
  if (marketBps < h.frequencyBps - band) return 'cheaper';
  if (marketBps > h.frequencyBps + band) return 'dearer';
  return 'close';
}

/** The note shown under the comparison when the record is short. */
export function thinHistoryNote(h: HistoryView): string | null {
  if (h.frequencyBps === null) return 'No stored public data cover this point, so there is no history to compare with.';
  if (!h.thin) return null;
  return (
    `The stored data cover only ${yearsDisplay(h.yearsTenths)} ${h.yearsTenths === 10 ? 'year' : 'years'} (${h.period.start} to ${h.period.end}). ` +
    'A frequency from so short a record is not a reliable estimate, and a record kept because of a known event overstates how often it happens.'
  );
}
