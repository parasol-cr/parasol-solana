# Demo runbook (E6-T1)

A 90-second walkthrough of Parasol on the Stellar test network, plus the preparation that makes it safe to run live. Everything shown is real: test USDC moves through Trustless Work escrows on testnet, and outcomes come from recorded official data with their hashes. It is not real money and Parasol is not an insurer (D18).

## The story in one breath

> A vacation rental in Guanacaste loses its guests when a storm cuts the road, but staff, cleaning and loan payments keep running. On Parasol, the owner lists protection against that rainfall, strangers bid to back it, the cheapest bids set one price, the money is locked in escrow before the protection starts, the operator publishes the result using public data, and an arbiter signs the testnet payout. The rental case is a guided example; the market is shown end to end on a separate historical rainfall case, a coffee farm in Tarrazú.

## Guided walkthrough (E10)

No wallet and no map needed. Read-only on https://parasol-six.vercel.app.

1. Home → **Explore a vacation rental scenario** (`/scenarios/vacation-rental`): exposure (costs keep running), the rainfall trigger (72 h ≥ 200.0 mm), basis risk, and the verified ERA5 record for Liberia, Guanacaste (213.9 mm in 72 h, October 2017).
2. Open the clearly labeled **separate historical rainfall case** (Tarrazú, `/requests/2`): the two funded bids.
3. Why both accepted portions price at 4 %: a uniform-price auction, so every filled bid earns the clearing rate (D4). Backer 2 offered 60 and filled 40; its 20 stays locked until settlement (D28): 100 filled of 120 offered.
4. `/protections/2`: requested limit, filled limit (the gross triggered limit), clearing rate, **Price set at auction** (3.989041 test USDC), and the settlement status. A transfer says **Transfer confirmed** only with the arbiter's transaction link.
5. Rainfall evidence and the published clearing evidence (`/api/requests/2/clearing`, SHA-256).

Earthquakes are retired from the public catalog; earlier earthquake records stay readable but are not linked.

## Before the demo (15 minutes earlier)

| Check | How |
|---|---|
| OneDrive sync paused (the repo lives in OneDrive) | OneDrive cloud icon → Pause syncing → 24 h |
| App running against Trustless Work testnet | `apps/web/.env.local` has `ESCROW_ADAPTER=trustless-work`, `DEMO_CLOCK_ENABLED=1`, `RESOLVER_TOKEN`, `DISPUTE_WINDOW_SECONDS=120`; run `corepack pnpm --filter web dev` |
| Test wallets funded | `node scripts/spikes/testnet-keys.ts` prints each test account's USDC (≥ 70 for buyer and each backer) |
| Arbiter ready | Chrome with Varial unlocked, **Arbiter** account selected, **Test Net** |
| Demo clock Off | Widget shows Off (real time) |
| Fallback ready | A screen recording of a full replay, and the transaction links below |

Prepare the replay up to the moment you want to show live. The safest cut: run `setup` and `clear` before the demo, then show the outcome and payout live.

```powershell
node scripts/e2e/palisades-replay.ts setup
```

```powershell
node scripts/e2e/palisades-replay.ts clear
```

## Public deployment (testnet)

The demo can run on **https://parasol-six.vercel.app** (Vercel + Neon, `ESCROW_ADAPTER=trustless-work`, deployed from `m1-foundations`). Seeded there up to clearing (22 Nov 2026):

| Request | Scenario | State |
|---|---|---|
| `/requests/2` | Tarrazú rainfall (the historical case linked from the rental scenario; `DEMO_RAIN_REPLAY_REQUEST_ID=2`) | Cleared at 4 %; outcome and payout to show live |
| `/requests/1` | Palisades wildfire | Cleared at 4 %; optional second case |

Before the demo, sign the pending `deposit_split` actions at `/ops/arbiter` (Varial, **Arbiter** account, **Test Net**). The live steps run against the public URL by setting `PARASOL_BASE_URL` in the same PowerShell window first:

```powershell
$env:PARASOL_BASE_URL = 'https://parasol-six.vercel.app'
```

```powershell
node scripts/e2e/tarrazu-replay.ts outcome
```

```powershell
node scripts/e2e/tarrazu-replay.ts settle
```

Then sign the payouts at `https://parasol-six.vercel.app/ops/arbiter` and turn the clock off with `node scripts/e2e/palisades-replay.ts off`. Any visitor can move the demo clock on the public app; outcomes and settlements still need the operator token (`RESOLVER_TOKEN`), which the scripts send. After any new merge, production must be redeployed (Vercel's production branch is still `main`). The local replay state from the 21 Nov runs is backed up in `.local-data/replay-state-local/`.

## The 90 seconds

| Time | Screen | What you do | What you say |
|---|---|---|---|
| 0:00 | `/` | Point at the heading, then **Explore a vacation rental scenario** | "Parasol is not an insurer. It's an open risk market on the Stellar test network, with test USDC. Our first buyers: owners and managers of Costa Rican vacation rentals." |
| 0:10 | `/scenarios/vacation-rental` | Show exposure, trigger, basis risk and the ERA5 record | "When a storm cuts the road, guests cancel but staff, cleaning and loan payments keep running. The protection pays if rain at the rental reaches 200 mm in 72 hours. This cell recorded 213.9 mm in October 2017. It measures rain, not bookings: that's the basis risk." |
| 0:30 | `/requests/2` (separate historical case) | Show the two funded bids and the 4 % | "Here is the market working on a separate historical case, a coffee farm in Tarrazú. Two strangers bid. It's a uniform-price auction, so both accepted portions earn 4 % a year. The second backer offered 60 and filled 40; its 20 stays locked until settlement." |
| 0:50 | `/ops` (demo clock on) | Post the outcome | "The operator publishes the result using public data: ERA5 recorded 462.4 mm over 72 hours against a 400 mm threshold, with the hash of the exact data." |
| 1:05 | `/ops/arbiter` | Settle, sign in Varial | "After the dispute window, an arbiter signs the testnet payout. No single key can both announce a result and move the money." |
| 1:20 | `/protections/2` | Show price set at auction, filled limit, Transfer confirmed with its link | "Price set at auction: 3.989041 test USDC for 100 filled. Transfer confirmed, with the transaction on Stellar. Any asset, any risk you can measure, anyone can back." |

Then turn the demo clock **Off**.

```powershell
node scripts/e2e/palisades-replay.ts off
```

## Commands for the live part

```powershell
node scripts/e2e/tarrazu-replay.ts outcome
```

```powershell
node scripts/e2e/tarrazu-replay.ts settle
```

Each arbiter action is signed one at a time at `/ops/arbiter`; the page builds the transaction when you press sign, so approve in Varial without waiting minutes.

## Evidence from the first full run (21 Nov 2026, testnet)

| Step | Result |
|---|---|
| Clearing | 4 % clearing rate, price 3.99 USDC, backer 2 partly filled (40 of 60, D28) |
| Outcome | Triggered by `2025-CALFD-000738`, data SHA-256 `cc5525aae47c8f4f40257b8469ca9dec872643be8b3eec8f4c5a172f13490082` |
| Arbiter transactions | deposit split `95469682ffaf2bf263d464d93fdff4a6e1d566e46fa01a792ed2efe0dd785327`; payouts `2e86bf50a5409547bc9ba24a169f2bed08bbea49e8e44999e029f20ba24a91b2`, `4f0273cb2797fb6f284708255e7d4df1ea1878387529a8014105a58931247b78` |
| Buyer | +105.6656 USDC (100 limit + 5.98 deposit excess, minus the 0.30 % Trustless Work fee) |

### The rainfall case and others (21 Nov 2026, testnet)

| Replay | Outcome evidence | Arbiter transactions | Buyer |
|---|---|---|---|
| Tarrazú coffee farm, rain 72 h ≥ 400.0 mm (`scripts/e2e/tarrazu-replay.ts`) | ERA5 via Open-Meteo, 462.4 mm in Nov 2024, data SHA-256 `0c0f51e0813afb9dac5c59b9f5564054f0229243e5d3601a477f8ee37535f59c` | `b85f4c74f6f1680a3bb93c7f0f166d621ba95ad9f9370e06f1c543e8d0cbf36c`, `ebcde3360006603f2ad3f456ffdf5938c0bb4fc67637df035e0e6d4529a19ff2`, `4582ee9de9770a5edee364218931ebc04909df27579bcb3a4fb09f6cbb2b381c` | +105.67 USDC |

Transactions can be opened at `https://stellar.expert/explorer/testnet/tx/<hash>`.

### Check it yourself (E5-S1, E5-S2)

Recompute any clearing from its published inputs and match its SHA-256 (exit 0 match, 1 mismatch):

```powershell
corepack pnpm recompute http://localhost:3000/requests/34
```

Reconcile every escrow movement on testnet with what the core says is owed, net of the 0.30 % Trustless Work fee (read-only; with no ids it reads the replay state files in `scripts/e2e/`; exit 1 on any mismatch):

```powershell
corepack pnpm reconcile 34 67 68
```

On 22 Nov 2026 all three replays (Palisades 34, Tarrazú 67, Nicoya 68) recomputed to MATCH and reconciled CLEAN: every deposit split, payout and partial-fill refund equals `depositSplit` / `settleShare` net of the fee.

### Disputes (E4-S4)

During the dispute window anyone can challenge an outcome with a short explanation plus a URL or a file's SHA-256: `POST /api/protections/<id>/disputes` with `{ "text", "url"?, "fileSha256"?, "from"? }` (400 once the window has closed). The challenge shows on `/protections/<id>` and settlement waits. The arbiter's decision is recorded with the resolver token: `POST /api/ops/disputes` with `{ "requestId", "decision": "outcome_stands" | "outcome_overturned" }`; the next settlement run then moves the money (an overturned outcome routes by its opposite).

## If something goes wrong

| Symptom | Fix |
|---|---|
| Page keeps reloading | OneDrive sync is running, or local data is inside `apps/web`; pause OneDrive, keep `PGLITE_DATA_DIR` outside `apps/web` |
| "time bounds expired" | The signature took too long; press sign again (a fresh transaction is built) |
| Varial says wrong network or account | Switch Varial to **Test Net** and the **Arbiter** account, reconnect |
| Trustless Work API slow or down | Switch to the recording; or run with `ESCROW_ADAPTER=memory` and show the same flow without on-chain escrows |
| Request rejected "auction must end in the future" | The demo clock is Off or set after the auction end; set it back with the widget or rerun `setup` |

## Rehearsal checklist

- [ ] Two timed rehearsals under 90 seconds
- [ ] One rehearsal from a fresh `setup`
- [ ] Recording saved
- [ ] Demo clock left Off afterwards
