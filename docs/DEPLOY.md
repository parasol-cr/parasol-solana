# Deploying the test-network app (Vercel + Neon)

Parasol runs as one Next.js app (`apps/web`) with hosted Postgres (D26). Test network and test USDC only (D18). Everyone signs in with their Stellar wallet (Varial): connecting the wallet is the login.

> **Solana build (D35).** Sections 0–5 describe the Stellar deployment. The hackathon deployment at https://parasol-solana.vercel.app runs on Solana devnet; its settings are in [Solana devnet deployment](#solana-devnet-deployment) below, and everything else (Vercel project, Neon, migrations in `vercel-build`, CI) works the same way.

## 0. Before you start

- Every change to deploy is merged into `main` (Vercel deploys it automatically).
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
| `RESOLVER_TOKEN` | long random string; operator token for `/ops` | `openssl rand -hex 24` | **yes** |
| `DISPUTE_WINDOW_SECONDS` | `120` | fixed for the demo | no |
| `DEMO_CLOCK_ENABLED` | `1` | shows the replay clock in the test view; any visitor can move it, for everyone | no |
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

## 5. Operational settings (server environment only)

### Resolver and arbiter

- `RESOLVER_TOKEN`: bearer token for `POST /api/ops/outcomes` and `POST /api/ops/settlements`, and typed on `/ops`. With none set, every resolver call is refused.
- `DISPUTE_WINDOW_SECONDS`: dispute window after an outcome (default 259200 = 72 h; minutes on the test network). Fixed per outcome when it is posted.
- `ARBITER_ADDRESS`: the arbiter's `G…` address (a person's Varial wallet, D22); `/ops/arbiter` only signs from it.
- `ESCROW_ADAPTER`: `memory` (default) or `trustless-work`; `PARASOL_DATA_DIR`: stored fixtures (defaults to `data/`).

### Access controls (SPEC §14; off on the test network)

Each flag is off while its variable is unset, so only the L0 exposure rules (D24) apply. Code: `packages/core/src/access.ts`, `apps/web/lib/config.ts`.

- `ALLOWED_REGIONS`: `name:minLon,minLat,maxLon,maxLat;…` in decimal degrees (e.g. `CR:-86.0,8.0,-82.5,11.3`). Requests outside every region are rejected and hidden from the open list.
- `KYC_THRESHOLD`: USDC base units. A request whose limit is above it needs an L1 attestation (`exposure.attestation`); a triggered payout above it waits until the attestation is valid.
- `ATTESTATION_VERIFIERS`: comma-separated `G…` addresses of approved verifiers. An attestation is the verifier's ed25519 signature (base64) over the UTF-8 text `parasol-attestation:v1\nwallet:<G…>\ncapValue:<base units>\nexpiresAt:<unix seconds>`. Only the attestation and its hash are kept; documents stay with the verifier.

### Logs and CI

- Every state change (request, deposit, bid, clearing, outcome, settlement step, arbiter resolution) writes one JSON line with `event: "parasol.settlement"`, `step`, `protectionId` and `txHash` (`apps/web/lib/log.ts`). No addresses or personal data. `PARASOL_LOG=off` silences it; it is quiet under tests unless `PARASOL_LOG=on`.
- `.github/workflows/ci.yml` runs install (frozen lockfile), typecheck, tests and the web build on Node 22 for every pull request and every push to `main`. It needs no secrets.

## Solana devnet deployment

The Vercel project `parasol-solana` builds `apps/web` from `main` of `parasol-cr/parasol-solana`; every merge to `main` deploys to production. `node scripts/solana-setup.ts --program <PROGRAM_ID> --write-env` creates the keys (in `~/.parasol-solana`, outside the repo), the test USDC mint and an env file with the values below. Copy them into Vercel; never commit them.

| Variable | Value | Secret |
|---|---|---|
| `ESCROW_ADAPTER` | `solana` | no |
| `NEXT_PUBLIC_CHAIN` | `solana` (without it the app falls back to Stellar) | no |
| `SOLANA_CLUSTER` | `devnet` | no |
| `SOLANA_RPC_URL` | a devnet RPC URL | no (yes if it carries a provider key) |
| `SOLANA_PROGRAM_ID` | `Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k` | no |
| `SOLANA_USDC_MINT` | Parasol's test USDC mint | no |
| `SOLANA_ADMIN_SECRET` | admin key: fee payer, escrow creator, test USDC mint authority and, today, the program's upgrade authority | **yes** |
| `SOLANA_RESOLVER_SECRET` | resolver key | **yes** |
| `RESOLVER_ADDRESS`, `ARBITER_ADDRESS`, `PLATFORM_ADDRESS` | public keys; the arbiter is a person's wallet (D22) | no |
| `SESSION_SECRET`, `RESOLVER_TOKEN` | random strings | **yes** |
| `ID_FLOOR` | `1000000`: request and bid ids start above it, so escrow addresses never collide with ids used on the same program from a local database | no |
| `DISPUTE_WINDOW_SECONDS` | `120` on the hackathon deployment, so the demo settles in minutes; omit it for SPEC's 72 hours | no |
| `DEMO_MODE`, `DEMO_ARBITER_SECRET`, `DEMO_BUYER_SECRET`, `DEMO_BACKER_SECRETS` | `1` and the demo keys; the demo runs only in the test view (D36) | **yes** (the secrets) |

Checks after a deploy: open the site (it starts in the Test view), then run `SOLANA_USDC_MINT=D6XCqppxUqbKYNPiSo9ppoYRRFDqYwyiSiG28S7Xb2FB node scripts/demo-e2e.ts https://parasol-solana.vercel.app`, which plays both demo routes with a fresh wallet. Keep the admin key funded with devnet SOL; the demo refuses to start when it runs low.

## Notes

- Any visitor can move the demo clock from the test view, and it moves for everyone; check it is Off before a live demo.
- Local development is unchanged: without `DATABASE_URL` the app uses PGlite under `.local-data/`; with the in-memory escrow the header offers a simulated wallet ("Act as G…") instead of Varial.
- Driver tests against a real server: `DATABASE_URL=<empty db> node packages/db/scripts/migrate.ts`, then `PARASOL_TEST_DATABASE_URL=<same url> corepack pnpm test packages/db/test/postgres.test.ts`.
