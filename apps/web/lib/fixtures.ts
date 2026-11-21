// Loads the stored source data the resolver reads (data/: exact bodies with source URL, retrieval time and
// SHA-256; D13, D25). Outcomes are computed from these files, never from a fresh query inside a request.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ResolverFixtures } from '@parasol/resolver';

let cached: ResolverFixtures | undefined;

/** The repository's data/ folder: PARASOL_DATA_DIR, or data/ found from the repo root or from apps/web. */
export function dataDir(): string {
  const candidates = [process.env.PARASOL_DATA_DIR, path.join(process.cwd(), 'data'), path.resolve(process.cwd(), '../../data')];
  for (const c of candidates) if (c && existsSync(path.join(c, 'wfigs'))) return c;
  throw new Error('data folder not found; set PARASOL_DATA_DIR');
}

function readAll<T>(dir: string): T[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as T);
}

export function loadFixtures(): ResolverFixtures {
  if (cached) return cached;
  const root = dataDir();
  cached = { wfigs: readAll(path.join(root, 'wfigs')), era5: readAll(path.join(root, 'era5')), usgs: readAll(path.join(root, 'usgs')) };
  return cached;
}
