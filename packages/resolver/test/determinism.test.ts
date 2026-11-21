// SPEC §11 test 16 (E4-T1): two resolver runs on the same stored data give the same `dataSha256` and outcome.
// Each run starts from the bytes on disk: read the fixture, check its hashes, parse it with the adapter and evaluate
// with the core rules. Nothing is shared between the two runs except the file path.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { evaluateRainRollingMax, type Evaluation, type LonLat } from '@parasol/core';
import {
  era5Sha256, loadEra5Fixture, loadUsgsFixture, loadWfigsFixture, resolveQuake, resolveWildfire, sha256Hex,
  type Era5Fixture, type UsgsFixture, type WfigsFixture,
} from '../src/index';

const DATA = fileURLToPath(new URL('../../../data/', import.meta.url));

type Run = { dataSha256: string; outcomes: Evaluation[] };
type Case = { storedSha256: (raw: string) => string; run: (raw: string) => Run; expected: Evaluation['status'][] };

// Questions asked of each fixture. Every stored fixture must have an entry, so a new one cannot be skipped silently.
const CASES: Record<string, Case> = {
  'wfigs/palisades-2025.json': (() => {
    const term = ['2024-07-01T00:00:00.000Z', '2025-07-01T00:00:00.000Z'] as const;
    const points: LonLat[] = [[-118.535, 34.045], [-118.565, 34.04], [-118.3, 34.05]];
    return {
      storedSha256: (raw) => (JSON.parse(raw) as WfigsFixture).sha256,
      run: (raw) => {
        const data = loadWfigsFixture(JSON.parse(raw) as WfigsFixture);
        return { dataSha256: data.dataSha256, outcomes: points.map((p) => resolveWildfire(p, term[0], term[1], data)) };
      },
      expected: ['triggered', 'not_triggered', 'insufficient_data'],
    };
  })(),
  'usgs/nicoya-2012.json': (() => {
    const shop: LonLat = [-85.45, 10.15];
    const asks: [number, number][] = [[70, 50], [80, 50], [80, 80]]; // [minMagnitudeTenths, radiusKm] (C3, PR #9)
    return {
      storedSha256: (raw) => (JSON.parse(raw) as UsgsFixture).sha256,
      run: (raw) => {
        const fx = JSON.parse(raw) as UsgsFixture;
        const catalog = loadUsgsFixture(fx);
        return {
          dataSha256: sha256Hex(fx.body),
          outcomes: asks.map(([m, r]) => resolveQuake(shop, '2012-01-01T00:00:00Z', '2013-01-01T00:00:00Z', m, r, catalog)),
        };
      },
      expected: ['triggered', 'not_triggered', 'insufficient_data'],
    };
  })(),
  ...Object.fromEntries(
    ([['era5/liberia-2017.json', 2000], ['era5/tarrazu-2024.json', 4000]] as const).map(([name, threshold]) => [name, {
      storedSha256: (raw: string) => (JSON.parse(raw) as Era5Fixture).sha256,
      run: (raw: string): Run => {
        const fx = JSON.parse(raw) as Era5Fixture;
        const series = loadEra5Fixture(fx);
        return {
          dataSha256: era5Sha256(fx.response.hourly),
          outcomes: [72, 24].map((hours) => evaluateRainRollingMax(series, hours, threshold, fx.sourceUrl)),
        };
      },
      expected: ['triggered', 'not_triggered'],
    } satisfies Case]),
  ),
};

const stored = ['wfigs', 'era5', 'usgs'].flatMap((dir) =>
  readdirSync(`${DATA}${dir}`).filter((f) => f.endsWith('.json')).map((f) => `${dir}/${f}`),
);

describe('resolver determinism (SPEC test 16)', () => {
  it('every stored fixture has a determinism case', () => {
    expect(stored.length).toBeGreaterThan(0);
    expect([...stored].sort()).toEqual(Object.keys(CASES).sort());
  });

  for (const name of stored) {
    it(`${name}: two runs give the same dataSha256 and outcome`, () => {
      const c = CASES[name];
      if (!c) throw new Error(`no determinism case for ${name}`);
      const first = c.run(readFileSync(`${DATA}${name}`, 'utf8'));
      const second = c.run(readFileSync(`${DATA}${name}`, 'utf8'));

      expect(second.dataSha256).toBe(first.dataSha256);
      expect(second.outcomes).toEqual(first.outcomes);
      // The hash is the one the fixture recorded at retrieval, and the runs reach real verdicts, not only errors.
      expect(first.dataSha256).toBe(c.storedSha256(readFileSync(`${DATA}${name}`, 'utf8')));
      expect(first.dataSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(first.outcomes.map((o) => o.status)).toEqual(c.expected);
    });
  }
});
