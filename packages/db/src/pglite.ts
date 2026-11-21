// In-process Postgres (PGlite) for local development and tests: no hosted account needed (D26).
// Imported as `@parasol/db/pglite` so the hosted-Postgres path never bundles the WASM build.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Db } from './repo';
import * as schema from './schema';

/**
 * The Drizzle migrations shipped with this package. Bundlers (Next) move this file, so the web
 * app passes its own `migrationsFolder`; this default serves tests and scripts run from source.
 * A path join, not `new URL(..., import.meta.url)`, so bundlers do not try to inline the folder.
 */
export const defaultMigrationsFolder = (): string => path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'drizzle');

export type PgliteDb = { db: Db; client: PGlite };

/**
 * Opens a PGlite database and applies the migrations.
 * `dataDir` persists to disk; omit it for an in-memory database (tests).
 */
export async function openPgliteDb(opts: { dataDir?: string; migrationsFolder?: string } = {}): Promise<PgliteDb> {
  // PGlite creates its own folder but not missing parents (e.g. a fresh apps/web/.data).
  if (opts.dataDir) mkdirSync(path.dirname(opts.dataDir), { recursive: true });
  const client = opts.dataDir ? new PGlite(opts.dataDir) : new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: opts.migrationsFolder ?? defaultMigrationsFolder() });
  return { db, client };
}
