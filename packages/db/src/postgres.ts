// Hosted Postgres (Neon on the Vercel Marketplace, D26) through node-postgres. Imported as
// `@parasol/db/postgres` so local development and tests never load `pg`.
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { Db } from './repo';
import * as schema from './schema';

export type PostgresDb = { db: Db; pool: pg.Pool };

/**
 * Connects to the database at `url` (use the pooled connection string on serverless hosts).
 * Transactions and `pg_advisory_xact_lock` (used by `withLock`) work over a pooled connection
 * because each transaction holds one client until it ends.
 */
export function openPostgresDb(url: string, opts: { max?: number } = {}): PostgresDb {
  // A serverless function serves one request at a time, so a small pool per instance is enough.
  const pool = new pg.Pool({ connectionString: url, max: opts.max ?? 3 });
  return { db: drizzle(pool, { schema }), pool };
}
