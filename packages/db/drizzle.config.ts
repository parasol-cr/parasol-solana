// Drizzle Kit config (D26). `DATABASE_URL` comes from the environment only; never commit it.
// `drizzle-kit generate` needs no database; `drizzle-kit migrate` needs DATABASE_URL.
import { defineConfig } from 'drizzle-kit';

const url = process.env.DATABASE_URL;

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
  ...(url ? { dbCredentials: { url } } : {}),
});
