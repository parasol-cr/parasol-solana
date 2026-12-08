# SOL-H10: Founder amendment approval package

**Status: PROPOSED.** Nothing here is adopted. Each amendment takes effect only when **both** founders, Daniel and Stefhany, approve it in writing below. Preparing this package does not authorise adopting it. Prepared 8 Dec 2026 during the Solana hackathon hardening sprint (BACKLOG E15). Historical decisions are never rewritten: approved changes are added as dated notes or new decisions that say what they supersede.

Summary:

| ID | Documents and decisions | Subject |
|---|---|---|
| AM-01 | VISION | The clearing rate is a price, not a probability |
| AM-02 | SPEC §6 | The UI label for the market price |
| AM-03 | `packages/core/src/auction.ts` (code comment) | Follows AM-02 |
| AM-04 | SPEC §2, §7, §11, §13; DECISIONS D8, D23, D35 | Solana exceptions to the inherited Stellar architecture |
| AM-05 | DECISIONS D34 | The views run on Solana devnet in the Solana build |
| AM-06 | SPEC §7; DECISIONS D11 | Dispute window on the hackathon deployment |

---

## AM-01: The clearing rate is a price, not a probability

- **Affected:** VISION.md, table "What Parasol delivers" (row "A real price for risk") and "How it works" step 4.
- **Current wording:**
  - Table: "The clearing rate is the price of the risk, published on a public map and readable as a probability"
  - Step 4: "**The price of the risk.** The clearing rate is published on a public map. For a full payout, a rate of 4% means the market prices the chance of that event this year at no more than about 4%, the same way a Polymarket price reads as a probability."
- **Proposed wording:**
  - Table: "The clearing rate is the price of the risk, published on a public map: what backers ask a year to lock their capital against it"
  - Step 4: "**The price of the risk.** The clearing rate is published on a public map. It is the yearly rate backers accept to lock their capital against the event. It includes their margin and cost of capital and is quoted per year whatever the term, so it is a market price of the risk, not a probability or a bound on one."
- **Rationale:** a reverse-auction rate is not a binary-contract price. Margin, cost of capital, term length, thin bidding and mispricing all move it; a backer can also underprice. It neither estimates nor bounds the event's probability. README, the submission write-up and the in-app chart note were corrected in SOL-H02; VISION is the remaining source of the claim.
- **Implications:**
  - *Technical:* none; wording only.
  - *Economic:* removes a claim a judge or a regulator could show to be false; keeps the "price of risk" thesis.
  - *Commercial:* the pitch loses the "reads like Polymarket" shortcut; the "local price of risk" message stays. Lower risk of being read as offering forecasts.
- **Approval:** Daniel: ☐ approve ☐ reject — date: ____ · Stefhany: ☐ approve ☐ reject — date: ____

## AM-02: The UI label for the market price

- **Affected:** SPEC.md §6 (Clearing), paragraph "Implied probability shown in the UI".
- **Current wording:** "**Implied probability shown in the UI:** `clearingRateBps / 100` % per year, labelled \"market price of this risk (upper bound on the implied annual probability; includes the backers' margin)\"."
- **Proposed wording:** "**Market price shown in the UI:** `clearingRateBps / 100` % per year, labelled \"market price of this risk, % a year (includes the backers' margin; not a probability)\"."
- **Rationale:** same as AM-01; SPEC is the source the UI and the code comment follow.
- **Implications:**
  - *Technical:* the label text in the UI follows SPEC; the computed value (`impliedAnnualPercent`) does not change. Renaming the function is optional and not proposed now.
  - *Economic:* as AM-01.
  - *Commercial:* as AM-01.
- **Approval:** Daniel: ☐ approve ☐ reject — date: ____ · Stefhany: ☐ approve ☐ reject — date: ____

## AM-03: Code comment on the UI label value

- **Affected:** `packages/core/src/auction.ts`, comment above `impliedAnnualPercent`.
- **Current wording:** "/** UI label value: market price of the risk as % per year (upper bound on implied probability). */"
- **Proposed wording:** "/** UI label value: market price of the risk as % per year (a price, not a probability). */"
- **Rationale:** the comment mirrors SPEC §6; it changes only together with AM-02.
- **Implications:** technical: comment only, no behaviour change. Economic and commercial: none beyond AM-02.
- **Approval:** Daniel: ☐ approve ☐ reject — date: ____ · Stefhany: ☐ approve ☐ reject — date: ____

## AM-04: Solana exceptions to the inherited Stellar architecture

- **Affected:** SPEC.md §2 (Architecture, escrow mapping), §7 (Trustless Work fee), §11 (acceptance test 13), §13 (Security); DECISIONS D8, D23, D35.
- **Current wording (excerpts):**
  - §2: "Trustless Work on Stellar (Soroban), USDC"; "**Escrow mapping (Trustless Work API V2, single-release).** Parasol uses five keys, kept distinct as Trustless Work requires"
  - §2: "**Trustless Work fee:** its fee on each release or resolution (0.30 % per its docs) is borne by the receiving party and shown before signing (D23)."
  - §7: "**Trustless Work fee:** every release or resolution pays Trustless Work's fee out of the amount received (D23); amounts in this section are before that fee."
  - §13: "Escrows are non-custodial (Trustless Work on Stellar) … Trustless Work does not restrict resolution recipients on chain (spike E0-S1), so this check and the arbiter's review are what enforce the rule."
  - D35: "D8 (Trustless Work on Stellar) stays the default."
- **Proposed wording:** keep every sentence above, and add after §2 a subsection, and to D35 a dated note:
  - SPEC §2.1 (new): "**Solana build (D35).** With `ESCROW_ADAPTER=solana` and `NEXT_PUBLIC_CHAIN=solana`, the escrow layer is Parasol's own Anchor program `parasol_escrow` on Solana devnet with Parasol's test USDC. There is no Trustless Work fee: the fee notes of §2 and §7, D23 and the fee parenthesis of acceptance test 13 do not apply. The program enforces on chain: only the receiver funds, and only the full amount; a release pays only the receiver; a resolution pays only the receiver and the registered parties and must equal the balance; the admin, resolver and arbiter keys cannot be parties; the party list freezes when a dispute opens. The admin key is a hot server key: fee payer, escrow creator, party registrar (accepted backers and the platform fee address, until the freeze), test-USDC mint authority and, until SOL-H09 is decided, the program's upgrade authority. Clearing and outcomes stay off chain (D10)."
  - D35 note (8 Dec 2026): "The hackathon deployment sets `NEXT_PUBLIC_CHAIN=solana`; D8 remains the default when the variable is unset. SPEC §2.1 lists the Solana exceptions."
- **Rationale:** the submission runs on an architecture SPEC does not describe; SPEC §13's recipient rule is enforced differently (on chain, with a pre-dispute registration window controlled by the admin key).
- **Implications:**
  - *Technical:* documentation only; no code or configuration changes. Makes the admin key's powers, including upgrade authority, part of the specification, which SOL-H09 then addresses.
  - *Economic:* removes the 0.30 % Trustless Work fee from Solana-build figures; the protocol fee (D12) is unchanged.
  - *Commercial:* lets the team cite on-chain recipient enforcement accurately, with its limits, in the submission and to partners.
- **Approval:** Daniel: ☐ approve ☐ reject — date: ____ · Stefhany: ☐ approve ☐ reject — date: ____

## AM-05: The views run on Solana devnet in the Solana build

- **Affected:** DECISIONS D34.
- **Current wording:** "Both run on the Stellar test network with test USDC (D18)."
- **Proposed wording:** keep the sentence, and add "**Note (8 Dec 2026):** in the Solana build (D35) both views run on Solana devnet with Parasol's test USDC; the demo of D36 exists only in the test view."
- **Rationale:** D34 is accurate for the Stellar build only.
- **Implications:** technical: none. Economic: none. Commercial: avoids a judge reading a contradiction between D34 and the live app.
- **Approval:** Daniel: ☐ approve ☐ reject — date: ____ · Stefhany: ☐ approve ☐ reject — date: ____

## AM-06: Dispute window on the hackathon deployment

- **Affected:** SPEC.md §7 (dispute window); DECISIONS D11.
- **Current wording:** "**Dispute window:** 72 h after the outcome is posted. Anyone can challenge it with counter-evidence; nothing moves during the window. On the test network the window can be shortened to minutes."
- **Proposed wording:** keep the sentence, and add to D11 "**Note (8 Dec 2026):** the Solana hackathon deployment sets `DISPUTE_WINDOW_SECONDS=120` so the demo settles in minutes; it returns to 72 h, or is revisited, with D35 after judging (15 Dec 2026)."
- **Rationale:** SPEC already allows a shorter window on the test network; the note records the deployed value and when it is revisited.
- **Implications:**
  - *Technical:* none; the value is an environment variable.
  - *Economic:* a 120-second window gives little real chance to challenge an outcome; acceptable only for test money.
  - *Commercial:* honest disclosure for judges; must not carry over to any real-money deployment.
- **Approval:** Daniel: ☐ approve ☐ reject — date: ____ · Stefhany: ☐ approve ☐ reject — date: ____
