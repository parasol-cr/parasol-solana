# Deploying the test-network app (Vercel + Neon)

Parasol runs as one Next.js app (`apps/web`) with hosted Postgres (D26). Test network and test USDC only (D18). Everyone signs in with their Stellar wallet (Varial): connecting the wallet is the login.

## 0. Before you start

- `m1-foundations` merged into `main` with the usual single squash commit (this PR included).
- The `.env.local` used for the testnet runs in `docs/DEMO.md` (Trustless Work API key, admin, resolver, platform and arbiter accounts). Without it, `node scripts/spikes/testnet-keys.ts` creates the server keys.
- Varial installed in your browser with the **arbiter** account imported, on **Test Net**.

## 1. Create the project (founder accounts)

1. In Vercel, **Add New → Project**, import `dgmorachavez/parasol`, branch `main`.
2. **Root Directory:** `apps/web`. Framework: Next.js. Vercel detects pnpm from `pnpm-lock.yaml` and installs the whole workspace.
3. **Build command:** leave the default. Vercel runs the `vercel-build` script, which applies the database migrations (`packages/db/scripts/migrate.ts`) and then builds.
4. **Storage → Marketplace → Neon (Postgres)**, connect it to the project for Production and Preview. This sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.

## 2. Environment variables

Set them in **Project → Settings → Environment Variables** before the first deploy. Never commit them.

| Variable | Value | Where it comes from | Secret |
|---|---|---|---|
| `ESCROW_ADAPTER` | `trustless-work` | fixed | no |
| `STELLAR_NETWORK` | `testnet` (the adapter refuses anything else) | fixed | no |
| `STELLAR_HORIZON_URL` | `https://horizon-testnet.stellar.org` | fixed | no |
| `STELLAR_SOROBAN_RPC_URL` | `https://soroban-testnet.stellar.org` | fixed | no |
| `TW_BASE_URL` | `https://beta.api.trustlesswork.com` | fixed | no |
| `TW_API_KEY` | Trustless Work testnet API key | backoffice.trustlesswork.com → API Keys, or `.env.local` | **yes** |
| `USDC_ISSUER` | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` | test USDC issuer | no |
| `ADMIN_ADDRESS` / `ADMIN_SECRET` | escrow deployer account | `.env.local` | secret is **yes** |
| `RESOLVER_ADDRESS` / `RESOLVER_SECRET` | resolver account | `.env.local` | secret is **yes** |
| `PLATFORM_ADDRESS` | platform fee receiver `G…` | `.env.local` | no |
| `ARBITER_ADDRESS` | arbiter `G…`; the arbiter key stays in Varial, never on the server | `.env.local` | no |
| `SESSION_SECRET` | 32+ random characters; signs wallet sessions | `openssl rand -base64 48` | **yes** |
| `RESOLVER_TOKEN` | long random string; operator token for `/ops` and the demo clock | `openssl rand -hex 24` | **yes** |
| `DISPUTE_WINDOW_SECONDS` | `120` | fixed for the demo | no |
| `DEMO_CLOCK_ENABLED` | `1` | shows the replay clock; only the operator token can move it | no |
| `ANTHROPIC_API_KEY` | risk brief; optional (template brief without it) | console.anthropic.com | **yes** |

Buyer and backer test keys (`*_TEST_SECRET`) are for scripts only and do not go to Vercel.

## 3. Deploy and check

1. Deploy. The build log shows `Migrations applied from …/packages/db/drizzle.`
2. Open the URL: the header shows **Connect wallet**. Connect with Varial (Test Net) and approve the sign-in message; the header then shows your short address.
3. Create a request at `/request/new`; open `/ops` and enter the operator token.
4. Seed the reference replays so visitors find finished protections with evidence: `PARASOL_BASE_URL=https://<your-app>.vercel.app node scripts/e2e/palisades-replay.ts setup` (then the next phases, as in `docs/DEMO.md`), and the same for `tarrazu-replay.ts` and `nicoya-replay.ts`. The arbiter signs payouts at `/ops/arbiter`.

## 4. Wallets for reviewers and testers

Getting test USDC by hand takes several steps in Stellar's tools, so hand out ready wallets:

1. `node scripts/test-wallets.ts 4` creates four test wallets, each with test XLM, the USDC trustline and test USDC, and saves them to `test-wallets.local.txt` (git-ignored).
2. Share one address and secret key per tester. They are test-network keys with no real value.
3. The tester installs Varial (Chrome Web Store, published by the Stellar Development Foundation), chooses **Import wallet**, pastes the secret key and switches the network to **Test Net**.

What a tester can do on their own:
- **Browse:** the market map, the templates, and the finished replays (Palisades, Tarrazú, Nicoya) with their escrows, evidence hashes and Stellar Expert links.
- **Buy protection:** connect the wallet, create a request at `/request/new`, fund the deposit.
- **Back a protection:** on another request, place a bid; Varial signs the escrow funding.
- Clearing, outcomes and payouts are run by the team at `/ops` (operator token) and `/ops/arbiter` (arbiter wallet). With two testers, one buys and the other backs the same request.

## Notes

- The demo clock widget asks for the operator token before it moves; visitors see the REPLAY banner but cannot change the time.
- `/spike` (the throwaway E0-S2 page) answers 404 in production.
- Local development is unchanged: without `DATABASE_URL` the app uses PGlite under `.local-data/`; with the in-memory escrow the header offers a simulated wallet ("Act as G…") instead of Varial.
- Driver tests against a real server: `DATABASE_URL=<empty db> node packages/db/scripts/migrate.ts`, then `PARASOL_TEST_DATABASE_URL=<same url> corepack pnpm test packages/db/test/postgres.test.ts`.
