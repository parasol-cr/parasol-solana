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
} finally {
  await pool.end();
}
