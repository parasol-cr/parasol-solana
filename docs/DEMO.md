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

Transactions can be opened at `https://stellar.expert/explorer/testnet/tx/<hash>`.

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
