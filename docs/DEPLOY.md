# Deploying the test-network app (Vercel + Neon)

Parasol runs as one Next.js app (`apps/web`) with hosted Postgres (D26). Test network and test USDC only (D18).

## 1. Create the project (founder accounts)

1. In Vercel, **Add New → Project**, import `dgmorachavez/parasol`.
2. **Root Directory:** `apps/web`. Framework: Next.js. Vercel detects pnpm from `pnpm-lock.yaml` and installs the whole workspace.
3. **Build command:** leave the default. Vercel runs the `vercel-build` script, which applies the database migrations (`packages/db/scripts/migrate.ts`) and then builds.
4. **Storage → Marketplace → Neon (Postgres)**, connect it to the project for Production and Preview. This sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.

## 2. Environment variables

Set them in **Project → Settings → Environment Variables**. Values come from the `.env.local` used for the testnet runs in `docs/DEMO.md`; never commit them.

| Variable | Value | Secret |
|---|---|---|
| `ESCROW_ADAPTER` | `trustless-work` | no |
| `STELLAR_NETWORK` | `testnet` (the adapter refuses anything else) | no |
| `STELLAR_HORIZON_URL`, `STELLAR_SOROBAN_RPC_URL` | testnet URLs from `.env.example` | no |
| `TW_BASE_URL` | `https://beta.api.trustlesswork.com` | no |
| `TW_API_KEY` | Trustless Work testnet API key | **yes** |
| `USDC_ISSUER` | test USDC issuer `G…` | no |
| `ADMIN_ADDRESS` / `ADMIN_SECRET` | escrow deployer key (testnet) | secret is **yes** |
| `RESOLVER_ADDRESS` / `RESOLVER_SECRET` | resolver key (testnet) | secret is **yes** |
| `PLATFORM_ADDRESS` | platform fee receiver `G…` | no |
| `ARBITER_ADDRESS` | arbiter `G…`; the arbiter key stays in their Varial wallet, never on the server | no |
| `RESOLVER_TOKEN` | long random string; protects `/api/ops` and `/ops` | **yes** |
| `DISPUTE_WINDOW_SECONDS` | `120` for a live demo | no |
| `DEMO_CLOCK_ENABLED` | `1` to show the replay clock (see note below) | no |
| `ANTHROPIC_API_KEY` | risk brief; optional (facts-only fallback without it) | **yes** |

Buyer and backer test keys (`*_TEST_SECRET`) are for scripts only and do not go to Vercel.

## 3. Deploy and check

1. Deploy. The build log shows `Migrations applied from …/packages/db/drizzle.`
2. Open `/` and `/templates`; create a request at `/request/new`; open `/ops` with the resolver token.
3. Run the rehearsal in `docs/DEMO.md` against the public URL.

## Notes

- **Demo clock on a public link:** `/api/demo-clock` has no authentication, so any visitor can switch the shared clock while it is enabled. Turn `DEMO_CLOCK_ENABLED` on for the demo session and off afterwards (redeploy), or put the switch behind `RESOLVER_TOKEN` before leaving it on.
- `/spike` (the throwaway E0-S2 page) answers 404 in production.
- Local development is unchanged: without `DATABASE_URL` the app uses PGlite under `.local-data/`.
- Driver tests against a real server: `DATABASE_URL=<empty db> node packages/db/scripts/migrate.ts`, then `PARASOL_TEST_DATABASE_URL=<same url> corepack pnpm test packages/db/test/postgres.test.ts`.
