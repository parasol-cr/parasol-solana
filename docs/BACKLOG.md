# Parasol — Work breakdown

**Version:** 0.1 draft (21 Nov 2026) · **Builds on:** `SPEC.md` v5.1, `docs/DECISIONS.md` D1–D20 and D24, the existing `packages/core` (20 passing tests). Do not re-ticket what exists: `clear`, `protectionPrice`, `maxPriceDeposit`, `validateBid`, `distributePrice`, `settleShare`, `evaluateWildfire`, `evaluateRainRollingMax`, `evaluateQuake`, geo helpers, `validateRequestTerms`, `EscrowPort` and `InMemoryEscrow`.
**Milestones:** M1 is the first public testnet release; M2 follows; M3–M4 form the roadmap.
**Vocabulary:** protection, price, backer, buyer, trigger, payout. Test network and test USDC only (D18). Parasol never holds funds or user keys.

---

## Definition of Ready (every ticket)

- The user story or task states one outcome; acceptance criteria are Given / When / Then.
- SPEC section, FR or D# it implements is linked; any unknown it depends on has a finished spike.
- Dependencies are done or explicitly stubbed.
- Fits in one day for one engineer or one agent session.

## Definition of Done (every ticket)

- Acceptance criteria pass; SPEC acceptance tests named in the ticket pass.
- `pnpm test` and `pnpm typecheck` pass from the repo root.
- No secrets, keys or `.env` files committed; server keys read from environment variables only.
- No floating point in money, rates or measured values (SPEC §1 invariant 2).
- If a decision was made, it is logged in `docs/DECISIONS.md` (Decision · Why · Alternatives rejected · Trade-off · Revisit when) after founder approval.
- Docs touched by the change are updated (SPEC §11 markers, README status).

## Decisions this backlog relies on (logged in DECISIONS.md, 21 Nov 2026)

| # | Decision | Needed by | Still to confirm |
|---|---|---|---|
| D21 | Buyer deposit sits in its own Trustless Work escrow, split at clearing | E1-S3 | Multi-receiver resolution (E0-S1) |
| D22 | Separate arbiter key holds `disputeResolvers`; a person in v1 | E2-S3, E1-S5 | Role rules on testnet (E0-S1) |
| D23 | The receiving party bears the Trustless Work fee, shown before signing | E2-S2, E5-S1, SPEC test 13 | Actual fee on release and on resolution (E0-S1) |
| D25 | pnpm monorepo: `apps/web` (Next.js; route handlers are the API), `packages/core`, `packages/escrow-tw`, `packages/resolver`, `packages/db`, `scripts/`, `data/` | E0-T1 | — |
| D26 | Postgres via Drizzle (Neon on the Vercel Marketplace; PGlite in tests) | E0-T2 | Hosted account (human) |
| D27 | `EscrowPort` is two-phase for user-signed actions (`prepare*` → unsigned XDR, `confirm`) | E2-S1 | — |

---

## Epics

### [E0] Foundations and spikes

### [E0] E0-S1: Answer the Trustless Work escrow unknowns on testnet
`Type: spike   ·   Priority: P0   ·   Estimate: S (time-box 4 h)`
`Labels: area/escrow, milestone/M1`
`Depends on: none`
**User story:** As a resolver, I want to know exactly what Trustless Work allows so that our escrow mapping works the first time.
**Context:** SPEC §2 escrow mapping, D8, D9, D19, D21–D23. Docs (V2) say the dispute resolver cannot share an address with any other role, resolutions pay a `distributions` list, and releases carry a 0.30 % fee; some points are unanswered.
**Acceptance criteria (Given / When / Then):**
- Given a testnet single-release escrow with five distinct keys (admin, resolver as serviceProvider+approver+releaseSigner, arbiter as disputeResolver, platform, receiver), When it is deployed, funded and released, Then the receiver's balance change and the fees are recorded.
- Given a second funded escrow, When the resolver opens a dispute and the arbiter resolves with 3 `distributions` (one to an address that holds no role), Then we record whether it succeeds and whether the sum is gross or net of fees.
- Given a role set to a `C…` contract address, When initialize is called, Then we record accept or reject.
- Given a resolution that pays less than the balance, When submitted, Then we record whether a remainder can stay in the escrow.
**Out of scope:** writing the production adapter.
**Test plan:** manual script against testnet; results table in `docs/spikes/trustless-work.md`.
**Agent notes:** needs funded testnet accounts and a Trustless Work API key (human). Script in `scripts/spikes/tw.ts`; never commit keys. Answer format: one row per question → yes / no / value, with tx hashes.

### [E0] E0-S2: Prove wallet signing with Varial (formerly Freighter) on testnet
`Type: spike   ·   Priority: P0   ·   Estimate: S (time-box 4 h)`
`Labels: area/web, milestone/M1`
`Depends on: none`
**User story:** As a buyer, I want to connect my wallet and sign once so that I never hand my keys to Parasol.
**Context:** D8, D16, SPEC §13. Trustless Work returns unsigned XDR to be signed "exactly as returned".
**Acceptance criteria (Given / When / Then):**
- Given Varial on testnet, When a page calls connect, Then it reads the public key and network.
- Given an unsigned XDR from Trustless Work (from E0-S1), When Varial signs it and the app submits it, Then the tx hash is confirmed on testnet.
- Given a wallet without a USDC trustline, When connecting, Then we know the exact steps and how to get test USDC (Circle's faucet no longer lists Stellar; swap test XLM for USDC on the testnet DEX, as `scripts/spikes/testnet-keys.ts` does).
**Out of scope:** styling; embedded wallets.
**Test plan:** manual; findings in `docs/spikes/freighter.md`.
**Agent notes:** throwaway page under `apps/web/app/spike/`; delete after E1. Human installs Varial (Chrome extension id bcacfldlkkdogcmkkibnjlakofdplcbk); SDK `@stellar/varial-sdk`.

### [E0] E0-S3: Confirm the WFIGS data we need for the Palisades scenario
`Type: spike   ·   Priority: P0   ·   Estimate: S (time-box 3 h)`
`Labels: area/data, milestone/M1`
`Depends on: none`
**User story:** As a resolver, I want a real, reproducible fire perimeter so that the wildfire outcome is evidence, not a mock.
**Context:** SPEC §4 `wildfire.perimeter`, §10, §12; `FirePerimeter` needs id, discovered time, acres, ignition point and geometry.
**Acceptance criteria (Given / When / Then):**
- Given the WFIGS perimeter service, When queried for the January 2025 Palisades Fire, Then we have the feature id, discovery time, acres and geometry, and know whether an ignition point is published (and where, if not).
- Given the query URL, When run twice, Then the payload hash is identical, or we know what changes.
**Out of scope:** writing the adapter.
**Test plan:** manual; findings and query URLs in `docs/spikes/wfigs.md`.
**Agent notes:** public data, no key needed. Record licence (public domain) and payload size.

### [E0] E0-D1: Confirm the escrow decisions against the spike
`Type: task   ·   Priority: P0   ·   Estimate: S`
`Labels: area/compliance, milestone/M1`
`Depends on: E0-S1`
**User story:** As a backer, I want the escrow rules to match what the chain really does so that I know where my capital can go.
**Context:** D21, D22, D23 (logged 21 Nov 2026, pending testnet confirmation); SPEC §2, §5, §7.
**Acceptance criteria (Given / When / Then):**
- Given the E0-S1 results, When they match D21–D23, Then each entry's "to confirm" note is removed.
- Given a result that differs, When founders approve a change, Then the affected entry is superseded in the log format and SPEC §2, §5, §7 and test 13 are updated to match.
**Out of scope:** code.
**Test plan:** review only.
**Agent notes:** human decision; an agent may draft the text but must not merge without founder approval.

### [E0] E0-T1: Set up the monorepo and the web app shell
`Type: task   ·   Priority: P0   ·   Estimate: M`
`Labels: area/infra, milestone/M1`
`Depends on: D25`
**User story:** As a buyer, I want a web app to open so that I can start a protection.
**Context:** SPEC §2 architecture, D14, D16, D25.
**Acceptance criteria (Given / When / Then):**
- Given a fresh clone, When `pnpm install && pnpm test && pnpm typecheck` run at the root, Then the existing 20 core tests pass and every workspace type-checks.
- Given `pnpm --filter web dev`, When opened, Then a page shows the banner "TEST NETWORK — TEST USDC ONLY".
- Given `apps/web`, When it imports `@parasol/core`, Then types resolve without a build step.
**Out of scope:** any feature UI.
**Test plan:** root scripts in CI later (E9-T1).
**Agent notes:** enable pnpm with `corepack enable`; add `pnpm-workspace.yaml` (`apps/*`, `packages/*`); replace `package-lock.json` with `pnpm-lock.yaml`; add `tsconfig.base.json` (current strict options) extended by every workspace; give `packages/core` a `package.json` named `@parasol/core`; create empty `packages/escrow-tw`, `packages/resolver` and `packages/db`; set `transpilePackages` in `apps/web/next.config.ts`. Do not change any file under `packages/core/src` or `packages/core/test`.

### [E0] E0-T2: Add the request book schema and database access
`Type: task   ·   Priority: P0   ·   Estimate: M`
`Labels: area/api, milestone/M1`
`Depends on: E0-T1, D26`
**User story:** As a buyer, I want my request and its bids stored so that the auction survives a page reload.
**Context:** SPEC §3 domain model (`ProtectionRequest` incl. `exposure`, `Bid`, `Protection`, `Outcome`), D26.
**Acceptance criteria (Given / When / Then):**
- Given the schema, When migrations run, Then tables exist for requests, bids, protections, shares, escrows (with Trustless Work contract id and status) and outcomes.
- Given money and measured values, When stored, Then they are integer columns (`numeric` or `bigint`), never float.
- Given PGlite in tests, When the repository functions run, Then create/read/update round-trips pass.
**Out of scope:** API routes.
**Test plan:** unit tests for the repository in `packages/db/test/*.test.ts`.
**Agent notes:** files `packages/db/src/schema.ts`, `packages/db/src/repo.ts`, `packages/db/drizzle.config.ts`. `DATABASE_URL` from env only.

---

### [E1] Walking skeleton: one wildfire protection end to end

### [E1] E1-T1: Enforce buyer exposure rules in the core
`Type: task   ·   Priority: P0   ·   Estimate: S`
`Labels: area/core, milestone/M1`
`Depends on: none`
**User story:** As a backer, I want every request capped at the buyer's declared exposure so that I never back a bet on someone else's home.
**Context:** D24; SPEC §5, §14; SPEC tests 18–19.
**Acceptance criteria (Given / When / Then):**
- Given a request with `limit > declaredValue`, When validated, Then it throws.
- Given a wallet with an active request on the same template within 100 m, When a new request would push the combined limit above `declaredValue`, Then it throws; Given the same request from another wallet, Then it passes.
**Out of scope:** L1 attestation.
**Test plan:** unit; SPEC tests 18 and 19 implemented and their *(not yet implemented)* markers removed.
**Agent notes:** add `validateExposure(req, activeSameWallet)` in `packages/core/src/templates.ts` or a new `exposure.ts`, export from `index.ts`; use `haversineM`. Do not change existing function signatures.

### [E1] E1-S1: Create a wildfire request
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/web, milestone/M1`
`Depends on: E0-T2, E1-T1, E0-S2`
**User story:** As a buyer, I want to create a wildfire protection request for my home so that backers can bid on it.
**Context:** SPEC §5, §9 screen 2; D7, D24; PRD journey 5.1 steps 2–6.
**Acceptance criteria (Given / When / Then):**
- Given a connected wallet, When the buyer submits template `wildfire.perimeter`, a lat/lon, limit, max rate, term, auction end, exposure kind and declared value, Then `POST /api/requests` validates with `validateRequestTerms` and the exposure check and stores the request as `open`.
- Given a term that starts less than 14 days after the auction ends, When submitted, Then the API returns 400 with the rule in plain words.
- Given the form, When shown, Then the template question and basis-risk note appear before the sign button.
**Out of scope:** the buyer deposit escrow (E1-S3), map picker (E7-S1; a lat/lon input is fine).
**Test plan:** integration test for the route; SPEC test 5.
**Agent notes:** `apps/web/app/request/new/page.tsx`, `apps/web/app/api/requests/route.ts`. Values in USDC base units as `bigint` strings over JSON.

### [E1] E1-S2: Place a bid that funds its own escrow
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/escrow, milestone/M1`
`Depends on: E1-S1, E2-S1`
**User story:** As a backer, I want my bid to lock its full capacity in my own escrow so that the buyer never depends on my promise.
**Context:** SPEC §5, §9 screen 3; D5, D19; PRD journey 5.2 step 4.
**Acceptance criteria (Given / When / Then):**
- Given an open request, When the backer enters capacity and rate, Then `validateBid` runs and `POST /api/requests/:id/bids` returns unsigned XDR to create and fund one escrow for the full capacity.
- Given the backer signs in Varial, When the tx is confirmed, Then the bid is stored as funded with its escrow contract id and appears in the bid book.
- Given a rate above `maxRateBps` or a time after `auctionEnd`, When submitted, Then 400 and no XDR is returned.
**Out of scope:** withdrawal (E3-S1).
**Test plan:** integration with `InMemoryEscrow`; one manual testnet run; SPEC test 5.
**Agent notes:** `apps/web/app/requests/[id]/page.tsx`, `apps/web/app/api/requests/[id]/bids/route.ts`; use the `EscrowPort` from E2-S1, never call Trustless Work directly from the route.

### [E1] E1-S3: Clear the auction and pay the price
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/api, milestone/M1`
`Depends on: E1-S2, E0-D1, E2-S3`
**User story:** As a buyer, I want the auction to clear at one public price so that my protection starts fully funded.
**Context:** SPEC §6, §7 "At clearing"; D4, D10, D12, D19, D21; PRD journey 5.1 step 8.
**Acceptance criteria (Given / When / Then):**
- Given `now ≥ auctionEnd`, When anyone calls `POST /api/requests/:id/clear`, Then `clear()` runs and its inputs and result are published at `GET /api/requests/:id/clearing` with a SHA-256 of the canonical JSON.
- Given a cleared result, When settlement runs, Then the buyer deposit is split as D21 says (fee, price shares, excess) and unused capacity returns to its backer.
- Given `filledLimit < minFill`, When cleared, Then the request is `unfilled` and every escrow and the deposit are refunded.
**Out of scope:** the price map.
**Test plan:** integration with `InMemoryEscrow`; SPEC tests 1–4, 13.
**Agent notes:** canonical JSON = sorted keys, bigint as decimal strings. Clearing must be idempotent: a second call returns the stored result.

### [E1] E1-S4: Post a wildfire outcome with evidence
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/resolver, milestone/M1`
`Depends on: E4-S1, E1-S3`
**User story:** As a resolver, I want to post an outcome computed from the official perimeter so that anyone can check why it paid.
**Context:** SPEC §1 invariants 4–5, §3 `Outcome`, §7; D11, D13; PRD journey 5.3 steps 2–4.
**Acceptance criteria (Given / When / Then):**
- Given an active wildfire protection and the Palisades fixture, When `POST /api/ops/outcomes` runs, Then `evaluateWildfire` produces an `Outcome` with feature id, data version, retrieval time and SHA-256, stored and shown on the protection page.
- Given no data for the term, When run, Then no outcome is posted and nothing moves.
**Out of scope:** dispute submission (E4-S4).
**Test plan:** integration; SPEC tests 6, 7, 14.
**Agent notes:** route protected by a server-side resolver token from env. Dispute window configurable (`DISPUTE_WINDOW_SECONDS`, minutes on testnet).

### [E1] E1-S5: Route escrows after the dispute window
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/escrow, milestone/M1`
`Depends on: E1-S4, E2-S2, E2-S3`
**User story:** As a buyer, I want my payout to arrive once the dispute window closes so that I am paid without filing anything.
**Context:** SPEC §7; D11, D22; PRD journey 5.3 step 6.
**Acceptance criteria (Given / When / Then):**
- Given a triggered outcome and an expired window, When settlement runs, Then each accepted escrow is routed to the buyer (via dispute + arbiter resolution, D22) and the protection is `triggered`.
- Given not triggered and `now ≥ termEnd`, When settlement runs, Then each escrow is released to its backer.
- Given the window still open, When settlement runs, Then nothing moves.
**Out of scope:** reconciliation (E5-S1).
**Test plan:** integration; SPEC tests 12–14.
**Agent notes:** call `settleShare` per escrow and act only on `state: 'final'`. Arbiter signing happens in the arbiter's wallet on `/ops/arbiter`, never server-side.

### [E1] E1-S6: Show the protection with its escrows and evidence
`Type: story   ·   Priority: P1   ·   Estimate: S`
`Labels: area/web, milestone/M1`
`Depends on: E1-S3`
**User story:** As a buyer, I want one page that shows my protection's status, money and evidence so that I trust it without asking anyone.
**Context:** SPEC §9 screen 4; VISION §7; PRD G5.
**Acceptance criteria (Given / When / Then):**
- Given a protection, When `/protections/:id` opens, Then it shows status, filled limit, clearing rate, shares, each escrow with an explorer link, the outcome with source and hash, and payouts.
**Out of scope:** styling beyond readable defaults.
**Test plan:** component test; manual check.
**Agent notes:** `apps/web/app/protections/[id]/page.tsx`. Reuse the trust panel from E7-S2 later.

---

### [E2] Trustless Work escrow adapter

### [E2] E2-S1: Create and fund an escrow through Trustless Work
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/escrow, milestone/M1`
`Depends on: E0-S1, E0-S2, D27`
**User story:** As a backer, I want my escrow created and funded from my own wallet so that Parasol never touches my USDC.
**Context:** SPEC §2 escrow mapping, §13; D8, D19; D27.
**Acceptance criteria (Given / When / Then):**
- Given a `ShareEscrowSpec`, When `prepareCreate` and `prepareFund` run, Then they return unsigned XDR from Trustless Work V2 with the roles confirmed in E0-S1.
- Given a submitted tx hash, When `confirm` runs, Then the escrow state matches the chain.
- Given the same calls on `InMemoryEscrow`, Then the existing tests still pass.
**Out of scope:** release and disputes.
**Test plan:** unit with a mocked HTTP client; integration against testnet behind `TW_INTEGRATION=1`.
**Agent notes:** new `packages/escrow-tw/src/index.ts` implementing the updated `EscrowPort`; API key from env. Update `InMemoryEscrow` to the two-phase interface without changing test expectations.

### [E2] E2-S2: Release an escrow to its backer
`Type: story   ·   Priority: P0   ·   Estimate: S`
`Labels: area/escrow, milestone/M1`
`Depends on: E2-S1`
**User story:** As a backer, I want my collateral back when nothing triggered or my bid lost so that my capital is free again.
**Context:** SPEC §2, §5 (withdraw), §6 (not accepted), §7 (expiry).
**Acceptance criteria (Given / When / Then):**
- Given a funded escrow, When `releaseToBacker` runs, Then the resolver marks, approves and releases the milestone and the backer's balance increases by the amount minus the Trustless Work fee (per D23).
- Given an escrow not in `funded`, When called, Then it throws.
**Out of scope:** payouts to the buyer.
**Test plan:** unit with mock; testnet integration behind flag.
**Agent notes:** resolver key signs server-side (it is a Parasol role, not a user key).

### [E2] E2-S3: Route an escrow by dispute resolution
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/escrow, milestone/M1`
`Depends on: E2-S1, E0-D1`
**User story:** As a buyer, I want a triggered escrow routed to me with the evidence attached so that the payout is verifiable.
**Context:** SPEC §2; D11, D19, D21, D22.
**Acceptance criteria (Given / When / Then):**
- Given a funded escrow and an outcome, When `payBuyer` runs, Then the resolver opens a dispute with the evidence hash and the arbiter's unsigned resolution XDR pays `[{ buyer, amount }]`.
- Given a partial fill, When `splitRefund` runs, Then the resolution pays the unused part to the backer as E0-S1 allows.
- Given the buyer deposit escrow at clearing, When `splitDeposit` runs, Then it pays fee, price shares and excess in one resolution.
**Out of scope:** the arbiter UI (E1-S5).
**Test plan:** unit with mock; testnet integration behind flag.
**Agent notes:** never route to an address other than the escrow's buyer, backer, platform or (deposit) the accepted backers; assert this in code before preparing XDR.

---

### [E3] Request and auction lifecycle

### [E3] E3-S1: Withdraw a bid before the auction ends
`Type: story   ·   Priority: P1   ·   Estimate: S`
`Labels: area/web, milestone/M2`
`Depends on: E1-S2, E2-S2`
**User story:** As a backer, I want to withdraw my bid before the auction closes so that I am not locked in by mistake.
**Context:** SPEC §5.
**Acceptance criteria (Given / When / Then):**
- Given `now < auctionEnd`, When the backer withdraws, Then the escrow is released to them and the bid leaves the book.
- Given `now ≥ auctionEnd`, When withdraw is called, Then 400.
**Out of scope:** partial withdrawal.
**Test plan:** integration.
**Agent notes:** `DELETE /api/requests/:id/bids/:bidId`.

### [E3] E3-S2: Cancel a request before the first bid
`Type: story   ·   Priority: P2   ·   Estimate: S`
`Labels: area/web, milestone/M2`
`Depends on: E1-S3`
**User story:** As a buyer, I want to cancel a request nobody has bid on so that my deposit comes back.
**Context:** SPEC §5; D21.
**Acceptance criteria (Given / When / Then):**
- Given zero bids, When the buyer cancels, Then the request is `cancelled` and the deposit escrow is released to the buyer.
- Given at least one bid, When cancel is called, Then 400.
**Out of scope:** none.
**Test plan:** integration.
**Agent notes:** `POST /api/requests/:id/cancel`, buyer signature required.

### [E3] E3-T1: Make clearing reject invalid bids
`Type: task   ·   Priority: P1   ·   Estimate: S`
`Labels: area/core, milestone/M2`
`Depends on: founder approval of fix C1`
**User story:** As a buyer, I want clearing to refuse a bid above my maximum rate so that my price never exceeds my deposit.
**Context:** SPEC §5–6; proposed fix C1.
**Acceptance criteria (Given / When / Then):**
- Given a bid above `maxRateBps` or after `auctionEnd` in the book, When `clear` runs, Then it throws.
- Given any valid book, When cleared, Then `price ≤ maxPriceDeposit(req)`.
**Out of scope:** none.
**Test plan:** unit; new SPEC test (number assigned when approved).
**Agent notes:** add `auctionEnd` to `AuctionRequest`; update callers and tests in `packages/core`.

---

### [E4] Resolver and data adapters

### [E4] E4-S1: Build the WFIGS adapter and the Palisades fixture
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/data, milestone/M1`
`Depends on: E0-S3`
**User story:** As a resolver, I want the Palisades perimeter stored with its provenance so that the wildfire outcome is reproducible.
**Context:** SPEC §4, §10, §12; D13; proposed fix C2.
**Acceptance criteria (Given / When / Then):**
- Given the WFIGS query from E0-S3, When `scripts/fetch-fixtures.ts wildfire` runs, Then `data/wfigs/palisades-2025.json` holds the features, source URL, retrieval time and SHA-256.
- Given the adapter, When it returns fires for a term, Then it also returns the coverage interval it queried, so an empty list with incomplete coverage yields insufficient data.
- Given 6–8 synthetic points around the perimeter, When evaluated, Then inside and edge points trigger and the 2 km point does not.
**Out of scope:** live polling.
**Test plan:** unit; SPEC tests 6–7.
**Agent notes:** `packages/resolver/src/wildfire.ts`; reuse `evaluateWildfire`. Synthetic points only, no real addresses (SPEC §12).

### [E4] E4-S2: Build the ERA5 adapter and the rainfall fixtures
`Type: story   ·   Priority: P1   ·   Estimate: M`
`Labels: area/data, milestone/M2`
`Depends on: E0-T1`
**User story:** As a resolver, I want the Tarrazú and Liberia rainfall stored with provenance so that the rainfall outcomes are reproducible.
**Context:** SPEC §4 rainfall rules, §10, §11 tests 8–9; D13.
**Acceptance criteria (Given / When / Then):**
- Given Open-Meteo with `models=era5`, `timezone=GMT`, When the fetch script runs, Then fixtures store hourly tenths of mm (integers, nulls kept), URL, retrieval time and SHA-256.
- Given the Liberia fixture, When evaluated (72 h, 2,000 tenths, Oct 2017), Then observed 2,139 with window ending 2017-10-06T18:00Z.
- Given the Tarrazú fixture, When evaluated (72 h, 4,000 tenths, 2024-07-01 to 2025-06-30), Then observed 4,624.
**Out of scope:** other locations.
**Test plan:** unit; SPEC tests 8, 9, 11.
**Agent notes:** `packages/resolver/src/rain.ts`, `data/era5/*.json`. Credit Open-Meteo and Copernicus in README.

### [E4] E4-S3: Build the USGS adapter and the Nicoya fixture
`Type: story   ·   Priority: P1   ·   Estimate: S`
`Labels: area/data, milestone/M2`
`Depends on: E0-T1`
**User story:** As a resolver, I want the 2012 Nicoya earthquake from the official catalog so that the earthquake outcome is evidence.
**Context:** SPEC §4, §10, §11 test 10; fix C3 done (PR #9): magnitudes and thresholds in integer tenths.
**Acceptance criteria (Given / When / Then):**
- Given the USGS catalog query for 2012 within 50 km of (10.15, −85.45), When fetched, Then the fixture stores the event id, time, magnitude and epicentre with provenance.
- Given the fixture, When evaluated (≥ 7.0, 50 km, term 2012), Then triggered with the catalog event id as evidence.
**Out of scope:** ShakeMap.
**Test plan:** unit; SPEC test 10 switched from synthetic to fixture.
**Agent notes:** `packages/resolver/src/quake.ts`, `data/usgs/nicoya-2012.json`.

### [E4] E4-S4: Let anyone dispute an outcome
`Type: story   ·   Priority: P1   ·   Estimate: M`
`Labels: area/resolver, milestone/M2`
`Depends on: E1-S4`
**User story:** As a backer, I want to challenge a wrong outcome with evidence so that a bad data read does not cost me my capital.
**Context:** SPEC §7 dispute window; D7, D11, D22.
**Acceptance criteria (Given / When / Then):**
- Given an open window, When someone submits counter-evidence (text plus URL or file hash), Then it is stored, shown on the protection page and settlement waits for the arbiter.
- Given a closed window, When submitted, Then 400.
**Out of scope:** bonded disputes (roadmap).
**Test plan:** integration.
**Agent notes:** `POST /api/protections/:id/disputes`; files are not stored, only hashes and URLs.

### [E4] E4-T1: Prove resolver determinism
`Type: task   ·   Priority: P2   ·   Estimate: S`
`Labels: area/resolver, milestone/M2`
`Depends on: E4-S1, E4-S2, E4-S3`
**User story:** As a backer, I want two resolver runs on the same data to agree so that the outcome is a fact, not a judgement.
**Context:** SPEC §1 invariant 6; SPEC test 16.
**Acceptance criteria (Given / When / Then):**
- Given each fixture, When the resolver runs twice, Then `dataSha256` and the outcome are identical.
**Out of scope:** none.
**Test plan:** unit; SPEC test 16.
**Agent notes:** `packages/resolver/test/determinism.test.ts`.

---

### [E5] Settlement integrity

### [E5] E5-S1: Reconcile chain movements with the core
`Type: story   ·   Priority: P1   ·   Estimate: M`
`Labels: area/escrow, milestone/M2`
`Depends on: E1-S5, E0-D1`
**User story:** As a backer, I want every on-chain movement checked against the rules so that a mismatch is caught the same day.
**Context:** PRD §3 guardrails; SPEC §7; D23.
**Acceptance criteria (Given / When / Then):**
- Given settled protections, When `pnpm reconcile` runs, Then for each escrow the on-chain amounts equal `distributePrice` / `settleShare` (net of the D23 fee) and any mismatch, payout without evidence or move on missing data is reported with a non-zero exit.
**Out of scope:** alerting integrations.
**Test plan:** unit with fixtures of chain data.
**Agent notes:** `scripts/reconcile.ts`; read-only.

### [E5] E5-T1: Fuzz escrow balances against what is owed
`Type: task   ·   Priority: P2   ·   Estimate: S`
`Labels: area/core, milestone/M2`
`Depends on: none`
**User story:** As a backer, I want random auctions and outcomes to never leave money unaccounted for so that the rules hold in every case.
**Context:** SPEC test 15.
**Acceptance criteria (Given / When / Then):**
- Given 1,000 random books and outcomes, When cleared and settled with `InMemoryEscrow`, Then escrow balances always equal what remains owed and all transfers sum to deposits.
**Out of scope:** none.
**Test plan:** property test; SPEC test 15.
**Agent notes:** seeded PRNG for reproducibility; no new dependency unless approved.

### [E5] E5-S2: Publish a recompute script for clearing
`Type: story   ·   Priority: P2   ·   Estimate: S`
`Labels: area/core, milestone/M2`
`Depends on: E1-S3`
**User story:** As a backer, I want to recompute any clearing myself so that I do not have to trust Parasol's server.
**Context:** D10; PRD G3.
**Acceptance criteria (Given / When / Then):**
- Given a request id, When `npx @parasol/core recompute <url>` runs, Then it downloads the published inputs, runs `clear()` and prints match or mismatch with the published hash.
**Out of scope:** a web UI.
**Test plan:** unit.
**Agent notes:** `packages/core/bin/recompute.ts`.

---

### [E6] Reference scenarios

### [E6] E6-S1: Seed the three reference scenarios on testnet
`Type: story   ·   Priority: P1   ·   Estimate: M`
`Labels: area/infra, milestone/M2`
`Depends on: E1-S5, E4-S1, E4-S2, E4-S3`
**User story:** As a backer, I want realistic demo markets with several bidders so that I can see clearing, partial fills and unfilled requests.
**Context:** SPEC §10.
**Acceptance criteria (Given / When / Then):**
- Given `pnpm seed:testnet`, When it finishes, Then Palisades points, the Tarrazú farm and the Nicoya shop exist as requests with 4–5 test backer wallets bidding; one clears partially and one goes unfilled.
**Out of scope:** real addresses.
**Test plan:** manual run plus a smoke test that reads the API.
**Agent notes:** test wallet secrets in a local `.env.seed`, never committed.

### [E6] E6-S2: Run the rainfall protection end to end
`Type: story   ·   Priority: P1   ·   Estimate: S`
`Labels: area/resolver, milestone/M2`
`Depends on: E6-S1`
**User story:** As a buyer with a coffee farm, I want my storm protection to pay from the November 2024 rainfall so that a different risk works on the same market.
**Context:** SPEC §10; D20.
**Acceptance criteria (Given / When / Then):**
- Given the Tarrazú protection, When the resolver runs and the window closes, Then the buyer receives the filled limit and the outcome shows 462.4 mm with its window.
**Out of scope:** none.
**Test plan:** e2e on testnet; SPEC test 9.
**Agent notes:** reuse E1 flows; only the template differs.

### [E6] E6-S3: Run the earthquake protection end to end
`Type: story   ·   Priority: P1   ·   Estimate: S`
`Labels: area/resolver, milestone/M2`
`Depends on: E6-S1`
**User story:** As a shop owner, I want my earthquake protection to pay from the 2012 Nicoya event so that the third risk works too.
**Context:** SPEC §10; D20.
**Acceptance criteria (Given / When / Then):**
- Given the Nicoya protection, When the resolver runs and the window closes, Then the buyer receives the filled limit and the outcome shows the USGS event id and magnitude.
**Out of scope:** none.
**Test plan:** e2e on testnet; SPEC test 10.
**Agent notes:** reuse E1 flows.

### [E6] E6-T1: Write and rehearse the demo runbook
`Type: task   ·   Priority: P0   ·   Estimate: S`
`Labels: area/infra, milestone/M1`
`Depends on: E1-S5`
**User story:** As a resolver, I want a step-by-step demo script so that the walkthrough works live in 90 seconds.
**Context:** SPEC §10 walkthrough.
**Acceptance criteria (Given / When / Then):**
- Given `docs/DEMO.md`, When followed from a clean seed, Then the wildfire walkthrough completes, with a fallback recording if testnet is slow.
**Out of scope:** slides.
**Test plan:** two timed rehearsals.
**Agent notes:** human-led; agent can draft.

---

### [E7] Trust UX and map

### [E7] E7-S1: Show requests and clearing rates on a map
`Type: story   ·   Priority: P2   ·   Estimate: M`
`Labels: area/web, milestone/M3`
`Depends on: E1-S3`
**User story:** As a backer, I want to see open requests and cleared prices on a map so that I find risks I understand.
**Context:** SPEC §9 screen 1; D16 (MapLibre).
**Acceptance criteria (Given / When / Then):**
- Given open and cleared items, When `/` loads, Then markers show time left and best rate (open) or clearing rate (cleared), filterable by template; the request form uses the map to pick a location.
**Out of scope:** heatmaps.
**Test plan:** component test; manual.
**Agent notes:** `apps/web/components/Map.tsx`; free tile source with attribution.

### [E7] E7-S2: Add the trust panel to every screen
`Type: story   ·   Priority: P1   ·   Estimate: S`
`Labels: area/web, milestone/M3`
`Depends on: E1-S6`
**User story:** As a buyer, I want every screen to show source, evidence, escrow status, basis risk and exposure status so that I never sign blind.
**Context:** PRD G5; VISION §7; D24.
**Acceptance criteria (Given / When / Then):**
- Given any request or protection screen, When rendered, Then the panel shows data source and version, evidence hash (when present), escrow states with explorer links, basis-risk note and the exposure badge.
**Out of scope:** none.
**Test plan:** component test.
**Agent notes:** `apps/web/components/TrustPanel.tsx`.

### [E7] E7-S3: List the three templates
`Type: story   ·   Priority: P3   ·   Estimate: S`
`Labels: area/web, milestone/M3`
`Depends on: E0-T1`
**User story:** As a backer, I want to read each template's question, source and basis risk so that I know what I am backing.
**Context:** SPEC §9 screen 5; D20.
**Acceptance criteria (Given / When / Then):**
- Given `/templates`, When opened, Then the three templates show question, source, licence, basis-risk note and how many protections use each.
**Out of scope:** publishing templates.
**Test plan:** component test.
**Agent notes:** static data from `packages/core`.

### [E7] E7-T1: Pass a WCAG 2.2 AA check on the core flows
`Type: task   ·   Priority: P2   ·   Estimate: S`
`Labels: area/web, milestone/M3`
`Depends on: E7-S1, E7-S2`
**User story:** As a buyer using a keyboard or screen reader, I want to complete a request and a bid so that Parasol works for me.
**Context:** PRD §7 (to write).
**Acceptance criteria (Given / When / Then):**
- Given request, bid and protection screens, When audited, Then no AA violations in axe and every action is keyboard reachable; status never relies on colour alone.
**Out of scope:** none.
**Test plan:** axe in component tests; manual keyboard pass.
**Agent notes:** fix findings in place.

---

### [E8] Risk brief (AI)

### [E8] E8-S1: Build the facts JSON for each template
`Type: story   ·   Priority: P2   ·   Estimate: S`
`Labels: area/ai, milestone/M3`
`Depends on: E4-S1, E4-S2, E4-S3`
**User story:** As a backer, I want the public facts about a location in one place so that I can price an unfamiliar risk.
**Context:** SPEC §8; D17.
**Acceptance criteria (Given / When / Then):**
- Given a request, When `buildFacts` runs, Then wildfire returns distance to the nearest historical perimeter and fires within 5 km since 2000; rainfall returns years over threshold in the last 35 and the largest value; all templates return nearby clearing rates.
**Out of scope:** the LLM.
**Test plan:** unit on fixtures.
**Agent notes:** `packages/resolver/src/facts.ts`.

### [E8] E8-S2: Write the risk brief and validate every number
`Type: story   ·   Priority: P2   ·   Estimate: M`
`Labels: area/ai, milestone/M3`
`Depends on: E8-S1`
**User story:** As a backer, I want a short brief whose numbers are all true so that I can trust it at a glance.
**Context:** SPEC §8; D17; SPEC test 17.
**Acceptance criteria (Given / When / Then):**
- Given facts JSON, When the LLM writes the brief, Then every number in the text must exist in the JSON (comma/period and thousands separators normalised) or the deterministic template text is shown.
- Given no API key or network, When the page loads, Then the template text appears, labelled.
- Given the brief, When shown, Then it is labelled "AI-written, numbers checked" or "Template".
**Out of scope:** AI in clearing or settlement (never).
**Test plan:** unit for the validator; SPEC test 17; eval set from E8-T1.
**Agent notes:** `apps/web/lib/ai/brief.ts`, server only; key from env.

### [E8] E8-T1: Create the risk brief eval set
`Type: task   ·   Priority: P3   ·   Estimate: S`
`Labels: area/ai, milestone/M3`
`Depends on: E8-S2`
**User story:** As a backer, I want the brief tested on many cases so that a bad prompt change is caught.
**Context:** D17.
**Acceptance criteria (Given / When / Then):**
- Given 20 facts JSONs across the three templates, When the eval runs, Then ≥ 95 % pass the validator and 100 % of failures fall back to the template.
**Out of scope:** human rating.
**Test plan:** `pnpm eval:brief`.
**Agent notes:** cases in `apps/web/lib/ai/evals/`.

---

### [E9] Access controls and hardening

### [E9] E9-T1: Run typecheck and tests on every pull request
`Type: task   ·   Priority: P1   ·   Estimate: S`
`Labels: area/infra, milestone/M4`
`Depends on: E0-T1`
**User story:** As a backer, I want every change tested before merge so that the rules I rely on cannot silently break.
**Context:** D14.
**Acceptance criteria (Given / When / Then):**
- Given a pull request, When opened, Then GitHub Actions runs `pnpm install --frozen-lockfile`, `pnpm typecheck` and `pnpm test` on Node 22 and reports a check.
**Out of scope:** branch protection (repo admin sets it).
**Test plan:** open a PR and see the check.
**Agent notes:** `.github/workflows/ci.yml`.

### [E9] E9-S1: Add jurisdiction and identity thresholds behind flags
`Type: story   ·   Priority: P3   ·   Estimate: M`
`Labels: area/compliance, milestone/M4`
`Depends on: E1-S1`
**User story:** As a buyer, I want markets opened only where Parasol is cleared so that I am not exposed to an unlawful product.
**Context:** SPEC §14; D18.
**Acceptance criteria (Given / When / Then):**
- Given `allowedRegions` and `kycThreshold` config, When a request outside a region or above the threshold without attestation arrives, Then it is rejected; on testnet the flags are off except D24's L0 rules.
**Out of scope:** an identity provider integration.
**Test plan:** unit.
**Agent notes:** config in `apps/web/lib/config.ts`.

### [E9] E9-S2: Require an exposure attestation above the threshold
`Type: story   ·   Priority: P3   ·   Estimate: M`
`Labels: area/compliance, milestone/M4`
`Depends on: E9-S1`
**User story:** As a backer, I want large protections tied to verified exposure so that stacking across wallets is stopped.
**Context:** SPEC §14 L1; D24.
**Acceptance criteria (Given / When / Then):**
- Given a request above `kycThreshold`, When it lacks a valid attestation from an approved verifier, Then it is rejected; Given a payout above the threshold, When the attestation has expired, Then settlement waits.
**Out of scope:** choosing verifiers (legal).
**Test plan:** unit.
**Agent notes:** verify signature over `{ wallet, capValue, expiresAt }`; store only the attestation and its hash.

### [E9] E9-T2: Add structured logs and settlement events
`Type: task   ·   Priority: P3   ·   Estimate: S`
`Labels: area/infra, milestone/M4`
`Depends on: E1-S5`
**User story:** As a resolver, I want every request, bid, clearing, outcome and routing logged so that I can trace any protection.
**Context:** PRD §7 (to write).
**Acceptance criteria (Given / When / Then):**
- Given any state change, When it happens, Then a JSON log line with protection id, step and tx hash is emitted; no personal data.
**Out of scope:** dashboards.
**Test plan:** unit on the logger.
**Agent notes:** `apps/web/lib/log.ts`.

### [E10] Vacation rental focus (22 Nov 2026)
**Goal:** make the first use case obvious to reviewers: Costa Rican vacation rentals on the extreme-rainfall template, earthquakes out of the public catalog, and honest labels for the auction price, the transfer state and who acts.
**Source:** product brief, 22 Nov 2026. Decision-log entries are proposed separately and need approval under `CLAUDE.md`.
**Priority order for a hard cut:** E10-S1 → E10-S2 → E10-S3 → E10-S4 → E10-T1.

### [E10] E10-S1: Retire earthquakes from the public catalog
`Type: story   ·   Priority: P0   ·   Estimate: S`
`Labels: area/web, area/core, milestone/review-build`
`Depends on: none`
**User story:** As a reviewer, I want to see only the templates the demo is about so that the first use case is obvious.
**Context:** brief "Retire earthquakes from the public catalog"; changes the public scope of D20 (log entry to be approved).
**Acceptance criteria (Given / When / Then):**
- Given the home page, Templates, the new-request selector, the market filters and the demo clock presets, When a visitor opens them, Then no earthquake template or Nicoya example appears, and copy says two templates.
- Given `POST /api/requests` with `quake.magnitude_radius`, When it is sent, Then 400 with a plain message that the template is retired for new requests.
- Given an existing earthquake request or protection, When its page or settlement path is used, Then it still reads and resolves under its original terms.
- Given the home list and price map, When they load, Then earthquake requests are excluded from public discovery.
**Out of scope:** deleting legacy data, evaluator code or fixtures; a replacement template.
**Test plan:** unit on the retired-template rule; API test for the 400; existing quake request page still renders.
**Agent notes:** one `RETIRED_TEMPLATE_IDS` list next to `REQUEST_TEMPLATES` (`apps/web/lib/request-templates.ts`); keep `TEMPLATE_INFO` and badges for legacy reads.

### [E10] E10-S2: Lead with a Costa Rica vacation rental scenario
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/web, milestone/review-build`
`Depends on: E10-S1`
**User story:** As an owner or property manager of a Costa Rican vacation rental, I want to see how a rainfall protection covers the cash-flow gap when heavy rain cuts access and bookings so that I understand what Parasol is for.
**Context:** brief "Focus the demo on short-term rentals in Costa Rica". Uses the existing `rain.rolling_max` evaluator. Airbnb is only an example of a booking channel.
**Acceptance criteria (Given / When / Then):**
- Given the home page, When it loads, Then the primary CTA is **Explore a vacation rental scenario** and the heading speaks to rental owners and managers; the heading and CTA hold at 390, 820 and 1920 px.
- Given the scenario page, When a reviewer opens it without a wallet and without WebGL2, Then it explains the exposure (operating costs keep running), the rainfall trigger and its basis risk, clearly labeled as a guided example, with no invented loss, no cancellation reimbursement and no booking-platform integration or partnership implied.
- Given a public historical measurement, When it is shown, Then its source, location and observation window come from a recorded fixture; otherwise no measurement is shown.
- Given the Tarrazú replay, When it is linked, Then it is labeled as a separate historical rainfall case; its request id comes from deployment configuration, and a missing or mismatched id is handled explicitly.
**Out of scope:** a new template, a dedicated rental replay on testnet, map rework.
**Test plan:** render test for the scenario page with and without the replay id; manual check at the three widths.
**Agent notes:** `apps/web/app/scenarios/vacation-rental/`; replay id from `DEMO_RAIN_REPLAY_REQUEST_ID`.

### [E10] E10-S3: Show the auction price and the transfer state separately
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/web, milestone/review-build`
`Depends on: none`
**User story:** As a reviewer, I want to tell the price set at auction, the limit filled and whether money actually moved so that I trust what the screen says.
**Context:** brief "Show the auction price and the transfer state separately"; D4, D21, D28. Tarrazú clears at 4.00 % a year, 3.989041 test USDC for 100 test USDC filled; the protection page showed 3 USDC.
**Acceptance criteria (Given / When / Then):**
- Given the request and protection views, When cleared, Then they show requested limit, filled limit, annual clearing rate, price for the term and settlement status together.
- Given a price from clearing, When shown, Then the label is **Price set at auction** and the amount keeps up to six fractional digits.
- Given a transfer, When it has a confirmed transaction hash, Then it says **Transfer confirmed** with the link; otherwise it stays pending, and a triggered outcome alone never says paid.
- Given a partially filled bid, When shown, Then it reads offered vs filled (for example 60 offered, 40 filled) and the unused capacity as locked until settlement; the totals distinguish 100 filled from 120 offered.
**Out of scope:** changing bid, escrow or settlement rules; a receipt service.
**Test plan:** component tests for price precision, the pending state and the partial fill.
**Agent notes:** `ProtectionView.tsx`, `RequestDetail.tsx`; reuse `Money` with `maxFraction={6}`.

### [E10] E10-S4: Describe who acts in the observable workflow
`Type: story   ·   Priority: P1   ·   Estimate: S`
`Labels: area/web, milestone/review-build`
`Depends on: none`
**User story:** As a reviewer, I want to see where the data enters and where a person acts so that I am not told payments are fully automatic.
**Context:** brief "Describe the observable workflow"; D2, D22.
**Acceptance criteria (Given / When / Then):**
- Given the demo path, When it describes settlement, Then it says "The operator publishes the result using public data. An arbiter signs the testnet payout." and no screen claims a threshold crossing sends funds by itself.
- Given the Tarrazú evidence, When validated evidence exists, Then 462.4 mm over 72 hours, the 400 mm threshold and the source appear together; a pending result is labeled apart from the historical measurement.
**Out of scope:** changing the adjudication or signing flow; advancing the public demo clock for visitors.
**Test plan:** text assertions in existing page tests.
**Agent notes:** `apps/web/app/page.tsx`, `ProtectionView.tsx`, evidence copy.

### [E10] E10-S5: Create a wallet and get test funds in about two minutes
`Type: story   ·   Priority: P1   ·   Estimate: M`
`Labels: area/web, milestone/review-build`
`Depends on: none`
**User story:** As a new buyer or backer with no wallet, I want a guided way to create one and get test USDC so that I can try Parasol in about two minutes.
**Context:** D16 (Varial), D18 (test network only); Parasol never holds funds or keys. Chosen by the user on 22 Nov 2026 (option A); a passkey smart wallet is left for a later decision.
**Acceptance criteria (Given / When / Then):**
- Given a visitor without Varial, When they open `/wallet` (linked from the header's connect control), Then three illustrated steps explain installing Varial, creating an account on Test Net and connecting.
- Given a connected wallet, When the visitor presses **Get test funds**, Then the server funds a new account with Friendbot (test network only) and prepares one transaction (USDC trustline if missing plus a test XLM → test USDC swap on the testnet DEX) that the visitor signs once in Varial; the balances then show.
- Given any step, When it runs, Then no secret key, recovery phrase or password is asked for or seen by Parasol; the signed transaction must come from the signed-in account.
**Out of scope:** passkey or embedded wallets; mainnet.
**Test plan:** unit test of the prepared transaction (source, operations, network); 401 without a session.
**Agent notes:** `apps/web/lib/wallet-onboarding.ts`, `apps/web/app/api/wallet/test-funds/`, `apps/web/app/wallet/`.

### [E10] E10-T1: Verify the guided walkthrough and the review build
`Type: task   ·   Priority: P0   ·   Estimate: S`
`Labels: area/infra, milestone/review-build`
`Depends on: E10-S1, E10-S2, E10-S3, E10-S4`
**User story:** As the team, we want a verified review build so that reviewers can follow the walkthrough without a wallet or map.
**Acceptance criteria (Given / When / Then):**
- Given the build, When checked, Then `corepack pnpm test`, `corepack pnpm typecheck` and `corepack pnpm --filter web build` pass.
- Given the preview or demo URL, When walked through read-only (scenario → Tarrazú replay → two funded bids → 4 % → evidence and settlement state → clearing evidence), Then price, gross triggered limit and transfer status are identifiable on mobile and desktop.
- Given `docs/DEMO.md`, When read, Then it follows the rental-first walkthrough without the earthquake case.
**Out of scope:** writes against the public deployment.
**Test plan:** manual walkthrough; read-only HTTP checks.
**Agent notes:** report Decision / Why / Alternatives rejected / Trade-off / Revisit when for the shipped changes.

### [E11] Approved hero and site visual language (22 Nov 2026)
**Goal:** ship the approved hero (`Parasol_Hero_Viewport.html` reference) and carry its language across the site.

### [E11] E11-S1: Ship the approved hero
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/web, area/design`
**Acceptance criteria (Given / When / Then):**
- Given the landing, When it loads, Then it shows the approved copy exactly (H1 "Cover what matters." / "Let the bids price the risk."; the subheadline; CTA "Explore the vacation rental scenario" to the scenario without a wallet; note "Illustrative scenario · Stellar testnet") and the trust card below the hero (public data source, collateral in escrow, verifiable evidence).
- Given the logo, When drawn, Then its original silhouette is kept, the canopy uses the trust card's surface token, the sprout keeps its original amber, and its visible bottom edge aligns with the end of the copy block (the note); on mobile the full mark and the copy read without clipping.
- Given 390, 820, 1280 and 1920 px, When viewed, Then heading, CTA, note, card and logo are complete with no overflow.

### [E11] E11-S2: Fixed rain and embers behind every page
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/web, area/design`
**Acceptance criteria (Given / When / Then):**
- Given any page, When it scrolls, Then one fixed full-viewport layer keeps thin diagonal rain and gently rising amber embers in view, while the hero logo scrolls away with the hero; navigation, cards, forms and dialogs stay above it and work normally.
- Given the layer, When inspected, Then it has `pointer-events: none`, is outside the accessibility tree, pauses while the tab is hidden, shows a static frame under `prefers-reduced-motion`, and is lighter where text sits.

### [E11] E11-T1: Carry the hero's language across the site
`Type: task   ·   Priority: P1   ·   Estimate: M`
`Labels: area/web, area/design`
**Acceptance criteria (Given / When / Then):**
- Given shared tokens and components, When pages render, Then landing, navigation, market, templates and forms use the same surfaces, borders, radii, shadows and type hierarchy in both themes.
- Given a section or card group entering the viewport, When it appears, Then it fades in with a short upward offset (cards staggered); content stays visible with reduced motion or without the script, with no layout shift.
- Given clickable cards, buttons and links, When hovered, focused or pressed, Then colour, border and plum or amber shadows change smoothly, elevation is reserved for interactive elements, and keyboard focus stays evident on its own.

### [E12] Commercial and test views (22 Nov 2026)
Goal: one deployment shows the product as it will run (commercial view) or with every test tool and a sample market (test view), chosen by the visitor (D34). Both views run on the Stellar test network with test USDC (D18).

### [E12] E12-S1: Commercial / Test view switch
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/web`
**Acceptance criteria (Given / When / Then):**
- Given a first visit, When any page loads, Then it shows the commercial view; a Commercial / Test switch in the header changes the view for that visitor and is remembered in a cookie.
- Given the commercial view, When any page renders, Then it shows no test-network tape, demo clock, REPLAY mark, Get test funds, operator links or test-USDC wording; the wallet page still says in one line that Parasol runs on the Stellar testnet.
- Given the test view, When any page renders, Then it shows the app as before E12: tape, demo clock, test funds, REPLAY marks and operator links.

### [E12] E12-S2: Sample market in the test view
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/web, area/db`
**Acceptance criteria (Given / When / Then):**
- Given the test view, When the market loads, Then at least 20 sample requests listed over the last 30 days appear with the real ones, marked Sample, in every state (open with and without bids, cleared, unfilled, paid out, expired), built through the real request, deposit, bid, clearing, outcome and arbiter flows.
- Given a sample request, When its request or protection page opens in the test view, Then it reads like a real one and its bids and actions are off; in the commercial view it answers 404.
- Given the deployment's database, When the sample market is built, Then nothing is written to it: samples live in their own in-memory database, numbered from 9001.

### [E12] E12-S3: Market at a glance
`Type: story   ·   Priority: P1   ·   Estimate: S`
`Labels: area/web`
**Acceptance criteria (Given / When / Then):**
- Given the home screen, When it loads, Then it shows open requests and limit, capital locked by backers, active protections and amount protected, limit-weighted average clearing rate, distinct backers, settled and paid-out protections, and requests listed per day over 30 days, with integer arithmetic.
- Given the test view, When the figures load, Then they include the sample market; in the commercial view they count real requests only.

### [E13] Review-ready repository (22 Nov 2026)
Goal: a reviewer who opens the repository understands the product in a minute and finds an industry-standard project: a README in the Problem · Insight · Big Idea · Execution · Results structure, lint in CI, security and contribution basics, no dead code.

### [E13] E13-S1: README in the PIBER structure
`Type: story   ·   Priority: P0   ·   Estimate: M`
`Labels: area/docs`
**Acceptance criteria (Given / When / Then):**
- Given the README, When a reviewer opens it, Then it starts with the one-line pitch, the live link (https://parasol-six.vercel.app) and the Commercial / Test switch (D34), followed by Problem, Insight, Big Idea, Execution and Results sections.
- Given every claim, When checked against VISION, SPEC and DECISIONS, Then it matches: rental-first focus (D30), two open templates and no earthquakes (D31), the operator publishes and the arbiter signs, never "pays automatically" (D32), test network and test USDC only (D18), the vocabulary (protection, price, backer, buyer, trigger, payout).
- Given Execution and Results, When read, Then they show the architecture (apps/web, packages/core, db, escrow-tw, resolver), the stack, verifiable evidence (testnet escrows, clearing hashes, `recompute`, `reconcile`), test and CI figures, quickstart commands and links to DEMO, DEPLOY and the docs; operational settings move to docs/DEPLOY.md, and data credits stay.
- Given the sections a reader needs after the pitch, When present, Then the README also has: how to walk the demo (commercial and test views, sample market, Tarrazú and Palisades replays), the AI risk brief with and without an API key, useful commands, how the team works (backlog, decisions, branches and PRs), a repository map and known limitations.

### [E13] E13-T1: Lint in CI
`Type: task   ·   Priority: P1   ·   Estimate: M`
`Labels: area/ci`
**Acceptance criteria (Given / When / Then):**
- Given the repo, When `corepack pnpm lint` runs, Then ESLint (flat config, TypeScript and Next rules) checks every package and app with no errors.
- Given CI, When a pull request opens, Then lint runs next to typecheck, tests and build.
- Given the lint fixes, When tests, typecheck and build run, Then nothing changes in behaviour.

### [E13] E13-T2: Repository hygiene
`Type: task   ·   Priority: P1   ·   Estimate: S`
`Labels: area/repo`
**Acceptance criteria (Given / When / Then):**
- Given the root, When listed, Then it has SECURITY.md (how to report a vulnerability, test network only, Parasol never holds funds or keys), CONTRIBUTING.md (setup, branch and PR flow, Definition of Done, vocabulary) and .gitattributes (text normalisation, no mass rewrite of existing files).
- Given the `/spike` route, When removed with its code, Then no import, test or link points to it and every route still builds.
- Given the licence the founders choose, When added as LICENSE, Then the README and package metadata name it.

---

### [E14] Spanish and English (22 Nov 2026)
Goal: a visitor reads the site in Spanish or English, as they choose.

### [E14] E14-S1: Language switch
`Type: story   ·   Priority: P1   ·   Estimate: M`
`Labels: area/web`
**Acceptance criteria (Given / When / Then):**
- Given any page, When the visitor picks ES or EN in the header, Then the page changes language at once and the choice is kept for their next visit. English is the default.
- Given Spanish, When a string has no translation (operator pages, AI-written briefs, raw server errors), Then it stays in English.
- Given the Spanish text, When read, Then it keeps the meaning and the vocabulary: protección, precio, respaldador, comprador, disparador, pago.

### [E15] Solana hackathon hardening (8 Dec 2026)
Goal: before submission, the Solana build states its economics and trust model accurately and lets anyone verify an auction independently. Baseline: tag `baseline-2026-12-08` (`34481d2`), branch `hardening/hackathon`. Constraints: no program upgrade, no database migration, no change to the live deployment, and no push, merge, deploy, spending or authority change without founder approval. One ticket at a time.

### [E15] SOL-H02: Economic accuracy and trust disclosure
`Type: task   ·   Priority: P0   ·   Estimate: S (25 min)`
`Labels: area/docs`
**Acceptance criteria (Given / When / Then):**
- Given the submission, README and deployment docs, When read, Then no sentence equates an annual clearing rate with an event probability or calls it an upper bound on one.
- Given any claim about who can receive a payout, When read, Then it matches the program: the receiver plus the parties the admin key registers before a dispute opens.
- Given the submission, When read, Then a trust-model section lists every privileged key and what it can do, off-chain clearing, the data sources, the dispute window in use and the program upgrade authority.
- Given an approved decision or SPEC text that contradicts the Solana build, When found, Then it is listed as an amendment for founder approval and not edited.

### [E15] SOL-H03: Independent auction verification in the browser
`Type: story   ·   Priority: P0   ·   Estimate: M (60 min)`
`Labels: area/web, area/core`
**Acceptance criteria (Given / When / Then):**
- Given a cleared request, When a visitor runs the verification, Then their browser recomputes the clearing rate, accepted allocations and partial fills with the existing deterministic engine and compares them, and the published commitments, with what the server published.
- Given modified inputs, When verified, Then the mismatch is reported.
- Given the result, When read, Then it separates mathematical consistency from bid-set completeness and from on-chain enforcement. English and Spanish.
- No change to the Anchor program or the database schema; the demo keeps working. Visual changes go to Stef for approval.

### [E15] SOL-H09: Upgrade authority separation (assessment)
`Type: spike   ·   Priority: P1   ·   Estimate: S (30 min)`
`Labels: area/solana, security`
**Acceptance criteria (Given / When / Then):**
- Given the current upgrade authority (the server's admin key), When assessed, Then a written plan covers moving it to an offline wallet or multisig: signers, cost, recovery, verification steps and the effect on ordinary operations. No key is exposed, nothing is executed without founder approval, and the authority is never revoked permanently.

### [E15] SOL-H07: Regression validation and GO/NO-GO
`Type: task   ·   Priority: P0   ·   Estimate: S`
`Labels: area/qa`
**Acceptance criteria (Given / When / Then):**
- Given the sprint's changes, When validated, Then tests (at most three workers), typecheck, lint and production build pass, executed and skipped tests are reported apart, both demo routes pass, and the verifier catches deliberately modified inputs; a GO/NO-GO recommendation is written.

### [E15] SOL-H10: Governance amendments (pending joint founder approval)

Recorded 8 Dec 2026 during SOL-H02. **Status: PRELIMINARILY APPROVED by both founders on 8 Dec 2026 (unauthenticated channel); awaiting independent confirmation from each; not applied.** Full approval package with exact wording and approval fields: [docs/proposals/SOL-H10-founder-amendments.md](proposals/SOL-H10-founder-amendments.md) (AM-01…AM-06 there correspond to A1…A6 here). Each needs both founders' approval (CLAUDE.md); SOL-H03 does not wait for them. Historical decisions stay as written: each amendment is a new dated note or a new decision that says what it supersedes, never a silent rewrite.

| # | Where | Current text (summary) | Proposed | Why |
|---|---|---|---|---|
| A1 | VISION, table "What Parasol delivers" and "How it works" step 4 | The clearing rate is "readable as a probability"; a 4 % rate means the market prices the chance "at no more than about 4%", like a Polymarket price | "The clearing rate is the yearly price backers accept to lock capital against the event. It includes their margin and cost of capital and is quoted per year whatever the term, so it is a market price of the risk, not a probability or a bound on one." | A reverse-auction rate is not a binary-contract price: margin, cost of capital, term length and thin bidding all move it, and backers can underprice; it neither estimates nor bounds the event's probability |
| A2 | SPEC §6, "Implied probability shown in the UI" | Label "market price of this risk (upper bound on the implied annual probability; includes the backers' margin)" | Rename to "Market price shown in the UI"; label "market price of this risk, % a year (includes the backers' margin; not a probability)" | Same as A1; the in-app chart note was already corrected in SOL-H02 |
| A3 | `packages/core/src/auction.ts` comment on the UI label value | "(upper bound on implied probability)" | "(a price, not a probability)" | Follows A2; changed with A2, not before |
| A4 | SPEC §2 Architecture, §11 Acceptance tests, §13 Security; DECISIONS D35 | Trustless Work on Stellar is the escrow layer, with its 0.30 % fee; D35 says D8 stays the default | Add a Solana section or a dated D35 note: on the Solana build the escrow is Parasol's own Anchor program (no Trustless Work fee); the admin key is fee payer, party registrar, test-USDC mint authority and program upgrade authority; recipients are limited to the receiver and parties registered before a dispute; the deployment sets `NEXT_PUBLIC_CHAIN=solana` | The submission runs on an architecture SPEC does not describe |
| A5 | DECISIONS D34 | Refers to the "Stellar test network" | Dated note: on the Solana build the two views run on Solana devnet; the test view is the first-visit default (note of 7 Dec 2026) | Keeps D34 accurate without rewriting it |
| A6 | SPEC (dispute window, D11) | 72 hours, shortenable on the test network | Dated note: the hackathon deployment sets `DISPUTE_WINDOW_SECONDS=120` so a demo settles in minutes; revisit with D35 after judging | The deployed value differs from the spec default |

Deferred until after the hackathon: SOL-H04 on-chain market commitment, SOL-H05 settlement recipient freeze, SOL-H06 permissionless refunds, oracle decentralization, Anchor account layout changes, database migrations.

### [E15] SOL-P02: Upgrade authority to a Squads 2-of-3 multisig (after judging; real-money prerequisite)

Proposed in the SOL-H09 assessment (`docs/assessments/SOL-H09-upgrade-authority.md`), accepted 8 Dec 2026. **Subject to formal joint founder approval; no authority transfer is authorised.** For the hackathon the upgrade authority stays with the admin key, as disclosed in the trust model.

- **Given** any real-money deployment, **then** this ticket is done first: the program's upgrade authority is a Squads v4 vault, threshold 2 of 3 (both founders + an offline recovery key), and no server key can upgrade the program.
- **Given** the transfer, **then** `solana program show` and Solana Explorer show the vault as authority, program ID and data are unchanged, and `scripts/demo-e2e.ts` passes.
- Before SOL-H04/H05/H06 program upgrades. Rehearse a proposal on a throwaway program first. Never `--final`.

### [E15] SOL-P01: Explicit Solana chain configuration (after judging)

Approved in SOL-H10 AM-04 (preliminary, 8 Dec 2026). **Do not start before hackathon judging ends.**

- **Given** the Solana repository, **when** `NEXT_PUBLIC_CHAIN`, `ESCROW_ADAPTER` or a required `SOLANA_*` variable is missing, **then** the app refuses to start (build or first request) with a message naming the missing variable, instead of falling back to Stellar.
- **Given** a complete Solana configuration, **then** behaviour is unchanged and the Stellar fallback is removed from this repository's defaults.
- Agent notes: `apps/web/lib/chain.ts` and the escrow selection in `apps/web/lib/escrow.ts`; local development without any chain settings keeps the in-memory escrow only if that is stated explicitly. Tests for each missing variable.

---

## Epic table

| ID | Goal | Stories / tasks | Milestone | Critical path |
|---|---|---|---|---|
| E0 | Foundations and spikes | 6 | M1 | yes |
| E1 | Walking skeleton (wildfire end to end) | 7 | M1 | yes |
| E2 | Trustless Work escrow adapter | 3 | M1 | yes |
| E3 | Request and auction lifecycle | 3 | M2 | no |
| E4 | Resolver and data adapters | 5 | M1 (E4-S1) / M2 | yes (E4-S1) |
| E5 | Settlement integrity | 3 | M2 | no |
| E6 | Reference scenarios | 4 | M1 (E6-T1) / M2 | no |
| E7 | Trust UX and map | 4 | M3 | no |
| E8 | Risk brief (AI) | 3 | M3 | no |
| E9 | Access controls and hardening | 4 | M4 | no |
| E10 | Vacation rental focus | 6 | Review build (22 Nov 2026) | yes |
| E11 | Approved hero and site visual language | 3 | Review build (22 Nov 2026) | no |
| E12 | Commercial and test views | 3 | Review build (22 Nov 2026) | no |
| E13 | Review-ready repository | 3 | Review build (22 Nov 2026) | no |
| E14 | Spanish and English | 1 | Review build (22 Nov 2026) | no |
| E15 | Solana hackathon hardening | 5 (+ 5 deferred) | Solana submission (8 Dec 2026) | yes |

## Milestones

| Milestone | Scope | Demo criteria |
|---|---|---|
| **M1 Walking skeleton** | E0, E1, E2, E4-S1, E6-T1 | One wildfire protection goes request → bids from 2+ wallets → clearing → testnet escrows funded → Palisades outcome posted → dispute window (minutes) → payout to the buyer, every step with a tx hash or evidence hash. Ugly is fine. |
| **M2 Three templates + reference scenarios** | E3, E4, E5, E6 | The three SPEC §10 scenarios run on testnet from a seed: one partial fill, one unfilled, rainfall and earthquake payouts, reconcile script clean. |
| **M3 Polished UX and risk brief** | E7, E8 | Map, trust panel on every screen, validated risk brief with fallback, WCAG 2.2 AA on core flows. |
| **M4 Access controls and hardening** | E9 | CI on every PR, region and threshold flags, L1 attestation path, structured logs. |

## Dependency graph

```mermaid
graph LR
  S1[E0-S1 TW spike] --> D1[E0-D1 log D21-D23]
  S1 --> E2S1[E2-S1 create/fund]
  S2[E0-S2 Varial spike] --> E2S1
  S2 --> E1S1
  S3[E0-S3 WFIGS spike] --> E4S1[E4-S1 WFIGS adapter]
  T1[E0-T1 monorepo] --> T2[E0-T2 database]
  T2 --> E1S1[E1-S1 create request]
  ET1[E1-T1 exposure rules] --> E1S1
  E1S1 --> E1S2[E1-S2 bid + escrow]
  E2S1 --> E1S2
  E2S1 --> E2S2[E2-S2 release]
  E2S1 --> E2S3[E2-S3 dispute routing]
  D1 --> E2S3
  E1S2 --> E1S3[E1-S3 clear + price]
  D1 --> E1S3
  E2S3 --> E1S3
  E1S3 --> E1S4[E1-S4 post outcome]
  E4S1 --> E1S4
  E1S4 --> E1S5[E1-S5 route escrows]
  E2S2 --> E1S5
  E2S3 --> E1S5
  E1S3 --> E1S6[E1-S6 protection page]
  E1S5 --> DEMO[E6-T1 demo runbook]
```

**Critical path (M1):** E0-S1 → E2-S1 → E1-S2 → E1-S3 → E1-S4 → E1-S5 → E6-T1. In parallel from the start: E0-S2, E0-S3 → E4-S1, E0-T1 → E0-T2, E1-T1.

## Who can take each ticket

| Safe for an AI coding agent as written | Needs a human |
|---|---|
| E0-T1, E0-T2, E1-T1, E1-S1, E1-S3, E1-S4, E1-S6, E2-S1–S3 (code; testnet runs need keys), E3-*, E4-*, E5-*, E6-S2, E6-S3, E7-*, E8-*, E9-T1, E9-S1, E9-S2, E9-T2 | **Keys and accounts:** E0-S1, E0-S2, E6-S1 (testnet wallets, Trustless Work API key, Varial). **Decisions:** E0-D1 and any change to D21–D27 (founders). **Signing:** the arbiter step in E1-S5 (a person's wallet). **Demo and legal copy:** E6-T1, any "not an insurer" or basis-risk wording. **Repo admin:** branch protection after E9-T1. |
