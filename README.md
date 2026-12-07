# Parasol

> **Solana Perps & Prediction Markets hackathon:** this repository is Parasol's Solana build. Read [docs/SOLANA-HACKATHON.md](docs/SOLANA-HACKATHON.md) for the submission, what was built during the hackathon, and how to run it on Solana devnet. Escrow program on devnet: [`Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k`](https://explorer.solana.com/address/Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k?cluster=devnet). Parasol started on the Stellar test network before the hackathon; the tag `hackathon-start` marks the last commit made before the Solana work.

**An open risk market: list a measurable risk, let strangers bid to back it, and let the bids set its price.**

Parasol is not an insurer. A buyer asks for protection against an event that public data can measure; backers bid and lock the money in escrow; the cheapest bids win and set one public price. The operator publishes the result using public data. An arbiter signs the testnet payout.

**Live app: https://parasol-six.vercel.app** · Stellar test network and test USDC only; nothing here is real money.

![Parasol home page: Cover what matters. Let the bids price the risk.](docs/screenshots/e11/hero-1280-light.jpg)

**Two views, one app.** The **Commercial / Test** switch in the header changes what you see. The choice is yours alone and kept in a cookie.

| View | What it shows |
|---|---|
| **Commercial** (default) | The clean product: market, templates, requests and protections, with no test tooling |
| **Test** | The same product plus the test-network tape, the demo clock and REPLAY marks, test funds, operator links, and a **sample market of 22 listings** with market figures at realistic volume |

Sample listings are marked **Sample**, are numbered from 9001 and live in their own in-memory database; they never touch the real data or the Stellar network. Both views run on the Stellar testnet.

**Contents:** [**Test it yourself**](#test-it-yourself-for-judges) · [Problem](#problem) · [Insight](#insight) · [Big Idea](#big-idea) · [Execution](#execution) · [Results](#results) · [Quickstart](#quickstart) · [Walk the demo](#walk-the-demo) · [AI risk brief](#the-ai-risk-brief-with-and-without-a-key) · [Commands](#useful-commands) · [Team](#how-the-team-works) · [Repository map](#repository-map) · [Limitations](#known-limitations)

## Test it yourself (for judges)

Everything below runs on the public app, **https://parasol-six.vercel.app**. Nothing costs real money: all funds are Stellar testnet funds.

**Start here:** choose **Test** in the **Commercial / Test** switch in the header (below 1440 px it is inside the ☰ menu). **EN / ES** next to it changes the language.

### What you can do

| I want to… | Where | Wallet? |
|---|---|---|
| See a busy market | Home, Test view: map, 10 open sample auctions and the market figures | No |
| See every state of a request | [Open](https://parasol-six.vercel.app/requests/9001) · [no bids yet](https://parasol-six.vercel.app/requests/9009) · [cleared](https://parasol-six.vercel.app/requests/9011) · [unfilled](https://parasol-six.vercel.app/requests/9021) (Test view only) | No |
| See settled protections | [Paid out](https://parasol-six.vercel.app/protections/9017) · [ended without a trigger](https://parasol-six.vercel.app/protections/9019) (Test view only) | No |
| Practise a bid | **For backers** → **Practise a bid** on any sample: it says how much would be accepted, and signs nothing | No |
| Check real escrows | [Protection 1](https://parasol-six.vercel.app/protections/1) and [protection 2](https://parasol-six.vercel.app/protections/2): follow the Stellar Expert links | No |
| Verify a clearing | `corepack pnpm recompute https://parasol-six.vercel.app/requests/2` (see [Check it yourself](#check-it-yourself)) | No |
| Get test funds | [/wallet](https://parasol-six.vercel.app/wallet) → **Get test funds** | Yes |
| Request protection | **Request protection**, then sign the deposit | Yes |
| Place a real bid | An open real request → **Sign testnet bid** | Yes |
| Withdraw a bid or cancel a request | On the request page: a bid while the auction is open, a request before its first bid | Yes |
| Clear an auction | On the request page, once its auction has ended | No |
| Replay a past date | **Demo clock**, bottom right | No |

### 1. Without a wallet (3 minutes)

1. On **Home** in the Test view, read *Market at a glance* and filter the open requests by Rain or Wildfire.
2. Open a sample marked **Sample**: read the question, the basis risk, the bid book and the price against history.
3. In **Practice a bid**, enter `1000` USDC and a rate, then press **Try this bid**. Lower the rate and compare.
4. Open the [paid out](https://parasol-six.vercel.app/protections/9017) sample and follow its timeline. Samples are illustrative: their addresses and transactions are not on Stellar, so their explorer links lead nowhere. Protections 1 and 2 are the real ones.

### 2. Set up a wallet (2 minutes)

1. Install [Varial](https://chromewebstore.google.com/detail/bcacfldlkkdogcmkkibnjlakofdplcbk) (Chrome), create a wallet and choose **Test Net**.
2. Open [/wallet](https://parasol-six.vercel.app/wallet) in the Test view, press **Connect wallet** and approve the sign-in message (it moves no funds).
3. Press **Get test funds** and sign once: you get test XLM and test USDC. The USDC amount depends on the testnet exchange.

Parasol never asks for your recovery phrase, password or secret key. **Use two accounts** to try both sides: a buyer cannot back their own request. Parasol's own operator accounts cannot do either.

### 3. As a buyer

1. **Request protection** → choose the **Heavy rainfall** template (its term can start right after the auction; wildfire needs 14 days).
2. Pick a point on the map, a small payout amount (for example `10` USDC) and a maximum rate. To see it clear soon, end the auction 15 minutes from now. All times are UTC.
3. Declare the exposed asset: the payout amount cannot be above its value.
4. Submit, then **Sign testnet deposit** on the request page. Bids open once the deposit is funded.

### 4. As a backer

1. Switch to your second account, reconnect, and open the request.
2. Enter the capital to lock and the yearly rate, up to the buyer's maximum. Check what you would earn.
3. **Sign testnet bid**: your capital goes to your own escrow.
4. When the auction ends, press **Clear the auction** (anyone can). If the bids fill the request, the protection page opens with the filled amount, the single rate and the price.

### 5. What the team completes

The **result** is published by the operator and **payouts and deposit splits are signed by the arbiter**: a visitor cannot do either, by design. To see that part, use the sample paid-out protection, or the recorded testnet replays with their transactions in [docs/DEMO.md](docs/DEMO.md).

### Please note

- **The demo clock is shared.** Anyone can move it, and it moves for everyone. Turn it **Off** when you finish. It never runs ahead of real time, so it cannot end a live auction early.
- **Requests made while the clock is On** are replays of past dates.
- **If a step fails,** check that Varial is on Test Net, that the account has enough test USDC, and that you are not using the buyer's account to bid.

## Problem

When a storm cuts the road to a vacation rental in Guanacaste, guests can stop coming. Staff, cleaning and loan payments do not stop. **Our first buyers are owners and property managers of short-term rentals in Costa Rica**: people with a cash-flow gap that starts with the weather. This is our initial market hypothesis, still to be confirmed with them.

The gap is wider than rentals. Insurers have walked away from high-risk places, and people who were turned down often have nowhere left to go and no price at all for their risk:

- California's last-resort FAIR Plan covers more than 555,000 homes, over four times its book five years earlier (Arbol, Feb 2026).
- In Costa Rica, agricultural insurance covered only about 8,000 hectares in 2025 (Diario Extra).
- Capital that would take these risks at the right price has no direct way to reach the people who have them.

## Insight

**A market needs a question nobody can argue about.** "How much did the storm cost you?" needs someone to judge each loss. "Did 72-hour rainfall at this point reach 200 mm?" does not: anyone can read the public record and get the same answer.

Once the question is objective, anyone can price it, and three things follow:

1. **Bids can replace a price list.** The people with money at stake set the price, request by request.
2. **The money can be locked first.** Every bid is funded in its own escrow when it is placed, so every protection is fully collateralised before it starts.
3. **The price becomes information.** Each auction publishes a local price of risk. For a full payout, a 4 % yearly rate is an upper bound on the chance the market implies, including the backers' margin.

The honest cost is **basis risk**: the trigger measures the event, not the loss. It can fire without a lost booking, or miss a real one. Each template says so before the buyer signs.

## Big Idea

**One open market for any risk that can be measured.** A risk type is a *template*: a question, a public data source and its basis risk. New risks are new templates on the same auction, escrows and settlement rules.

| Open template | Question | Public data |
|---|---|---|
| **Extreme rainfall** (`rain.rolling_max`) | Does rain over any chosen window (for example 72 h) reach the threshold? | ERA5 via Open-Meteo |
| **Wildfire** (`wildfire.perimeter`) | Does an official fire perimeter reach the circle around the home? | NIFC / WFIGS perimeters |

What makes it different:

- **The bids set the price.** Other parametric products come with a price set by the seller or by a pool.
- **The buyer creates the market**, for their own place and threshold, capped at the declared value of what they are exposed to. Backers are open to anyone.
- **Parasol never holds the money or user keys.** Funds sit in Trustless Work escrows on Stellar, and users sign in their own wallet.
- **No single key can both announce a result and move the money to the buyer.** The resolver publishes; a person with a separate arbiter key signs.

## Execution

### How a protection flows

```mermaid
flowchart LR
  A[Buyer lists a request<br/>and funds a deposit] --> B[Backers bid a yearly rate<br/>each bid funds its escrow]
  B --> C[Uniform-price auction<br/>clears at one rate]
  C --> D[Operator publishes the result<br/>from public data + hash]
  D --> E[Dispute window]
  E -->|Triggered| F[Arbiter signs the<br/>payout to the buyer]
  E -->|Term ended, not triggered| G[Capital returns<br/>to the backers]
```

1. **Request.** The buyer picks a template, point, threshold, limit, term and highest yearly rate, declares what is exposed, and funds a deposit escrow.
2. **Bids.** Each backer offers capacity at a rate; that full capacity is locked in the backer's own escrow.
3. **Clearing.** The cheapest bids fill the limit and all earn the rate of the last bid needed. An arbiter-signed split pays the price from the deposit and returns the excess to the buyer.
4. **Outcome.** The resolver runs the template's rule on official data and publishes the value, window, source and SHA-256. Missing data means no outcome and no movement.
5. **Dispute window.** Anyone can challenge the result (72 h by default, minutes on the test network).
6. **Settlement.** Triggered: the arbiter signs the payout to the buyer. Not triggered: at term end the resolver releases the capital to the backers. A partially filled bid goes through one arbiter-signed split that also returns its unused part. **Transfer confirmed** appears only with the arbiter's transaction hash.

![Bid book: three bids filled cheapest first, with the indicative clearing rate and the unused capacity of the last bid](docs/screenshots/market-charts/bid-curve-open-desktop-light.jpg)

### Architecture

| Part | What it does |
|---|---|
| [`apps/web`](apps/web) | Next.js app: pages plus thin route handlers as the API |
| [`packages/core`](packages/core) | Pure, deterministic rules: auction, triggers, settlement, access, reconciliation. Integer arithmetic only for money, rates and measured values |
| [`packages/db`](packages/db) | Postgres schema, migrations and repository (Drizzle) |
| [`packages/escrow-tw`](packages/escrow-tw) | The escrow port on Trustless Work; refuses any network but testnet |
| [`packages/resolver`](packages/resolver) | One data adapter per template, with hashed evidence, and the facts for the risk brief |

**Stack:** TypeScript, Next.js 16, React 19, MapLibre · Drizzle on Neon Postgres (PGlite locally) · Stellar testnet, Trustless Work escrows (Soroban), test USDC · Varial wallet · Claude for the risk brief · Vitest, GitHub Actions, Vercel.

Design choices and their reasons are in [docs/DECISIONS.md](docs/DECISIONS.md); the rules are in [SPEC.md](SPEC.md).

## Results

Checked on 22 November 2026 unless another date is given.

### On the Stellar testnet

Two full replays of recorded events ran from request to arbiter-signed payout (21 Nov 2026):

| Replay | Public data | Arbiter transactions | Buyer received |
|---|---|---|---|
| **Tarrazú** coffee farm, rain ≥ 400.0 mm in 72 h | ERA5: **462.4 mm**, Nov 2024 | [1](https://stellar.expert/explorer/testnet/tx/b85f4c74f6f1680a3bb93c7f0f166d621ba95ad9f9370e06f1c543e8d0cbf36c) · [2](https://stellar.expert/explorer/testnet/tx/ebcde3360006603f2ad3f456ffdf5938c0bb4fc67637df035e0e6d4529a19ff2) · [3](https://stellar.expert/explorer/testnet/tx/4582ee9de9770a5edee364218931ebc04909df27579bcb3a4fb09f6cbb2b381c) | 105.67 test USDC |
| **Palisades** home, fire perimeter | WFIGS perimeter `2025-CALFD-000738`, Jan 2025 | [1](https://stellar.expert/explorer/testnet/tx/95469682ffaf2bf263d464d93fdff4a6e1d566e46fa01a792ed2efe0dd785327) · [2](https://stellar.expert/explorer/testnet/tx/2e86bf50a5409547bc9ba24a169f2bed08bbea49e8e44999e029f20ba24a91b2) · [3](https://stellar.expert/explorer/testnet/tx/4f0273cb2797fb6f284708255e7d4df1ea1878387529a8014105a58931247b78) | 105.67 test USDC |

Each total is the 100 limit plus the returned deposit excess, minus the 0.30 % Trustless Work fee. Data hashes and the full record are in [docs/DEMO.md](docs/DEMO.md#evidence-from-the-first-full-run-21-nov-2026-testnet).

On the **public app** the Tarrazú case ([protection 2](https://parasol-six.vercel.app/protections/2)) was cleared again at **4 % a year** with its own escrows ([backer 1](https://stellar.expert/explorer/testnet/contract/CD5AAS2IATIUEOEERYEZD3EG4VG7JFW7RJNRTTDAHT7R22I5OKPBOUID), [backer 2](https://stellar.expert/explorer/testnet/contract/CDLI6HV6B342QCTLHE7FQPFDVUKKUMGQIAUIHKPUYO43RXEJ4G5BCJAC), [deposit](https://stellar.expert/explorer/testnet/contract/CBXVY2SJL4LGDLZF7QWSWEK6GHL6T4OUOV7NKVPS6FH4C4XTUPUJPRY2)), and the arbiter signed its [deposit split](https://stellar.expert/explorer/testnet/tx/3400d9a485aba9699c014084a3ddeacbf4a63360e777856c08ca79879acebdbb). When this was written its outcome was still pending, kept for the live demo; the page shows its current state.

![Tarrazú evidence: rolling 72-hour rainfall crosses the 400 mm threshold at 462.4 mm](docs/screenshots/market-charts/evidence-tarrazu-desktop-dark.jpg)

*The bid book and evidence screenshots come from local runs with the in-memory escrow, and all screenshots predate the Commercial / Test switch.*

### Check it yourself

Every clearing publishes its inputs, result and SHA-256. Recompute one on your own machine (after the [Quickstart](#quickstart) install):

```powershell
corepack pnpm recompute https://parasol-six.vercel.app/requests/2
```

| Public request | Published clearing SHA-256 | Recomputed |
|---|---|---|
| [Palisades, 1](https://parasol-six.vercel.app/api/requests/1/clearing) | `61aa9d81f6b987ba011df0b39b5a4ca73f794f1d592ce7759da8685d23fe4e30` | MATCH |
| [Tarrazú, 2](https://parasol-six.vercel.app/api/requests/2/clearing) | `8a4b708718726eb1d09613ae9d03b8e68ce5eff5cccaafe9901ff967c07b7e2e` | MATCH |

`corepack pnpm reconcile` compares every escrow movement on testnet with what the rules owe, net of the Trustless Work fee. The recorded replays reconciled **CLEAN** ([docs/DEMO.md](docs/DEMO.md#check-it-yourself-e5-s1-e5-s2)). It reads the database of the deployment it checks, so it needs that deployment's `DATABASE_URL` or its local data.

### Engineering

- **399 tests pass** in 39 files ([CI run on commit `c0c202b`](https://github.com/parasol-cr/parasol/actions/runs/45107148345)); 5 more, in 2 files, are skipped because they need testnet keys or a live Postgres.
- **CI** runs a frozen install, lint, typecheck, tests and the web build on Node 22 for every pull request and every push to `main`, with no secrets: [see the runs](https://github.com/parasol-cr/parasol/actions/workflows/ci.yml).
- The risk brief validator is tested offline, and a 20-case evaluation runs the real model when a key is present.

## Quickstart

You need Node.js 22.18 or later and Git. pnpm comes through Corepack. No database, account or key is needed.

```powershell
git clone https://github.com/parasol-cr/parasol.git
```

```powershell
cd parasol
```

```powershell
corepack pnpm install
```

```powershell
corepack pnpm dev
```

Open http://localhost:3000. By default the app uses PGlite under `.local-data/`, an in-memory escrow and a simulated wallet ("Act as G…"). To use testnet escrows, copy [`.env.example`](.env.example) to `apps/web/.env.local`, fill it in, and follow [docs/DEPLOY.md](docs/DEPLOY.md). Never commit that file.

## Walk the demo

No wallet needed; about three minutes.

1. Open the [home page](https://parasol-six.vercel.app) in **Commercial**: market figures, price map and the two templates.
2. **Explore the vacation rental scenario** ([link](https://parasol-six.vercel.app/scenarios/vacation-rental)): a guided example with the exposure, the trigger (72 h ≥ 200.0 mm), the basis risk and the ERA5 record for Liberia, Guanacaste (213.9 mm in 72 h, October 2017).
3. Open the **separate historical rainfall case**, Tarrazú ([request 2](https://parasol-six.vercel.app/requests/2)): two funded bids and why both accepted portions earn 4 %. Backer 2 filled 40 of 60; the other 20 stays locked until settlement.
4. Open [protection 2](https://parasol-six.vercel.app/protections/2): requested and filled limit, clearing rate, **Price set at auction** (3.989041 test USDC), escrows on Stellar Expert and the settlement status.
5. Compare with the **Palisades** wildfire case ([request 1](https://parasol-six.vercel.app/requests/1)): the same market, another template.
6. Switch to **Test**: 22 sample listings in every state (open, cleared, unfilled, paid out, expired), the test-network tape and the demo clock. On samples a bid is practice only.

To try it as a buyer or backer, follow [Test it yourself](#test-it-yourself-for-judges). The 90-second live script, with the operator and arbiter steps, is in [docs/DEMO.md](docs/DEMO.md).

## The AI risk brief, with and without a key

Each request with stored public data shows a short brief for backers. **The AI informs, never decides**: it receives only a JSON of public facts and returns only text. It has no access to clearing, escrows or payouts.

| | Without `ANTHROPIC_API_KEY` | With `ANTHROPIC_API_KEY` |
|---|---|---|
| Who writes it | A deterministic template in code | Claude (`claude-opus-5-5`) |
| Label on the page | **Template** | **AI-written, numbers checked** |
| Calls to the AI | None | One per request and set of facts, cached in the server process |

With a key, the text appears only if it passes the [validator](apps/web/lib/ai/validate.ts): at most 120 words, Parasol's vocabulary, and **every number present in the facts JSON**. A refusal, timeout, cut-off answer or unknown number falls back to the template. The label always says which one you are reading. When no stored data covers the point, there is no brief.

Code: [`risk-brief.ts`](apps/web/lib/risk-brief.ts) and [`lib/ai`](apps/web/lib/ai). Set the key in `apps/web/.env.local`, never in Git.

## Useful commands

| Command | What it does |
|---|---|
| `corepack pnpm dev` | Run the web app locally |
| `corepack pnpm test` | All tests, once |
| `corepack pnpm exec vitest run --maxWorkers=2 --minWorkers=1` | The same tests on a small machine |
| `corepack pnpm typecheck` | TypeScript in every package |
| `corepack pnpm --filter web build` | Production build |
| `corepack pnpm recompute <request URL>` | Recompute a published clearing and match its hash |
| `corepack pnpm reconcile [ids]` | Check testnet escrow movements against the rules (read-only) |
| `corepack pnpm eval:brief` | Evaluate the AI brief on 20 cases (skipped without a key) |
| `node scripts/test-wallets.ts 4` | Create funded test wallets in a git-ignored file |

## How the team works

- **Sources of truth:** [VISION](VISION.md), [SPEC](SPEC.md), [DECISIONS](docs/DECISIONS.md) and [PRD](docs/PRD.md). They change only with the founders' approval; newer decisions say what they supersede.
- **One ticket at a time** from [docs/BACKLOG.md](docs/BACKLOG.md), each with acceptance criteria.
- **Branch from `main`**, open a pull request against it, and merge when CI is green.
- Setup, Definition of Done and vocabulary: [CONTRIBUTING.md](CONTRIBUTING.md). Agents follow [CLAUDE.md](CLAUDE.md).

## Repository map

| Path | Contents |
|---|---|
| `apps/web/app` | Pages and API route handlers |
| `apps/web/lib` | Application services, risk brief, sample market and view mode |
| `apps/web/components` | Interface components |
| `packages/core`, `db`, `escrow-tw`, `resolver` | See [Architecture](#architecture) |
| `data/` | Recorded public data with source, retrieval time and SHA-256 |
| `scripts/` | Data fetching, testnet replays, reconciliation and test wallets |
| [`docs/DEMO.md`](docs/DEMO.md) | Demo script and testnet evidence |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | Deployment, environment variables, access controls and logs |
| [`docs/DESIGN.md`](docs/DESIGN.md) | Design system |
| [`docs/spikes/`](docs/spikes) | What was proven before building |
| `.github/workflows/` | CI |

## Known limitations

- **Test network and test USDC only**, until each jurisdiction has a legal opinion and, where available, a regulatory sandbox.
- **A person signs by hand.** In this stage the arbiter signs each payout and deposit split in their wallet. Trustless Work does not restrict resolution recipients on chain; the service's checks and the arbiter's review enforce them.
- **Operator-run steps.** The operator publishes outcomes, and clearing runs in the backend. Both publish evidence anyone can check; decentralised resolution is on the roadmap.
- **Two open templates**, rainfall and wildfire. Outcomes currently read stored data, not a live feed.
- **Basis risk.** ERA5 is a grid of about 25 km and can miss a local storm; the rental threshold shows the mechanism, not a recommended product.
- **The demo clock is global** to a deployment: any visitor can move it, and it moves for everyone. Stellar transactions always use real time.
- **Exposure is declared, not verified**, on the test network.
- **The unused part of a partially filled bid stays locked** until settlement.
- **Thin market:** the public app has a handful of real testnet requests from test wallets. Volume in the test view is illustrative.

## Data credits

- Rainfall: weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0), from the Copernicus Climate Change Service (ERA5) reanalysis. Fixtures in `data/era5/` are fetched with `node scripts/fetch-fixtures.ts rain` and store their source URL, retrieval time, resolved grid cell and SHA-256. The free Open-Meteo API is for non-commercial use.
- Wildfire: WFIGS Interagency Fire Perimeters, NIFC Open Data (US government, public domain; NIFC disclaimer applies).
