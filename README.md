# Parasol on Solana

**An open risk market: list a measurable risk, let strangers bid to back it, and let the bids set its price.**

Parasol is not an insurer. A buyer asks for protection against an event that public data can measure (*did 72-hour rainfall at this coffee farm reach 400 mm?*); backers bid and lock their capital in escrow; the cheapest bids win and set one public price. Each protection is a market on an objective fact. Its clearing rate is the yearly price backers accept for locking their capital against that event: a market price that includes their margin and cost of capital, not a probability.

This repository is Parasol's build for the **Solana Perps & Prediction Markets hackathon**: our own Anchor escrow program on **Solana devnet**, with test USDC only. Nothing here is real money.

| | |
|---|---|
| **Live app** | https://parasol-solana.vercel.app (Solana devnet) |
| **Escrow program** | [`Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k`](https://explorer.solana.com/address/Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k?cluster=devnet) on Solana devnet |
| **Submission write-up** | [docs/SOLANA-HACKATHON.md](docs/SOLANA-HACKATHON.md) |
| **Built during the hackathon** | everything after the git tag [`hackathon-start`](https://github.com/parasol-cr/parasol-solana/compare/hackathon-start...main): `git diff hackathon-start` |

**Contents:** [**Try it in 3 minutes**](#try-it-in-3-minutes-for-judges) · [How it works on Solana](#how-it-works-on-solana) · [Evidence on devnet](#evidence-on-devnet) · [Problem](#problem) · [Insight](#insight) · [Big Idea](#big-idea) · [Run it locally](#run-it-locally) · [Repository map](#repository-map) · [Limitations](#known-limitations) · [Before the hackathon](#before-the-hackathon-stellar)

## Try it in 3 minutes (for judges)

You need only a Solana wallet on devnet. **No SOL**: Parasol pays every network fee. **No one from the team**: the other side of the market is played by clearly labelled automated participants, and every transaction is real and visible on Solana Explorer.

### 1. Wallet (1 minute)

1. Install [Phantom](https://phantom.com/download) (or Solflare) in your browser and create a wallet.
2. In Phantom: **Settings → Developer Settings → Testnet Mode: on**, and choose **Solana Devnet**.

Parasol never asks for your recovery phrase or private key; you approve each step in your wallet.

### 2. Open the demo

1. Open the live app. It opens in the **Test** view, where the demo lives (the header toggle switches to **Commercial**; below 1440 px it is in the ☰ menu).
2. Press **Connect wallet** and approve the sign-in message (it moves no funds).
3. Press **Get test funds**: 1,000 test USDC arrive in one click, with nothing to sign.
4. In **Try the demo**, choose your side:

### 3a. Try it as a buyer

1. List a rainfall protection (prefilled: a coffee farm in Tarrazú, Costa Rica; 100 USDC if 72 h rainfall reaches 400 mm) and **sign the deposit** in Phantom. That creates an escrow account on chain.
2. Two **demo backers** bid at different yearly rates, each funding its own escrow.
3. **Close the auction**: everyone accepted earns the same rate, set by the last bid needed.
4. **Simulate the weather**: *Storm* → the demo arbiter signs and **you receive the 100 USDC limit**; *Calm season* → the backers get their capital back plus the price.

### 3b. Try it as a backer

1. A **demo buyer** lists a fresh request for you (the Tarrazú farm) and funds its deposit; two demo backers bid at 4.00 % and 6.48 % a year.
2. **Place your bid** (for example 50 USDC at 5.00 %) and sign it: your capital goes to your own escrow.
3. **Close the auction**: see whether your bid got in, how much of it, and at what single rate. A bid above the clearing rate stays out and is returned.
4. **Simulate the weather**: *Calm season* → **you get your capital back plus your share of the price**; *Storm* → your capital pays the farmer.

Every step links to Solana Explorer. Demo requests, demo participants and simulated weather exist **only in the Test view**; the **Commercial** view is the product as it runs, with none of it.

## How it works on Solana

```mermaid
flowchart LR
  A[Buyer lists a request<br/>and funds a deposit escrow] --> B[Backers bid a yearly rate<br/>each bid funds its own escrow]
  B --> C[Uniform-price auction<br/>clears at one rate]
  C --> D[Resolver publishes the outcome<br/>from public data + SHA-256]
  D -->|Not triggered| G[release_to_receiver:<br/>capital back to each backer]
  D -->|Triggered| E[open_dispute, then the arbiter<br/>signs resolve: payout to the buyer]
```

**Our escrow program** ([`solana/programs/parasol_escrow`](solana/programs/parasol_escrow/src/lib.rs), Anchor, SBPF v3) holds every bid and every deposit in its own PDA, `["escrow", admin, sha256(engagementId)]`, with a token vault PDA `["vault", escrow]`. The program enforces these collateral rules on chain:

- only the receiver (the backer of a bid, the buyer of a deposit) can fund an escrow, and only with the full amount;
- a release pays only the receiver;
- a resolution pays only the receiver and the parties registered on that escrow, and must add up to the whole balance; the admin, resolver and arbiter keys can never be parties;
- Parasol's admin key registers the parties while the escrow is created or funded (for a deposit: the accepted backers and Parasol's platform fee address); the list freezes when a dispute opens, so nobody can add a recipient after that.

The chain does **not** decide who the accepted backers are (clearing runs on our server), whether the trigger fired (our resolver reads public data), or how the arbiter splits a balance among the registered parties. The [trust model](docs/SOLANA-HACKATHON.md#trust-model) lists every key and what it can do.

**Gasless for users.** Parasol's admin key is the fee payer of every transaction: buyers, backers and the arbiter sign in their wallet and need only test USDC. The server checks that each wallet-signed transaction is byte for byte the one it prepared.

**Same product, new chain.** The auction, templates, resolver and settlement rules are unchanged: [`packages/escrow-solana`](packages/escrow-solana) implements the same `EscrowPort` interface the Stellar adapter uses, with hand-written Borsh encoding.

| Part | What it does |
|---|---|
| [`solana/`](solana) | The Anchor escrow program and its IDL |
| [`packages/escrow-solana`](packages/escrow-solana) | `SolanaEscrow`: the `EscrowPort` on our program; admin fee payer; signed-transaction checks |
| [`apps/web`](apps/web) | Next.js app: pages and thin route handlers; Solana sign-in (Ed25519), Phantom/Solflare signing, Explorer links, the demo mode |
| [`packages/core`](packages/core) | Pure, deterministic rules: auction, triggers, settlement. Integer arithmetic only for money, rates and measured values |
| [`packages/db`](packages/db) | Postgres schema, migrations and repository (Drizzle) |
| [`packages/resolver`](packages/resolver) | One data adapter per template, with hashed evidence |

**Stack:** TypeScript, Next.js 16, React 19 · Anchor (Rust), `@solana/web3.js`, SPL Token · Drizzle on Postgres (PGlite locally) · Phantom, Solflare · Claude for the risk brief · Vitest, GitHub Actions, Vercel.

**Interactive demo (D36).** In the Test view, server-held demo counterparties (two demo backers, one demo buyer) and a demo arbiter act only on requests marked *demo*. Demo escrows name the demo arbiter as their arbiter; the program still pays only that escrow's parties. Simulated weather is labelled **SIMULATED** and its evidence JSON is hashed like real evidence. The human arbiter (D22) is unchanged for everything else. See [docs/DECISIONS.md](docs/DECISIONS.md) D35 and D36.

## Evidence on devnet

Checked on 7 December 2026.

- **Program deployed** at [`Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k`](https://explorer.solana.com/address/Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k?cluster=devnet) (SBPF v3; devnet now accepts only v3 for new programs).
- **End-to-end suite against the deployed program passes** ([`packages/escrow-solana/test/integration.test.ts`](packages/escrow-solana/test/integration.test.ts)): release to the backer; dispute resolved to the buyer; deposit split to backers registered before the dispute, then parties frozen; **a resolution to a stranger refused on chain**; funding by anyone but the receiver refused.
- **Both demo routes pass end to end** with a brand-new wallet holding no SOL ([`scripts/demo-e2e.ts`](scripts/demo-e2e.ts)):

| Route | What happened | Transactions |
|---|---|---|
| Buyer | Two demo bids at 4 % and 6 %; cleared at **6 %** for both; storm → the buyer received **100.000000** test USDC | deposit split [35RFoAip…](https://explorer.solana.com/tx/35RFoAipbWZgf4wffG4vChvEHndqi6g5F9vpzWAmu5MjhdRd1XSnvt3zjVbcP18QN2KVJtetexBS1vhPFtoSAcWQ?cluster=devnet) · payouts [QXsGta5g…](https://explorer.solana.com/tx/QXsGta5gqsAQGcdBg9w9yqS8mZ1MVRv5LMDARXAsQuWKZw3VRsBTXZpsd8gCypH1UVYEtmaX3h5Exi5FJx8XhMU?cluster=devnet) [5kACHF9A…](https://explorer.solana.com/tx/5kACHF9AeYTX6phJk2LTC1DhCyhqczTVTGcRaGqFs33k8JcLNV31CkQVGAkTgShCFEQqsXtsVnHMG7NubygWxiLk?cluster=devnet) |
| Backer | The visitor bid 50 at 5 %, displacing the 6.48 % demo bid; cleared at **5 %** with 40 filled; calm season → capital back plus the price | bid [ecE6E8Hy…](https://explorer.solana.com/tx/ecE6E8HykhhLMpxfra6aRiEtz2iknoUhsuQndFtLoEACDSnPaRnzeRg2k7W4kvq6c2kJxFs7cJY94SJ8hVeSgLE?cluster=devnet) · releases [3ZNc7WSa…](https://explorer.solana.com/tx/3ZNc7WSaujuTGL58egdMwLT3tV3jKJQUnhYR72XUpBzRJ3EZUv8UdDnSCVM1crKEkKigqdSEci6gF1PoXJLknGmT?cluster=devnet) [2XTjPmz4…](https://explorer.solana.com/tx/2XTjPmz48BPF9hkrKzarSkJwHsSZFE5dh1eLsE56HGwsDPUAe9XMz1qEyyiZXMWygUmWn1fHb6NEVv6J69G9MoY4?cluster=devnet) |

- **Unit tests:** `corepack pnpm test` (420+ tests, including the Solana adapter with a fake RPC).
- **Every clearing is recomputable** from its published inputs and SHA-256, in the browser at `/verify?request=<id>` or with `corepack pnpm recompute <request URL>`. The check proves the result follows from the published bids; it cannot prove no bid was left out, and the fingerprint is not stored on chain.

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
3. **The price becomes information.** Each auction publishes a local price of risk: the yearly rate its backers accepted. It is a price, not a probability. It includes the backers' margin and cost of capital, it is quoted per year whatever the term, and a few bidders can set it, so it neither estimates the chance of the event nor is guaranteed to bound it.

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
- **Parasol never holds the money or user keys.** Funds sit in escrow accounts of our own Solana program, one per bid and one per deposit, and users sign in their own wallet (Phantom or Solflare).
- **No single key can both announce a result and move the money to the buyer.** The resolver publishes; a separate arbiter key signs. **The program itself refuses to pay anyone who is not a party to that escrow.**

## The AI risk brief, with and without a key

Each request with stored public data shows a short brief for backers. **The AI informs, never decides**: it receives only a JSON of public facts and returns only text. It has no access to clearing, escrows or payouts.

| | Without `ANTHROPIC_API_KEY` | With `ANTHROPIC_API_KEY` |
|---|---|---|
| Who writes it | A deterministic template in code | Claude (`claude-opus-5-5`) |
| Label on the page | **Template** | **AI-written, numbers checked** |
| Calls to the AI | None | One per request and set of facts, cached in the server process |

With a key, the text appears only if it passes the [validator](apps/web/lib/ai/validate.ts): at most 120 words, Parasol's vocabulary, and **every number present in the facts JSON**. A refusal, timeout, cut-off answer or unknown number falls back to the template. The label always says which one you are reading. When no stored data covers the point, there is no brief.

Code: [`risk-brief.ts`](apps/web/lib/risk-brief.ts) and [`lib/ai`](apps/web/lib/ai). Set the key in `apps/web/.env.local`, never in Git.

## Run it locally

You need Node.js 22.18+, Git, and for the program the Solana CLI ≥ 4.3 with Rust (WSL on Windows).

```powershell
git clone https://github.com/parasol-cr/parasol-solana.git
```

```powershell
cd parasol-solana
```

```powershell
corepack pnpm install
```

```powershell
corepack pnpm test
```

Without any configuration `corepack pnpm dev` runs the app with an in-memory escrow and simulated wallets. To run it on Solana devnet:

1. Build and deploy the program (or use the deployed one above):
   `cd solana && cargo build-sbf --arch v3 && solana program deploy target/deploy/parasol_escrow.so -u devnet`
2. Create the keys, the test USDC mint and `apps/web/.env.local` (keys stay in `~/.parasol-solana`, outside the repo):
   `node scripts/solana-setup.ts --program <PROGRAM_ID> --write-env` (add `--arbiter`, `--platform`, `--demo <addr,…>` to use Phantom wallets).
3. `corepack pnpm dev` and open http://localhost:3000 (it opens in the **Test** view).
4. Check both demo routes against it: `SOLANA_USDC_MINT=D6XCqppxUqbKYNPiSo9ppoYRRFDqYwyiSiG28S7Xb2FB node scripts/demo-e2e.ts http://localhost:3000`.

End-to-end against the program: `SOLANA_E2E=1 SOLANA_RPC_URL=https://api.devnet.solana.com SOLANA_PROGRAM_ID=<id> SOLANA_E2E_ADMIN=~/.parasol-solana/admin.json corepack pnpm exec vitest run packages/escrow-solana`.

| Command | What it does |
|---|---|
| `corepack pnpm dev` | Run the web app locally |
| `corepack pnpm test` | All tests, once |
| `corepack pnpm typecheck` | TypeScript in every package |
| `corepack pnpm --filter web build` | Production build |
| `corepack pnpm recompute <request URL>` | Recompute a published clearing and match its hash |
| `SOLANA_USDC_MINT=D6XCqppxUqbKYNPiSo9ppoYRRFDqYwyiSiG28S7Xb2FB node scripts/demo-e2e.ts <app URL>` | Play both demo routes as a fresh judge wallet |

## Repository map

| Path | Contents |
|---|---|
| `solana/programs/parasol_escrow` | The Anchor escrow program; `solana/idl/` holds its IDL |
| `packages/escrow-solana` | The Solana `EscrowPort` adapter and its tests |
| `apps/web/app`, `apps/web/lib` | Pages, API route handlers and services; `lib/demo.ts` is the demo mode, `lib/chain.ts` the chain switch |
| `packages/core`, `db`, `resolver` | Rules, database, data adapters |
| `packages/escrow-tw` | The earlier Stellar adapter (Trustless Work), kept as the other `EscrowPort` |
| `data/` | Recorded public data with source, retrieval time and SHA-256 |
| `scripts/` | Devnet setup, demo end-to-end check, recomputation, data fetching |
| [`docs/SOLANA-HACKATHON.md`](docs/SOLANA-HACKATHON.md) | Submission write-up and video script |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Decisions, including D35 (Solana adapter) and D36 (demo mode) |

## Known limitations

- **Solana devnet and test USDC only.** The program is unaudited.
- **Parasol's admin key is a hot server key.** It pays every fee, registers escrow parties, is the mint authority of the test USDC and holds the program's upgrade authority, so whoever holds it could redeploy the program. See the [trust model](docs/SOLANA-HACKATHON.md#trust-model).
- **A person holds the arbiter key** for real requests (D22); demo requests use a server-held demo arbiter (D36). Deposit escrows learn their accepted backers from the admin key after clearing; that list freezes on chain when the dispute opens.
- **The dispute window on this deployment is 120 seconds**, so a demo settles in minutes; SPEC's default is 72 hours.
- **Clearing and outcomes run in the backend** as published, recomputable functions with hashed evidence; decentralised resolution is on the roadmap.
- **Demo mode is simulated where it says so:** demo counterparties are automated and the weather is simulated, both labelled; the escrows and transfers are real devnet transactions.
- **Two open templates**, rainfall and wildfire, reading stored public data.
- **Basis risk.** ERA5 is a grid of about 25 km and can miss a local storm.
- **Exposure is declared, not verified**, on the test network.

## Before the hackathon (Stellar)

Parasol was first built on the Stellar test network with Trustless Work escrows: the auction, templates, resolver, web app and two full replays of recorded events (Tarrazú rainfall and the Palisades fire) paid out by an arbiter on Stellar testnet. That work is everything up to the tag `hackathon-start`. For the hackathon we wrote the Solana program, the Solana adapter, the Solana mode of the app and the interactive demo; the business logic is shared through the `EscrowPort` interface.

## How the team works

- **Sources of truth:** [VISION](VISION.md), [SPEC](SPEC.md), [DECISIONS](docs/DECISIONS.md) and [PRD](docs/PRD.md). They change only with the founders' approval; newer decisions say what they supersede.
- **One ticket at a time** from [docs/BACKLOG.md](docs/BACKLOG.md), each with acceptance criteria.
- **Branch from `main`**, open a pull request against it, and merge when CI is green.
- Setup, Definition of Done and vocabulary: [CONTRIBUTING.md](CONTRIBUTING.md). Agents follow [CLAUDE.md](CLAUDE.md).

## Data credits

- Rainfall: weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0), from the Copernicus Climate Change Service (ERA5) reanalysis. Fixtures in `data/era5/` are fetched with `node scripts/fetch-fixtures.ts rain` and store their source URL, retrieval time, resolved grid cell and SHA-256. The free Open-Meteo API is for non-commercial use.
- Wildfire: WFIGS Interagency Fire Perimeters, NIFC Open Data (US government, public domain; NIFC disclaimer applies).
