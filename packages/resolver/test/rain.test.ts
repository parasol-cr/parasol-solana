import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateRainRollingMax } from '@parasol/core';
import {
  era5Sha256, loadEra5Fixture, mmToTenths, parseOpenMeteoEra5, seriesForTerm,
  type Era5Fixture, type OpenMeteoHourlyResponse,
} from '../src/index';

const DATA = join(__dirname, '../../../data/era5');
const fixture = (name: string): Era5Fixture => JSON.parse(readFileSync(join(DATA, name), 'utf8')) as Era5Fixture;

const response = (time: string[], precipitation: (number | null)[], over: Partial<OpenMeteoHourlyResponse> = {}): OpenMeteoHourlyResponse => ({
  latitude: 10.5, longitude: -85.5, elevation: 83, utc_offset_seconds: 0, timezone: 'GMT',
  hourly_units: { time: 'iso8601', precipitation: 'mm' }, hourly: { time, precipitation }, ...over,
});

describe('ERA5 adapter (Open-Meteo → HourlySeries)', () => {
  it('converts mm to integer tenths, keeps null as null and reads timestamps as hour ends in UTC', () => {
    const s = parseOpenMeteoEra5(response(['2017-10-01T00:00', '2017-10-01T01:00', '2017-10-01T02:00'], [0.1, null, 12.3]));
    expect(s.endUtc).toEqual(['2017-10-01T00:00:00.000Z', '2017-10-01T01:00:00.000Z', '2017-10-01T02:00:00.000Z']);
    expect(s.tenths).toEqual([1, null, 123]);
  });

  it('fails closed on values that are not tenths of mm, a non-GMT timezone or another unit', () => {
    expect(() => mmToTenths(-0.1)).toThrow();
    expect(() => mmToTenths(0.25)).toThrow();
    expect(() => mmToTenths(Number.NaN)).toThrow();
    expect(() => parseOpenMeteoEra5(response(['2017-10-01T00:00'], [1], { timezone: 'America/Costa_Rica', utc_offset_seconds: -21600 }))).toThrow();
    expect(() => parseOpenMeteoEra5(response(['2017-10-01T00:00'], [1], { hourly_units: { time: 'iso8601', precipitation: 'inch' } }))).toThrow();
  });

  it('a term keeps only hours inside it and marks hours the source did not return as null, never zero', () => {
    const s = parseOpenMeteoEra5(response(['2017-10-01T00:00', '2017-10-01T01:00', '2017-10-01T03:00'], [5, 6, 7]));
    const t = seriesForTerm(s, '2017-10-01T00:00:00Z', '2017-10-01T04:00:00Z');
    // 00:00 covers [23:00, 00:00) of the previous day → outside the term
    expect(t.endUtc).toEqual(['2017-10-01T01:00:00.000Z', '2017-10-01T02:00:00.000Z', '2017-10-01T03:00:00.000Z', '2017-10-01T04:00:00.000Z']);
    expect(t.tenths).toEqual([60, null, 70, null]);
  });

  it('11. one missing hour invalidates every window that contains it', () => {
    const time = Array.from({ length: 4 }, (_, i) => `2017-10-01T0${i + 1}:00`);
    const s = parseOpenMeteoEra5(response(time, [10, null, 10, 10]));
    expect(evaluateRainRollingMax(s, 2, 1, 'x')).toMatchObject({ status: 'triggered', observedValue: 200, windowEndUtc: '2017-10-01T04:00:00.000Z' });
    expect(evaluateRainRollingMax(s, 3, 1, 'x').status).toBe('insufficient_data');
  });

  it('rejects a fixture whose data does not match its stored hash', () => {
    const f = fixture('liberia-2017.json');
    const tampered: Era5Fixture = { ...f, response: { ...f.response, hourly: { ...f.response.hourly, precipitation: f.response.hourly.precipitation.map((v, i) => (i === 100 ? 99.9 : v)) } } };
    expect(() => loadEra5Fixture(tampered)).toThrow(/hash mismatch/);
  });
});

describe('rain.rolling_max on the Costa Rica ERA5 fixtures (SPEC §10)', () => {
  for (const name of ['liberia-2017.json', 'tarrazu-2024.json']) {
    it(`${name} stores provenance and a matching SHA-256`, () => {
      const f = fixture(name);
      expect(f.sourceUrl).toContain('models=era5');
      expect(f.sourceUrl).toContain('timezone=GMT');
      expect(Number.isNaN(Date.parse(f.retrievedAtUtc))).toBe(false);
      expect(f.gridCell).toMatchObject({ latitude: f.response.latitude, longitude: f.response.longitude });
      expect(f.source.license).toBe('CC BY 4.0');
      expect(era5Sha256(f.response.hourly)).toBe(f.sha256);
    });
  }

  it('8. Liberia (10.59, −85.54), 72 h, threshold 2,000 tenths, October 2017 → triggered, 2,139 ending 2017-10-06T18:00Z', () => {
    const f = fixture('liberia-2017.json');
    const s = loadEra5Fixture(f);
    expect(s.tenths).toHaveLength(31 * 24);
    expect(s.tenths.includes(null)).toBe(false);
    const e = evaluateRainRollingMax(s, 72, 2000, f.sourceUrl);
    expect(e).toEqual({
      status: 'triggered', observedValue: 2139,
      windowStartUtc: '2017-10-03T18:00:00.000Z', windowEndUtc: '2017-10-06T18:00:00.000Z', evidenceRef: f.sourceUrl,
    });
  });

  it('9. Tarrazú (9.66, −84.02), 72 h, threshold 4,000 tenths, 2024-07-01 to 2025-06-30 → triggered, 4,624 in November 2024', () => {
    const f = fixture('tarrazu-2024.json');
    const s = loadEra5Fixture(f);
    expect(s.tenths).toHaveLength(365 * 24);
    expect(s.tenths.includes(null)).toBe(false);
    const e = evaluateRainRollingMax(s, 72, 4000, f.sourceUrl);
    expect(e.status).toBe('triggered');
    if (e.status !== 'triggered') return;
    expect(e.observedValue).toBe(4624);
    expect(e.windowEndUtc?.startsWith('2024-11-')).toBe(true);
  });
});
