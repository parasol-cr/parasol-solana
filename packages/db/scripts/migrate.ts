// Applies the Drizzle migrations to hosted Postgres. Runs before `next build` on Vercel (`vercel-build`
// in apps/web), so every deployment starts on the current schema. DATABASE_URL comes from the environment
// only; the direct (unpooled) URL is used when the host provides one. Self-contained so plain `node` can
// run it (no TypeScript path resolution needed).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set; nothing to migrate.');
  process.exit(1);
}
const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'drizzle');
const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  await migrate(drizzle(pool), { migrationsFolder });
  console.log(`Migrations applied from ${migrationsFolder}.`);
  // Escrow addresses derive from `deposit:<request id>` and `bid:<bid id>` under the shared admin key, so a fresh
  // hosted database must not reuse ids another database (local development) already took on the same chain.
  // ID_FLOOR, set only on the hosted deployment, starts both id sequences above it; idempotent once rows pass it.
  const floor = process.env.ID_FLOOR?.trim();
  if (floor) {
    if (!/^[1-9][0-9]*$/.test(floor)) throw new Error('ID_FLOOR must be a positive integer');
    for (const table of ['requests', 'bids']) {
      const { rows } = await pool.query(
        `SELECT setval(pg_get_serial_sequence('${table}', 'id'), $1::bigint, false) AS bumped
           WHERE (SELECT COALESCE(MAX(id), 0) FROM ${table}) < $1::bigint`,
        [floor],
      );
      console.log(rows.length ? `${table} ids start at ${floor}.` : `${table} ids already above ${floor}.`);
    }
  }
} finally {
  await pool.end();
}
