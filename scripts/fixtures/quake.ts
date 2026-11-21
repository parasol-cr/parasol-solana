// `quake` mode: the Nicoya reference (SPEC §10, test 10). USGS catalog, public domain.
// Events in 2012 within 50 km of (10.15, −85.45) with magnitude ≥ 6 → data/usgs/nicoya-2012.json.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { usgsQueryUrl, type UsgsFixture, type UsgsQuery } from '../../packages/resolver/src/usgs-query.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const NICOYA_2012: UsgsQuery = {
  startUtc: '2012-01-01T00:00:00Z',
  endUtc: '2013-01-01T00:00:00Z',
  latitude: 10.15,
  longitude: -85.45,
  maxRadiusKm: 50,
  minMagnitude: 6,
};

export async function fetchQuake(): Promise<void> {
  const sourceUrl = usgsQueryUrl(NICOYA_2012);
  const res = await fetch(sourceUrl, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`USGS answered ${res.status} for ${sourceUrl}`);
  const body = await res.text();
  const retrievedAtUtc = new Date().toISOString();
  const fixture: UsgsFixture = {
    source: { provider: 'USGS', dataset: 'ComCat FDSN event web service', license: 'public domain' },
    sourceUrl,
    retrievedAtUtc,
    sha256: createHash('sha256').update(body, 'utf8').digest('hex'),
    query: NICOYA_2012,
    body,
  };
  const out = resolve(ROOT, 'data/usgs/nicoya-2012.json');
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(fixture, null, 2) + '\n', 'utf8');
  console.log(`wrote ${out} (${body.length} bytes, sha256 ${fixture.sha256})`);
}
