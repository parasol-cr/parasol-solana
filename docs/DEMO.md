# Demo runbook (E6-T1)

A 90-second walkthrough of Parasol on the Stellar test network, plus the preparation that makes it safe to run live. Everything shown is real: test USDC moves through Trustless Work escrows on testnet, and outcomes come from recorded official data with their hashes. It is not real money and Parasol is not an insurer (D18).

## The story in one breath

> Insurers walked away from homes in Pacific Palisades. On Parasol, a homeowner lists the risk, strangers bid to back it, the cheapest bids set the price, the money is locked before the protection starts, and when the official fire perimeter reaches the home the payout goes out with public evidence. Same market, different risk: a coffee farm in Tarrazú and a shop in Nicoya.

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

The demo can run on **https://parasol-six.vercel.app** (Vercel + Neon, `ESCROW_ADAPTER=trustless-work`, deployed from `m1-foundations`). The three scenarios are already seeded there up to clearing (22 Nov 2026):

| Request | Scenario | State |
|---|---|---|
| `/requests/1` | Palisades wildfire | Cleared at 4 %; outcome and payout to show live |
| `/requests/2` | Tarrazú rainfall | Cleared; outcome and payout to show live |
| `/requests/3` | Nicoya earthquake | Cleared; outcome and payout to show live |

Before the demo, sign the three pending `deposit_split` actions at `/ops/arbiter` (Varial, **Arbiter** account, **Test Net**). The live steps run against the public URL by setting `PARASOL_BASE_URL` in the same PowerShell window first:

```powershell
$env:PARASOL_BASE_URL = 'https://parasol-six.vercel.app'
```

```powershell
node scripts/e2e/palisades-replay.ts outcome
```

```powershell
node scripts/e2e/palisades-replay.ts settle
```

Then sign the payouts at `https://parasol-six.vercel.app/ops/arbiter` and turn the clock off with `node scripts/e2e/palisades-replay.ts off`. The demo clock on the public app needs the operator token (`RESOLVER_TOKEN`), which the scripts send. After any new merge, production must be redeployed (Vercel's production branch is still `main`). The local replay state from the 21 Nov runs is backed up in `.local-data/replay-state-local/`.

## The 90 seconds

| Time | Screen | What you do | What you say |
|---|---|---|---|
| 0:00 | `/` (map) | Point at the banner and the map | "Parasol is not an insurer. It's an open risk market: no policies, no adjusters, just public data and code. Test network, test USDC." |
| 0:10 | `/requests/<id>` | Show the request, exposure badge, bid book | "A Palisades homeowner insurers turned away asked for 100 USDC of protection against wildfire. Only real exposure can buy: declared and capped at the home's value." |
| 0:25 | same page | Show clearing rate, price, escrow links | "Two strangers bid. The cheapest bids filled it at 4 % a year — that's the market price of this risk. Every bid locked its full capital in its own escrow on Stellar before the protection started." |
| 0:40 | Demo clock widget | Turn it to "Palisades fire (2025-01-08)" / jump to 20 Jan 2025; point at the REPLAY banner | "This is a replay of real events. The rules run on a demo clock; the money moves on the real test network." |
| 0:50 | `/ops` | Post the outcome | "The resolver reads the official NIFC fire perimeter. Triggered — fire 2025-CALFD-000738 — and here is the hash of the exact data it used. Anyone can check it." |
| 1:05 | `/ops/arbiter` | Jump the clock past the dispute window, settle, sign in Varial | "After the dispute window, a separate arbiter signs. No single key can both announce an outcome and move the money." |
| 1:20 | `/protections/<id>` | Show payouts and the buyer's balance | "The homeowner was paid in seconds, net of fees, with evidence. Same market, different risk: a coffee farm in Tarrazú hit by the November 2024 storms, a shop in Nicoya by the 2012 earthquake. Any asset, any risk you can measure, anyone can back." |

Then turn the demo clock **Off**.

```powershell
node scripts/e2e/palisades-replay.ts off
```

## Commands for the live part

```powershell
node scripts/e2e/palisades-replay.ts outcome
```

```powershell
node scripts/e2e/palisades-replay.ts settle
```

Each arbiter action is signed one at a time at `/ops/arbiter`; the page builds the transaction when you press sign, so approve in Varial without waiting minutes.

## Evidence from the first full run (21 Nov 2026, testnet)

| Step | Result |
|---|---|
| Clearing | 4 % clearing rate, price 3.99 USDC, backer 2 partly filled (40 of 60, D28) |
| Outcome | Triggered by `2025-CALFD-000738`, data SHA-256 `cc5525aae47c8f4f40257b8469ca9dec872643be8b3eec8f4c5a172f13490082` |
| Arbiter transactions | deposit split `95469682ffaf2bf263d464d93fdff4a6e1d566e46fa01a792ed2efe0dd785327`; payouts `2e86bf50a5409547bc9ba24a169f2bed08bbea49e8e44999e029f20ba24a91b2`, `4f0273cb2797fb6f284708255e7d4df1ea1878387529a8014105a58931247b78` |
| Buyer | +105.6656 USDC (100 limit + 5.98 deposit excess, minus the 0.30 % Trustless Work fee) |

### Same market, different risk (21 Nov 2026, testnet)

| Replay | Outcome evidence | Arbiter transactions | Buyer |
|---|---|---|---|
| Tarrazú coffee farm, rain 72 h ≥ 400.0 mm (`scripts/e2e/tarrazu-replay.ts`) | ERA5 via Open-Meteo, 462.4 mm in Nov 2024, data SHA-256 `0c0f51e0813afb9dac5c59b9f5564054f0229243e5d3601a477f8ee37535f59c` | `b85f4c74f6f1680a3bb93c7f0f166d621ba95ad9f9370e06f1c543e8d0cbf36c`, `ebcde3360006603f2ad3f456ffdf5938c0bb4fc67637df035e0e6d4529a19ff2`, `4582ee9de9770a5edee364218931ebc04909df27579bcb3a4fb09f6cbb2b381c` | +105.67 USDC |
| Nicoya shop, earthquake M ≥ 7.0 within 50 km (`scripts/e2e/nicoya-replay.ts`) | USGS event `usp000jrsw` (M7.6, 5 Sep 2012), data SHA-256 `f4456ad5c1b0c4fcf053b13a8c606ac289979cd1b6fabe301b8389f214fc467b` | `6eb254c2b24ae9c808b5febc32e0e2f571f6e66115f8905732b42e9370f0f6a9`, `cc2fee8e3f9371ab1dcc6a4a6a013afb4def029e4d72392a518ac5a815da07c4`, `de9317c130ea46e7e93ff28a42310f76da524db5a207496e89d0fdb6e4cdf3a8` | +105.68 USDC |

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
