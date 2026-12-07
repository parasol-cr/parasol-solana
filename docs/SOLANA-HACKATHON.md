# Parasol on Solana: Perps & Prediction Markets hackathon submission

**Let the bids price the risk.** Parasol is an open market for parametric protection. A homeowner, farmer or shop owner exposed to a weather risk lists it, anyone bids to back it, a uniform-price auction sets the price, and public data decides the payout. Each protection is a prediction market on an objective fact: *did 72 h rainfall at this farm reach 400 mm?* The clearing rate is the market's price for that event and reads as a probability.

- **Track:** main track (prediction markets, consumer app).
- **Network:** Solana devnet, test USDC only. Parasol never holds user keys or user funds.
- **Live demo:** https://parasol-solana.vercel.app (switch to **Test**, then **Try the demo**) · **Video:** _URL here_ · **Program:** [`Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k`](https://explorer.solana.com/address/Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k?cluster=devnet) (Solana devnet) · **Code:** https://github.com/parasol-cr/parasol-solana

## The problem

Insurers are leaving high-risk areas. In Costa Rica only 705 agricultural policies were written in 2025, so most farmers face storms with no cover at all, and the Palisades and Eaton fires left about $40B in insured losses as California carriers stopped writing new homes. People turned away by insurers have nowhere to go and no price for their risk. Capital that would take that risk at the right price has no way to reach them.

## What Parasol does

1. **Request.** The buyer picks a template (extreme rainfall, wildfire perimeter), sets the location, threshold, limit, term and the highest price they accept, and locks that maximum price as a deposit.
2. **Bids.** Any backer offers a slice of the limit at a yearly rate. Each bid locks its full capital in its own escrow, so every protection is fully funded before it starts.
3. **Clearing.** The cheapest bids fill the limit and everyone accepted pays or earns the same rate, set by the last bid needed (uniform-price auction). Anyone can recompute the result from its published inputs.
4. **Settlement.** The resolver reads the template's public data source (ERA5 rainfall, NIFC fire perimeters), publishes the evidence hash, and the escrows pay out: the backer gets their capital back if nothing happened, and the buyer gets the limit if the trigger fired.

## Why Solana

- **Collateral rules enforced by the chain, not by our server.** We wrote our own escrow program (`solana/programs/parasol_escrow`). On the Stellar version, the escrow service let a resolution pay any address, so our backend had to check every recipient. On Solana the program itself guarantees:
  - only the receiver (the backer of a bid, the buyer of a deposit) can fund an escrow, and only with the full amount;
  - a release pays only the receiver;
  - a resolution pays only the receiver and the parties registered on that escrow, never a Parasol key, and must add up to the whole balance;
  - the party list freezes as soon as a dispute opens, so the arbiter cannot route funds to a new address.
- **Gasless for users.** Parasol's admin key is the fee payer of every transaction. Buyers, backers and the arbiter sign in Phantom or Solflare and need only test USDC, never SOL. One click on **Get test funds** mints test USDC to the wallet, with nothing to sign.
- **Cheap and fast enough for one escrow per bid.** Each backer's share has its own escrow account (a PDA), so funds are never pooled and every position is visible on Solana Explorer.

## What we built during the hackathon

Parasol existed before the hackathon on the Stellar test network (auction, templates, resolver, web app, Trustless Work escrows). The git tag `hackathon-start` marks the last commit before the Solana work, so `git diff hackathon-start` shows exactly what was added. Everything below is new, built for this submission:

| Piece | Where |
|---|---|
| Anchor escrow program: create, fund, release, open dispute, register parties, resolve, with the on-chain checks above | `solana/programs/parasol_escrow/src/lib.rs` |
| `SolanaEscrow` adapter implementing Parasol's `EscrowPort`, with hand-written Borsh encoding (no IDL dependency), admin fee payer, and a check that each wallet-signed transaction is byte-for-byte the one prepared | `packages/escrow-solana/` |
| Unit tests for the adapter, plus an end-to-end suite that runs the program and the adapter on a live cluster, including an attempt to pay a stranger that the program must refuse | `packages/escrow-solana/test/` |
| Solana mode for the web app: base58 addresses, sign-in by Ed25519 message signature, Phantom and Solflare signing, Solana Explorer links, chain-aware copy in English and Spanish | `apps/web/lib/chain.ts`, `apps/web/components/wallet/solana-wallet.ts`, `apps/web/lib/wallet-session.ts` |
| One-click test USDC faucet (admin is the mint authority of Parasol's test USDC) | `apps/web/lib/solana-faucet.ts` |
| Devnet setup script: keys outside the repo, test USDC mint, demo wallets, env file | `scripts/solana-setup.ts` |
| **Interactive demo mode** (test view only): a judge plays buyer or backer with their own wallet against labelled demo counterparties and a demo arbiter; simulated weather; every transfer a real devnet transaction | `apps/web/lib/demo.ts`, `apps/web/app/api/demo/`, D36 |
| Demo end-to-end check: a fresh wallet with no SOL plays both routes on devnet | `scripts/demo-e2e.ts` |
| Decision records | `docs/DECISIONS.md` D35, D36 |

The auction, settlement rules, templates and resolver are unchanged: the Solana adapter plugs into the same `EscrowPort` interface the Stellar adapter uses, so the whole product runs on Solana without forking the business logic.

## Architecture

```
Browser (Phantom / Solflare)            Next.js app (route handlers)               Solana devnet
─────────────────────────────           ─────────────────────────────              ─────────────────────────
sign-in message  ───────────────▶       verify Ed25519 → session cookie
"Fund bid"       ◀── tx (admin signed)  prepareFund  ── admin = fee payer
wallet signs     ───────────────▶       submitSigned: same message? all sigs ok? ─▶ parasol_escrow::fund
                                        clearing (uniform price, recomputable)
                                        resolver reads ERA5 / NIFC, evidence hash ─▶ release_to_receiver
                                                                                    open_dispute
arbiter signs    ◀── tx (admin signed)  prepareResolve                              
                 ───────────────▶       submitSigned                             ─▶ resolve (parties only)
```

Escrow account: PDA `["escrow", admin, sha256(engagementId)]`; its token vault: PDA `["vault", escrow]`, owned by the escrow PDA. A retried create finds the escrow it already made.

## Run it

```bash
corepack pnpm install
corepack pnpm test                      # unit tests, including packages/escrow-solana
cd solana && cargo build-sbf --arch v3   # Solana CLI >= 4.3; devnet deploys only SBPF v3 (SIMD-0500)
solana program deploy target/deploy/parasol_escrow.so -u devnet
node scripts/solana-setup.ts --program <PROGRAM_ID> --write-env   # keys, test USDC mint, apps/web/.env.local
                                         # optional: --arbiter, --platform, --demo <addr,...> for Phantom wallets
corepack pnpm dev                        # http://localhost:3000, switch the view to Test
```

End-to-end against a cluster (passes on devnet against the deployed program): `SOLANA_E2E=1 SOLANA_RPC_URL=… SOLANA_PROGRAM_ID=… SOLANA_E2E_ADMIN=~/.parasol-solana/admin.json corepack pnpm vitest run packages/escrow-solana`.

## Demo script (about 3 minutes)

Recorded on the live app in the **Test** view with **Try the demo**; every transaction opens on Solana Explorer.

1. **The problem (20 s).** A coffee farmer in Tarrazú, Costa Rica, was turned away by insurers. Extreme rain wipes out the harvest.
2. **Connect (20 s).** Phantom on devnet, sign the sign-in message, **Get test funds**: 1,000 test USDC, and the wallet holds no SOL.
3. **As a buyer (60 s).** List the rainfall protection (72 h ≥ 400 mm, 100 USDC limit, up to 8 % a year) and sign the deposit; show the escrow PDA on Explorer. Two demo backers bid at 4 % and 6 %, each in its own escrow. **Close the auction**: one rate for everyone. **Simulate: storm** → the demo arbiter signs and 100 USDC land in the buyer's wallet.
4. **As a backer (50 s).** **Try as a backer**: the demo buyer lists a farm request. Bid 50 USDC at 5 %, sign. **Close**: your bid displaced the 6.48 % one and filled 40 at 5 %. **Simulate: calm season** → capital back plus the price.
5. **Why Solana (20 s).** Show the program refusing a payout to a stranger (end-to-end test), and that users never needed SOL. Switch to **Commercial**: the product as it runs, with no demo scaffolding.

## Limits we are honest about

- Devnet and test USDC only (D18); the program is unaudited.
- In v1 a person holds the arbiter key for real requests (D22); only demo requests of the test view use the server-held demo arbiter (D36). Deposit escrows learn their accepted backers from the admin key after clearing; that list freezes when the dispute opens.
- Clearing runs off chain as a published, recomputable function (D10).
