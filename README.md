# Parasol

**Parasol is not an insurer. It is an open risk market. No policies, no adjusters: just public data and code.**

Anyone exposed to a measurable risk lists it on Parasol; anyone with capital bids to back it; the cheapest bids win and set the price of the risk. Parasol launches with three risks: wildfire (a home in a fire zone), extreme rainfall (a coffee farm in storm season) and earthquakes (a shop in a seismic zone). Every new risk type is one more template on the same market. Every protection is fully funded on chain and pays automatically when public data shows the event happened.

- Vision: [VISION.md](VISION.md)
- Specification: [SPEC.md](SPEC.md)
- Decisions and their reasons: [docs/DECISIONS.md](docs/DECISIONS.md)
- Core engine: `packages/core`. Setup (pnpm via Corepack, D25): `corepack pnpm install`, then `corepack pnpm test`, `corepack pnpm typecheck` and `corepack pnpm dev` for the web app.

**Status:** the core engine (uniform-price auction, trigger templates, settlement rules and the escrow port) is built and tested in `packages/core`. The resolver adapters for the three templates run on recorded official data in `packages/resolver`, and application state lives in Postgres through Drizzle in `packages/db` (D26; PGlite for local development, no hosted account needed). The Trustless Work escrow flow and arbiter signing with Varial are proven on testnet (`docs/spikes/trustless-work.md`). The web app takes wildfire protection requests at `/request/new` (`POST /api/requests`); on `/requests/:id` the buyer funds the deposit escrow, backers place bids that fund their own escrows, and anyone clears the auction once it ends, with the clearing inputs, result and SHA-256 published at `/api/requests/:id/clearing` (in-memory escrow by default; the Trustless Work adapter is next). Anyone can recompute a published clearing and match its hash (`corepack pnpm recompute <url>`) or challenge an outcome during its dispute window (`POST /api/protections/:id/disputes`), and `corepack pnpm reconcile` checks every escrow movement on testnet against the rules, net of the Trustless Work fee. Parasol will run on a test network with test money until a legal opinion and a regulatory sandbox are in place in each jurisdiction (see VISION §11).

## Resolver and arbiter settings (server environment only)

- `RESOLVER_TOKEN`: bearer token for `POST /api/ops/outcomes` and `POST /api/ops/settlements`, and typed on `/ops`. With none set, every resolver call is refused.
- `DISPUTE_WINDOW_SECONDS`: dispute window after an outcome (default 259200 = 72 h; minutes on the test network). Fixed per outcome when it is posted.
- `ARBITER_ADDRESS`: the arbiter's `G…` address (a person's Varial wallet, D22); `/ops/arbiter` only signs from it.
- `ESCROW_ADAPTER`: `memory` (default) or `trustless-work`; `PARASOL_DATA_DIR`: stored fixtures (defaults to `data/`).

## Access controls (SPEC §14; off on the test network)

Each flag is off while its variable is unset, so only the L0 exposure rules (D24) apply. Code: `packages/core/src/access.ts`, `apps/web/lib/config.ts`.

- `ALLOWED_REGIONS`: `name:minLon,minLat,maxLon,maxLat;…` in decimal degrees (e.g. `CR:-86.0,8.0,-82.5,11.3`). Requests outside every region are rejected and hidden from the open list.
- `KYC_THRESHOLD`: USDC base units. A request whose limit is above it needs an L1 attestation (`exposure.attestation`); a triggered payout above it waits until the attestation is valid.
- `ATTESTATION_VERIFIERS`: comma-separated `G…` addresses of approved verifiers. An attestation is the verifier's ed25519 signature (base64) over the UTF-8 text `parasol-attestation:v1\nwallet:<G…>\ncapValue:<base units>\nexpiresAt:<unix seconds>`. Only the attestation and its hash are kept; documents stay with the verifier.

## Logs and CI

- Every state change (request, deposit, bid, clearing, outcome, settlement step, arbiter resolution) writes one JSON line with `event: "parasol.settlement"`, `step`, `protectionId` and `txHash` (`apps/web/lib/log.ts`). No addresses or personal data. `PARASOL_LOG=off` silences it; it is quiet under tests unless `PARASOL_LOG=on`.
- `.github/workflows/ci.yml` runs install (frozen lockfile), typecheck, tests and the web build on Node 22 for every pull request and every push to `m1-foundations`. It needs no secrets.

## Data credits

- Rainfall: weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0), from the Copernicus Climate Change Service (ERA5) reanalysis. Fixtures in `data/era5/` are fetched with `node scripts/fetch-fixtures.ts rain` and store their source URL, retrieval time, resolved grid cell and SHA-256. The free Open-Meteo API is for non-commercial use.
