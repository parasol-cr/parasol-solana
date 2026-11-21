// `wildfire` mode: the Palisades reference (SPEC §10, tests 6–7; spike docs/spikes/wfigs.md). WFIGS, public domain.
// Every wildfire discovered in the reference term whose perimeter touches a box around Pacific Palisades,
// plus the points of origin of those fires → data/wfigs/palisades-2025.json.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  WFIGS_SOURCE, perimeterFireIds, wfigsDataSha256, wfigsLocationsUrl, wfigsPerimetersUrl,
  type StoredResponse, type WfigsFixture, type WfigsQuery,
} from '../../packages/resolver/src/wfigs-query.ts';
import { sha256Hex } from '../../packages/resolver/src/hash.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Term of the reference scenario, and a box from Malibu to Santa Monica (fires outside it are not queried). */
export const PALISADES_2025: WfigsQuery = {
  startUtc: '2024-07-01T00:00:00.000Z',
  endUtc: '2025-07-01T00:00:00.000Z',
  bbox: [-118.75, 33.98, -118.4, 34.16],
};

async function get(sourceUrl: string): Promise<StoredResponse> {
  const res = await fetch(sourceUrl, { headers: { accept: 'application/geo+json, application/json' } });
  if (!res.ok) throw new Error(`WFIGS answered ${res.status} for ${sourceUrl}`);
  const body = await res.text();
  return { sourceUrl, sha256: sha256Hex(body), body };
}

export async function fetchWildfire(): Promise<void> {
  const perimeters = await get(wfigsPerimetersUrl(PALISADES_2025)); // throws below if truncated or an error body
  const ids = perimeterFireIds(perimeters.body);
  const locations = ids.length > 0 ? await get(wfigsLocationsUrl(ids)) : null;
  const retrievedAtUtc = new Date().toISOString();
  const fixture: WfigsFixture = {
    template: 'wildfire.perimeter',
    source: { ...WFIGS_SOURCE },
    query: PALISADES_2025,
    retrievedAtUtc,
    sha256: wfigsDataSha256(perimeters, locations),
    perimeters,
    locations,
  };
  const out = resolve(ROOT, 'data/wfigs/palisades-2025.json');
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(fixture, null, 2) + '\n', 'utf8');
  console.log(`wrote ${out}: ${ids.length} fires (${ids.join(', ')}), perimeters ${perimeters.body.length} bytes, sha256 ${fixture.sha256}`);
}
