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

## Data credits

- Rainfall: weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0), from the Copernicus Climate Change Service (ERA5) reanalysis. Fixtures in `data/era5/` are fetched with `node scripts/fetch-fixtures.ts rain` and store their source URL, retrieval time, resolved grid cell and SHA-256. The free Open-Meteo API is for non-commercial use.
