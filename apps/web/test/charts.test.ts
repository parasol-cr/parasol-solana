// Data shaping behind the market charts: bid curve, price colour scale, history comparison, rainfall windows and
// evidence geometry. The three reference replays (Palisades, Tarrazú, Nicoya) run through the same builders the
// pages use, on the stored fixtures in data/.
import { readFileSync } from 'node:fs';
import { clear, type HourlySeries } from '@parasol/core';
import type { OutcomeRecord, ProtectionRequestRecord } from '@parasol/db';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BidCurveChart } from '../components/charts/BidCurveChart';
import { buildBidCurve, sortBook, stepPath, type BookBid } from '../lib/charts/bid-curve';
import { compactUsdc, niceTicks } from '../lib/charts/axis';
import { boundsOf, fitFrame, localProjector, metresLabel, ringsPath, scaleBarMetres, simplify, type XY } from '../lib/charts/geo-frame';
import { compareToHistory, historyFromFacts, periodDays, thinHistoryNote, yearsDisplay, type HistoryView } from '../lib/charts/history';
import { binCounts, markerPrice, PRICE_BINS, priceBin } from '../lib/charts/price-scale';
import { rainSeries, windowDayRange } from '../lib/charts/rain-series';
import { evidenceFor } from '../lib/evidence';
import { historyForRequest } from '../lib/market-history';

const U = 1_000_000n;
const bid = (id: string, cap: bigint, rateBps: number, placedAt = Number(id)): BookBid => ({ id, capacity: cap * U, rateBps, placedAt });

/** Accepted amounts from the core's own clearing, as the request page does. */
function accepted(bids: BookBid[], limit: bigint, minFill = 0n): Map<string, bigint> {
  const r = clear(
    { limit, minFill, maxRateBps: 1000, termStart: 0, termEnd: 365 * 86_400, auctionEnd: 2_000_000_000 },
    'buyer',
    bids.map((b) => ({ id: BigInt(b.id), backer: `b${b.id}`, capacity: b.capacity, rateBps: b.rateBps, placedAt: b.placedAt })),
  );
  return new Map(r.status === 'cleared' ? r.shares.map((s) => [s.bidId.toString(), s.amount]) : []);
}

describe('bid curve', () => {
  it('replay book: 60 + 60 USDC on a 100 USDC limit clears at 4.00 % with the D28 partial fill', () => {
    const bids = [bid('2', 60n, 400), bid('1', 60n, 300)];
    const c = buildBidCurve({ bids, limit: 100n * U, maxRateBps: 1000, accepted: accepted(bids, 100n * U), final: true });
    expect(c.steps.map((s) => [s.id, s.state, s.from / U, s.to / U, s.filled / U])).toEqual([
      ['1', 'filled', 0n, 60n, 60n],
      ['2', 'partial', 60n, 120n, 40n],
    ]);
    expect(c.clearingRateBps).toBe(400);
    expect(c.filled).toBe(100n * U);
    expect(c.lockedUnused).toBe(20n * U);
    expect(c.xMax).toBe(120n * U); // the book is longer than the limit
  });

  it('the partial fill reads locked until settlement, and returned once the protection settled (D28)', () => {
    const bids = [bid('2', 60n, 400), bid('1', 60n, 300)];
    const curve = buildBidCurve({ bids, limit: 100n * U, maxRateBps: 1000, accepted: accepted(bids, 100n * U), final: true });
    const before = renderToStaticMarkup(createElement(BidCurveChart, { curve, idPrefix: 'a' }));
    expect(before).toContain('20 USDC stays locked in its escrow until settlement');
    expect(before).toContain('Unused, locked until settlement');
    const after = renderToStaticMarkup(createElement(BidCurveChart, { curve, idPrefix: 'b', settled: true }));
    expect(after).toContain('20 USDC went back to its backer at settlement');
    expect(after).toContain('Unused, returned at settlement');
    expect(after).not.toContain('locked until settlement');
  });

  it('bids above the clearing rate are refunded; the limit sets the axis when the book is short', () => {
    const bids = [bid('1', 50n, 250), bid('2', 50n, 300), bid('3', 30n, 600)];
    const c = buildBidCurve({ bids, limit: 100n * U, maxRateBps: 1000, accepted: accepted(bids, 100n * U), final: true });
    expect(c.steps.map((s) => s.state)).toEqual(['filled', 'filled', 'refunded']);
    expect(c.clearingRateBps).toBe(300);
    expect(c.lockedUnused).toBe(0n);

    const short = [bid('1', 30n, 250)];
    const open = buildBidCurve({ bids: short, limit: 100n * U, maxRateBps: 1000, accepted: accepted(short, 100n * U, 50n * U), final: false });
    expect(open.steps[0]!.state).toBe('waiting'); // below the minimum fill: nothing would fill now
    expect(open.clearingRateBps).toBeNull();
    expect(open.xMax).toBe(100n * U);
  });

  it('an unfilled auction that has ended refunds every bid; it never shows "waiting"', () => {
    const c = buildBidCurve({ bids: [bid('1', 30n, 250)], limit: 100n * U, maxRateBps: 1000, accepted: new Map(), final: true });
    expect(c.steps[0]!.state).toBe('refunded');
    expect(c.clearingRateBps).toBeNull();
  });

  it('sorts like the core: rate, then time, then id', () => {
    const sorted = sortBook([bid('9', 1n, 300, 5), bid('3', 1n, 300, 5), bid('4', 1n, 300, 1), bid('1', 1n, 500, 0)]);
    expect(sorted.map((b) => b.id)).toEqual(['4', '3', '9', '1']);
  });

  it('draws the outline as a staircase from the origin back to the baseline', () => {
    const bids = [bid('1', 60n, 300), bid('2', 60n, 400)];
    const c = buildBidCurve({ bids, limit: 100n * U, maxRateBps: 1000, accepted: new Map(), final: false });
    const x = (v: bigint) => Number(v / U);
    const y = (bps: number) => 100 - bps / 10;
    expect(stepPath(c.steps, x, y)).toBe('M0,100V70H60V60H120V100');
    expect(stepPath([], x, y)).toBe('');
  });

  it('rejects impossible input', () => {
    expect(() => buildBidCurve({ bids: [], limit: 0n, maxRateBps: 1000, accepted: new Map(), final: false })).toThrow();
    expect(() => buildBidCurve({ bids: [bid('1', 10n, 300)], limit: U, maxRateBps: 1000, accepted: new Map([['1', 11n * U]]), final: true })).toThrow();
  });
});

describe('price colour scale', () => {
  it('bins rates at 2, 4, 6 and 8 % a year on amber steps 300–700', () => {
    expect([0, 199, 200, 399, 400, 599, 600, 799, 800, 5000].map((b) => priceBin(b).index)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    expect(PRICE_BINS.map((b) => b.token)).toEqual(['--seq-300', '--seq-400', '--seq-500', '--seq-600', '--seq-700']);
    expect(() => priceBin(1.5)).toThrow();
    expect(() => priceBin(-1)).toThrow();
  });

  it('cleared requests use the clearing rate, open ones the best bid, and no bids stays neutral', () => {
    expect(markerPrice({ id: '1', status: 'cleared', rateBps: 400 })).toMatchObject({ kind: 'cleared', rateBps: 400, bin: { index: 2 } });
    expect(markerPrice({ id: '2', status: 'open', rateBps: 150 })).toMatchObject({ kind: 'best_bid', bin: { index: 0 } });
    expect(markerPrice({ id: '3', status: 'open', rateBps: null })).toEqual({ kind: 'no_bids' });
    expect(() => markerPrice({ id: '4', status: 'cleared', rateBps: null })).toThrow();
    expect(
      binCounts([
        { id: '1', status: 'cleared', rateBps: 400 },
        { id: '2', status: 'open', rateBps: 410 },
        { id: '3', status: 'open', rateBps: null },
        { id: '4', status: 'cleared', rateBps: 900 },
      ]),
    ).toEqual({ bins: [0, 0, 2, 0, 1], noBids: 1 });
  });
});

describe('axis helpers', () => {
  it('nice ticks cover the maximum in 1/2/5 steps', () => {
    expect(niceTicks(1000)).toEqual([0, 500, 1000]);
    expect(niceTicks(120)).toEqual([0, 50, 100, 150]);
    expect(niceTicks(0)).toEqual([0]);
    expect(compactUsdc(120)).toBe('120');
    expect(compactUsdc(25_000)).toBe('25K');
    expect(compactUsdc(1_500_000)).toBe('1.5M');
  });
});

const view = (over: Partial<HistoryView>): HistoryView => ({
  templateId: 'quake.magnitude_radius',
  hits: 1,
  yearsTenths: 200,
  frequencyBps: 500,
  thin: false,
  basis: '',
  period: { start: '2000-01-01', end: '2020-01-01' },
  source: 'USGS',
  ...over,
});

describe('market price vs history', () => {
  it('compares only with enough history, within a fifth counts as close', () => {
    const h = view({ frequencyBps: 500 });
    expect(compareToHistory(300, h)).toBe('cheaper');
    expect(compareToHistory(400, h)).toBe('close');
    expect(compareToHistory(600, h)).toBe('close');
    expect(compareToHistory(601, h)).toBe('dearer');
    expect(compareToHistory(null, h)).toBe('not_comparable');
    expect(compareToHistory(300, view({ thin: true }))).toBe('not_comparable');
    expect(thinHistoryNote(h)).toBeNull();
    expect(thinHistoryNote(view({ frequencyBps: null }))).toMatch(/no history/);
  });

  it('counts days and years in integers', () => {
    expect(periodDays('2012-01-01', '2013-01-01')).toBe(366);
    expect(() => periodDays('2013-01-01', '2012-01-01')).toThrow();
    expect(yearsDisplay(10)).toBe('1');
    expect(yearsDisplay(25)).toBe('2.5');
  });

  it('rain counts calendar years that reached the threshold', () => {
    const h = historyFromFacts({
      templateId: 'rain.rolling_max',
      location: { lat: 0, lon: 0 },
      dataPeriod: { start: '2010-01-01', end: '2030-01-01' },
      source: 'ERA5',
      nearbyClearing: { radiusKm: 0, count: 0, ratesBps: [], ratesDisplay: [] },
      gridCell: { lat: 0, lon: 0 },
      windowHours: 72,
      threshold: { tenthsMm: 4000, display: '400.0 mm' },
      years: Array.from({ length: 20 }, (_, i) => ({ year: 2010 + i, fullYear: true, maxTenthsMm: i < 3 ? 4100 : 1000, maxDisplay: '', reachedThreshold: i < 3 })),
      yearsWithData: 20,
      yearsReachedThreshold: 3,
      largest: null,
      missingHours: 0,
    });
    expect(h).toMatchObject({ hits: 3, yearsTenths: 200, frequencyBps: 1500, thin: false });
    expect(h.basis).toBe('3 of 20 calendar years had a 72 h total of at least 400.0 mm.');
  });

  // The replays' stored data cover one year around a known event: every one must be flagged as thin.
  it('Tarrazú (rain): history from the risk brief facts is thin and not compared', () => {
    const h = historyForRequest({ templateId: 'rain.rolling_max', lat: 9.66, lon: -84.02, params: { windowHours: 72 }, threshold: 4000 })!;
    expect(h.templateId).toBe('rain.rolling_max');
    expect(h.hits).toBe(1);
    expect(h.yearsTenths).toBe(20); // 2024 and 2025, both partial
    expect(h.frequencyBps).toBe(5000);
    expect(h.thin).toBe(true);
    expect(h.basis).toMatch(/^1 of 2 calendar years \(all partial\) had a 72 h total of at least 400\.0 mm\.$/);
    expect(compareToHistory(400, h)).toBe('not_comparable');
    expect(thinHistoryNote(h)).toMatch(/only 2 years/);
  });

  it('Nicoya (quake) and Palisades (wildfire): one event in about a year', () => {
    const q = historyForRequest({ templateId: 'quake.magnitude_radius', lat: 10.15, lon: -85.45, params: { radiusKm: 50 }, threshold: 70 })!;
    expect(q).toMatchObject({ hits: 1, yearsTenths: 10, frequencyBps: 9972, thin: true }); // 1 event × 365 / 366 days
    const w = historyForRequest({ templateId: 'wildfire.perimeter', lat: 34.045, lon: -118.535, params: { radiusM: 100 } })!;
    expect(w).toMatchObject({ hits: 1, thin: true });
    expect(w.basis).toMatch(/^1 fire perimeter reached within 100 m/);
    expect(historyForRequest({ templateId: 'rain.rolling_max', lat: 0, lon: 0, params: { windowHours: 72 }, threshold: 4000 })).toBeNull();
  });
});

describe('rain series windows', () => {
  const hours = (startIso: string, values: (number | null)[]): HourlySeries => ({
    endUtc: values.map((_, i) => new Date(Date.parse(startIso) + (i + 1) * 3_600_000).toISOString()),
    tenths: values,
  });

  it('keeps the largest window ending each UTC day and leaves gaps for missing hours', () => {
    // Day 1: 24 hours of 1, with 50 at 22:00–23:00. Day 2: 23 missing hours, then one. Day 3: all 2.
    const day1 = Array.from({ length: 24 }, (_, i) => (i === 22 ? 50 : 1));
    const day2 = Array.from({ length: 24 }, (_, i) => (i < 23 ? null : 3));
    const day3 = Array.from({ length: 24 }, () => 2);
    const s = rainSeries(hours('2024-11-01T00:00:00Z', [...day1, ...day2, ...day3]), 2, 40);
    expect(s.days.map((d) => d.day)).toEqual(['2024-11-01', '2024-11-02', '2024-11-03']);
    expect(s.days.map((d) => d.maxTenths)).toEqual([51, null, 5]);
    expect(s.peak).toEqual({ tenths: 51, startUtc: '2024-11-01T21:00:00.000Z', endUtc: '2024-11-01T23:00:00.000Z' });
    expect(s.daysAtOrAbove).toBe(1);
    expect(s.missingHours).toBe(23);
    expect(windowDayRange(s.days, '2024-11-01T21:00:00.000Z', '2024-11-03T00:00:00.000Z')).toEqual({ from: 0, to: 1 });
    expect(windowDayRange(s.days, '2025-01-01T00:00:00.000Z', '2025-01-02T00:00:00.000Z')).toBeNull();
  });

  it('a window ending at midnight belongs to the day before', () => {
    const s = rainSeries(hours('2024-11-01T22:00:00Z', [5, 7]), 2, 10);
    expect(s.days).toEqual([{ day: '2024-11-01', maxTenths: 12, windowEndUtc: '2024-11-02T00:00:00.000Z' }]);
  });
});

describe('evidence geometry', () => {
  it('projects metres around the point and keeps north up', () => {
    const p = localProjector([-85.45, 10.15]);
    const [x, y] = p([-85.45, 10.15 + 0.1]);
    expect(Math.round(x)).toBe(0);
    expect(Math.round(y)).toBe(11_132);
    const f = fitFrame([-100, -100, 100, 100], 300, 200, 10);
    expect(f.toPx([0, 0])).toEqual([150, 100]);
    expect(f.toPx([0, 100])[1]).toBeLessThan(100);
    expect(f.scale).toBe(0.9);
  });

  it('simplifies collinear points and closes rings', () => {
    const line: XY[] = [[0, 0], [1, 0.001], [2, 0], [3, 0], [3, 3]];
    expect(simplify(line, 0.1)).toEqual([[0, 0], [3, 0], [3, 3]]);
    expect(boundsOf([line])).toEqual([0, 0, 3, 3]);
    expect(ringsPath([[[0, 0], [1, 0], [1, 1]]], (q) => q)).toBe('M0,0L1,0L1,1Z');
    expect(scaleBarMetres(10_000)).toBe(2000);
    expect(metresLabel(2000)).toBe('2 km');
    expect(metresLabel(250)).toBe('250 m');
  });
});

describe('trigger evidence from the stored fixtures (the three replays)', () => {
  const sha = (file: string) => (JSON.parse(readFileSync(new URL(`../../../data/${file}`, import.meta.url), 'utf8')) as { sha256: string }).sha256;
  const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);
  const request = (templateId: string, lat: number, lon: number, params: Record<string, number>, threshold: number | undefined, termStart: string, termEnd: string) =>
    ({
      id: 1n, status: 'cleared', replay: true, buyer: 'G', templateId, templateVersion: 1, latMicro: Math.round(lat * 1e6), lonMicro: Math.round(lon * 1e6),
      params, ...(threshold !== undefined ? { threshold } : {}), limit: 100n, minFill: 0n, maxRateBps: 1000,
      termStart: unix(termStart), termEnd: unix(termEnd), auctionEnd: unix(termStart) - 86_400, depositEscrowId: null,
      exposure: { kind: 'home', declaredValue: 500n },
    }) as ProtectionRequestRecord;
  const outcome = (o: Partial<OutcomeRecord>): OutcomeRecord => ({ triggered: true, evidenceRef: '', dataVersion: 'v', dataSha256: '', retrievedAtUtc: '2026-11-21T00:00:00Z', postedAt: 0, ...o });

  it('Tarrazú: the 72 h series peaks at 462.4 mm in the triggering window', () => {
    const e = evidenceFor(
      request('rain.rolling_max', 9.66, -84.02, { windowHours: 72 }, 4000, '2024-07-01T00:00:00Z', '2025-06-30T00:00:00Z'),
      outcome({ dataSha256: sha('era5/tarrazu-2024.json'), observedValue: 4624, windowStartUtc: '2024-11-09T19:00:00.000Z', windowEndUtc: '2024-11-12T19:00:00.000Z' }),
    );
    expect(e?.kind).toBe('rain');
    if (e?.kind !== 'rain') return;
    expect(e.series.peak).toEqual({ tenths: 4624, startUtc: '2024-11-09T19:00:00.000Z', endUtc: '2024-11-12T19:00:00.000Z' });
    expect(e.series.days.length).toBe(364);
    expect(e.sourceShort).toBe('ERA5 via Open-Meteo');
  });

  it('Nicoya: the M7.6 epicentre lies inside the 50 km circle', () => {
    const e = evidenceFor(
      request('quake.magnitude_radius', 10.15, -85.45, { radiusKm: 50 }, 70, '2012-01-01T00:00:00Z', '2012-12-31T00:00:00Z'),
      outcome({ dataSha256: sha('usgs/nicoya-2012.json'), evidenceRef: 'usp000jrsw', observedValue: 76 }),
    );
    expect(e?.kind).toBe('quake');
    if (e?.kind !== 'quake') return;
    const q = e.quakes.find((x) => x.id === 'usp000jrsw')!;
    expect(q).toMatchObject({ magnitudeTenths: 76, inTerm: true });
    expect(q.distanceKmTenths).toBeLessThanOrEqual(500);
    expect(e.triggerId).toBe('usp000jrsw');
  });

  it('Palisades: the cited perimeter contains the point and is simplified for drawing', () => {
    const e = evidenceFor(
      request('wildfire.perimeter', 34.045, -118.535, { radiusM: 100 }, undefined, '2024-07-01T00:00:00Z', '2025-06-30T00:00:00Z'),
      outcome({ dataSha256: sha('wfigs/palisades-2025.json'), evidenceRef: '2025-CALFD-000738' }),
    );
    expect(e?.kind).toBe('wildfire');
    if (e?.kind !== 'wildfire') return;
    expect(e.fire?.id).toBe('2025-CALFD-000738');
    expect(e.distanceM).toBe(0);
    expect(e.rings.reduce((n, r) => n + r.length, 0)).toBeLessThan(5000);
    expect(e.sourceShort).toBe('WFIGS');
  });

  it('returns nothing when the cited data are not stored', () => {
    expect(evidenceFor(request('rain.rolling_max', 9.66, -84.02, { windowHours: 72 }, 4000, '2024-07-01T00:00:00Z', '2025-06-30T00:00:00Z'), outcome({ dataSha256: 'f'.repeat(64) }))).toBeNull();
    expect(evidenceFor(request('rain.rolling_max', 9.66, -84.02, { windowHours: 72 }, 4000, '2024-07-01T00:00:00Z', '2025-06-30T00:00:00Z'), undefined)).toBeNull();
  });
});
