// The rolling-window rainfall series for the rain evidence chart (SPEC §4 rain.rolling_max). The hourly ERA5 values
// (integer tenths of mm) become every complete N-hour window with the core's own `rollingSums`, then one point per
// UTC day: the largest window total ending that day. A day with no complete window is a gap (null), never zero.
import { rollingSums, type HourlySeries } from '@parasol/core';

export type RainDay = {
  /** YYYY-MM-DD (UTC) of the windows' end. */
  day: string;
  /** Largest window total ending this day, tenths of mm; null if no complete window ends this day. */
  maxTenths: number | null;
  /** End of that window (ISO), for the tooltip. */
  windowEndUtc: string | null;
};

export type RainSeries = {
  windowHours: number;
  thresholdTenths: number;
  days: RainDay[];
  peak: { tenths: number; startUtc: string; endUtc: string } | null;
  /** Days on which some window reached the threshold. */
  daysAtOrAbove: number;
  missingHours: number;
};

const DAY_MS = 86_400_000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function rainSeries(series: HourlySeries, windowHours: number, thresholdTenths: number): RainSeries {
  if (!Number.isSafeInteger(windowHours) || windowHours <= 0) throw new Error('windowHours must be a positive integer');
  if (!Number.isSafeInteger(thresholdTenths) || thresholdTenths < 0) throw new Error('threshold must be integer tenths of mm');
  const windows = rollingSums(series, windowHours);
  const byDay = new Map<string, { tenths: number; endUtc: string }>();
  let peak: RainSeries['peak'] = null;
  for (const w of windows) {
    // A window ending exactly at 00:00 closes the day before (its last hour is 23:00–24:00).
    const d = dayOf(Date.parse(w.endUtc) - 1);
    const cur = byDay.get(d);
    if (!cur || w.sumTenths > cur.tenths) byDay.set(d, { tenths: w.sumTenths, endUtc: w.endUtc });
    if (!peak || w.sumTenths > peak.tenths) peak = { tenths: w.sumTenths, startUtc: w.startUtc, endUtc: w.endUtc };
  }
  const days: RainDay[] = [];
  if (series.endUtc.length > 0) {
    const first = Date.parse(`${dayOf(Date.parse(series.endUtc[0]!) - 1)}T00:00:00Z`);
    const last = Date.parse(`${dayOf(Date.parse(series.endUtc[series.endUtc.length - 1]!) - 1)}T00:00:00Z`);
    for (let t = first; t <= last; t += DAY_MS) {
      const d = dayOf(t);
      const v = byDay.get(d);
      days.push({ day: d, maxTenths: v ? v.tenths : null, windowEndUtc: v ? v.endUtc : null });
    }
  }
  return {
    windowHours,
    thresholdTenths,
    days,
    peak,
    daysAtOrAbove: days.filter((d) => d.maxTenths !== null && d.maxTenths >= thresholdTenths).length,
    missingHours: series.tenths.filter((v) => v === null).length,
  };
}

/** Index range of the days a window [startUtc, endUtc) touches, for shading it on the chart. */
export function windowDayRange(days: readonly RainDay[], startUtc: string, endUtc: string): { from: number; to: number } | null {
  const a = dayOf(Date.parse(startUtc));
  const b = dayOf(Date.parse(endUtc) - 1);
  const from = days.findIndex((d) => d.day >= a);
  let to = -1;
  for (let i = days.length - 1; i >= 0; i--) if (days[i]!.day <= b) { to = i; break; }
  return from === -1 || to === -1 || to < from ? null : { from, to };
}
