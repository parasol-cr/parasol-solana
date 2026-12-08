# SOL-H10 final amendment text (for independent confirmation)

This file holds only the exact wording each founder is asked to confirm. It must not be edited after confirmation starts; any change needs a new file and new confirmations. Its SHA-256 is recorded in `SOL-H10-founder-amendments.md`.

## AM-01 — VISION.md

Replace, in the table "What Parasol delivers", row "A real price for risk":

> The clearing rate is the price of the risk, published on a public map and readable as a probability

with:

> The clearing rate is the price of the risk, published on a public map: what backers ask a year to lock their capital against it

Replace, in "How it works", step 4:

> **The price of the risk.** The clearing rate is published on a public map. For a full payout, a rate of 4% means the market prices the chance of that event this year at no more than about 4%, the same way a Polymarket price reads as a probability.

with:

> **The price of the risk.** The clearing rate is published on a public map. It is the yearly rate backers accept to lock their capital against the event. It includes their margin and cost of capital and is quoted per year whatever the term, so it is a market price of the risk, not a probability or a bound on one.

## AM-02 — SPEC.md §6

Replace:

> **Implied probability shown in the UI:** `clearingRateBps / 100` % per year, labelled "market price of this risk (upper bound on the implied annual probability; includes the backers' margin)".

with:

> **Market price shown in the UI:** `clearingRateBps / 100` % per year, labelled "market price of this risk, % a year (includes the backers' margin; not a probability)".

## AM-03 — packages/core/src/auction.ts (comment above `impliedAnnualPercent`)

Replace:

> /** UI label value: market price of the risk as % per year (upper bound on implied probability). */

with:

> /** UI label value: market price of the risk as % per year (a price, not a probability). */

## AM-04 — SPEC.md §2 and DECISIONS.md D35

Keep every existing sentence of SPEC §2, §7, §11, §13 and D35. Add after SPEC §2 a new subsection:

> ### 2.1 Solana build (D35)
>
> With `ESCROW_ADAPTER=solana` and `NEXT_PUBLIC_CHAIN=solana`, the escrow layer is Parasol's own Anchor program `parasol_escrow` on Solana devnet with Parasol's test USDC. There is no Trustless Work fee: the fee notes of §2 and §7, D23 and the fee parenthesis of acceptance test 13 do not apply. The program enforces on chain: only the receiver funds, and only the full amount; a release pays only the receiver; a resolution pays only the receiver and the registered parties and must equal the balance; the admin, resolver and arbiter keys cannot be parties; the party list freezes when a dispute opens. The admin key is a hot server key: fee payer, escrow creator, party registrar (accepted backers and the platform fee address, until the freeze), test-USDC mint authority and, until SOL-H09 is decided, the program's upgrade authority. Clearing and outcomes stay off chain (D10).
>
> The inherited Stellar fallback is retained temporarily for hackathon compatibility. The Solana repository must subsequently adopt explicit Solana configuration and fail safely when required chain configuration is missing. This remediation is deferred until after judging.

Add to D35:

> - **Note (8 Dec 2026):** the hackathon deployment sets `NEXT_PUBLIC_CHAIN=solana`; D8 remains the default when the variable is unset. SPEC §2.1 lists the Solana exceptions.

## AM-05 — DECISIONS.md D34

Keep "Both run on the Stellar test network with test USDC (D18)." Add:

> - **Note (8 Dec 2026):** in the Solana build (D35) both views run on Solana devnet with Parasol's test USDC; the demo of D36 exists only in the test view.

## AM-06 — DECISIONS.md D11 (SPEC §7 unchanged)

Keep SPEC §7 "**Dispute window:** 72 h after the outcome is posted. … On the test network the window can be shortened to minutes." Add to D11:

> - **Note (8 Dec 2026):** the Solana hackathon deployment sets `DISPUTE_WINDOW_SECONDS=120` so the demo settles in minutes; it is revisited with D35 after hackathon judging. The 120-second dispute window is strictly limited to testnet deployments using test funds. No real-money deployment may use this configuration. Any production dispute window must be explicitly approved by both founders before launch.
