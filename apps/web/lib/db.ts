// The web app's database handle. All access goes through `@parasol/db` (D26).
import path from 'node:path';
import type { Db } from '@parasol/db';

type Holder = { override?: Db; pending?: Promise<Db> };
// Kept on globalThis so dev hot reloads reuse one PGlite instance.
const holder: Holder = ((globalThis as { __parasolDb?: Holder }).__parasolDb ??= {});

/** Tests inject their own in-memory database; pass undefined to clear it. */
export function setDbForTests(db: Db | undefined): void {
  holder.override = db;
}

export function getDb(): Promise<Db> {
  if (holder.override) return Promise.resolve(holder.override);
  holder.pending ??= openDb().then(
    (db) => db,
    (e: unknown) => {
      holder.pending = undefined; // let the next request try again instead of caching the failure
      throw e;
    },
  );
  return holder.pending;
}

/**
 * Hosted Postgres when DATABASE_URL is set (D26: Neon on Vercel; migrations run at build time by
 * `vercel-build`). Otherwise local PGlite persisted under .local-data/ at the repo root (git-ignored),
 * outside apps/web so database writes do not trigger Next.js dev reloads. Each driver is imported only
 * when used, so a deployment never loads the PGlite WASM build and local development never loads `pg`.
 */
async function openDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { openPostgresDb } = await import('@parasol/db/postgres');
    return openPostgresDb(url).db;
  }
  const { openPgliteDb } = await import('@parasol/db/pglite');
  const { db } = await openPgliteDb({
    dataDir: process.env.PGLITE_DATA_DIR ?? path.resolve(process.cwd(), '../../.local-data/pglite'),
    migrationsFolder: process.env.PARASOL_MIGRATIONS_DIR ?? path.resolve(process.cwd(), '../../packages/db/drizzle'),
  });
  return db;
}
