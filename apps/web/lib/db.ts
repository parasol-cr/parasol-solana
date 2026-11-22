// The web app's database handle. All access goes through `@parasol/db` (D26).
import path from 'node:path';
import type { Db } from '@parasol/db';
import { openPgliteDb } from '@parasol/db/pglite';

type Holder = { override?: Db; pending?: Promise<Db> };
// Kept on globalThis so dev hot reloads reuse one PGlite instance.
const holder: Holder = ((globalThis as { __parasolDb?: Holder }).__parasolDb ??= {});

/** Tests inject their own in-memory database; pass undefined to clear it. */
export function setDbForTests(db: Db | undefined): void {
  holder.override = db;
}

export function getDb(): Promise<Db> {
  if (holder.override) return Promise.resolve(holder.override);
  // TODO(D26): use hosted Postgres from DATABASE_URL once the project has an account.
  // Until then, local dev runs on PGlite persisted under .local-data/ at the repo root (git-ignored),
  // outside apps/web so database writes do not trigger Next.js dev reloads.
  holder.pending ??= openPgliteDb({
    dataDir: process.env.PGLITE_DATA_DIR ?? path.resolve(process.cwd(), '../../.local-data/pglite'),
    migrationsFolder: process.env.PARASOL_MIGRATIONS_DIR ?? path.resolve(process.cwd(), '../../packages/db/drizzle'),
  }).then(
    (r) => r.db,
    (e: unknown) => {
      holder.pending = undefined; // let the next request try again instead of caching the failure
      throw e;
    },
  );
  return holder.pending;
}
