# Decision log

Every product and technical decision in Parasol, with why we made it, what we rejected and what we give up. Anyone on the team should be able to defend each one in a sentence. New decisions are appended; a reversed decision is marked **Superseded** and links to the one that replaces it.

Format: **Decision** · **Why** · **Alternatives rejected** · **Trade-off we accept** · **Revisit when**.

---

## Product

### D1. Parasol is an open risk market, not an insurer
- **Decision:** Parasol issues no policies, carries no risk and holds no funds. It is infrastructure where buyers and backers meet.
- **Why:** the people we serve were already turned away by insurers; a market lets anyone with capital price their risk. Not holding risk or money keeps the company light and the trust model simple.
- **Alternatives rejected:** becoming an MGA or insurer (capital requirements, licences per jurisdiction, years to launch); selling software to insurers (our earlier direction: slow sales, and it does not help people insurers reject).
- **Trade-off:** we depend on enough backers bidding; classification differs by jurisdiction (see D18).
- **Revisit when:** a regulator or counsel requires a licensed partner in a target market.

### D2. Parametric triggers only
- **Decision:** a protection pays when public data shows the event, never on a proven loss.
- **Why:** an objective trigger is what lets strangers price a risk (like a prediction-market question); it removes claims, adjusters and most fraud; payouts take minutes.
- **Alternatives rejected:** indemnity cover (needs adjusters and loss proof; cannot be opened to anonymous backers).
- **Trade-off:** basis risk: the trigger can fire without a loss, or a loss can happen without a trigger. Each template states its basis risk before purchase.
- **Revisit when:** never for the core; hybrid products could be added by licensed partners.

### D3. Trigger templates: any asset, any measurable risk
- **Decision:** each risk type is a versioned template (question + public data source + evaluator). New risks are new templates, not new products.
- **Why:** one engine serves homes, farms, businesses and travellers; the market decides which templates get bids.
- **Alternatives rejected:** a single-peril product (fire only, or crops only): smaller market, no network effect.
- **Trade-off:** every template needs reliable public data and its own tests.
- **Revisit when:** a template's data source proves unreliable. Scope of the launch set: D20.

### D4. Uniform-price reverse auction
- **Decision:** cheapest bids fill the limit; every accepted backer earns the rate of the last bid needed.
- **Why:** uniform pricing rewards bidding your true rate (no need to guess others' bids), and gives one public number: the price of that risk.
- **Alternatives rejected:** pay-as-bid (encourages strategic bidding, no single price); a continuous order book like Polymarket (needs liquidity and market makers we do not have yet); a fixed-price pooled vault (no price discovery).
- **Trade-off:** requests need an auction window, so protection is not instant.
- **Revisit when:** volume supports a secondary market (roadmap).

### D5. Full collateral
- **Decision:** a bid only counts if its full capacity is locked when it is placed (how: D19).
- **Why:** the buyer never depends on a backer's promise; answers the objection "people can offer cover but can't pay claims".
- **Alternatives rejected:** fractional reserves or leverage (insolvency risk, regulatory exposure).
- **Trade-off:** capital-intensive for backers, so prices are higher than a diversified insurer's.
- **Revisit when:** a regulated capital partner can back portfolios.

### D6. Binary payout in v1
- **Decision:** a triggered protection pays its full filled limit.
- **Why:** simplest to explain, price and verify; maps to a yes/no question.
- **Alternatives rejected:** tiered or linear payouts between a trigger and an exit value: better fit to losses, harder to explain at launch.
- **Trade-off:** more basis risk at the edges of a threshold.
- **Revisit when:** buyers ask for partial payouts (SPEC open decision 1).

### D7. Anti-manipulation rules per template
- **Decision:** wildfire requires ≥ 100 acres, ignition ≥ 2 km from the point, and a 14-day wait; any outcome can be disputed with evidence of arson by the buyer.
- **Why:** since we pay on public data, not loss, burning your own house earns nothing; the rules close the remaining path (starting a wildfire nearby).
- **Trade-off:** a genuine fire that starts very close to a home does not trigger.
- **Revisit when:** a risk advisor reviews thresholds per template.

---

## Money and settlement

### D8. Escrow on Trustless Work (Stellar, USDC)
- **Decision:** collateral sits in Trustless Work escrows on Stellar, in USDC.
- **Why:** non-custodial (users sign in their own wallet; Parasol never holds funds), no smart contracts of our own to write and audit, Stellar fees are fractions of a cent with finality in seconds, USDC is issued natively on Stellar, and Trustless Work ships React hooks. Chosen by the founders on 20 Nov 2026.
- **Alternatives rejected:** our own Solidity contracts on Base (more work and audit risk); a custodial account (contradicts D1).
- **Trade-off:** we depend on Trustless Work's roles and API. Confirmed on testnet (docs/spikes/trustless-work.md): every role must be a `G…` account, not a contract address; a resolution pays a gross `distributions` list that must equal the escrow balance and may name any address, so recipient checks are ours (SPEC §13); unsigned transactions expire within minutes.
- **Revisit when:** we need an on-chain auction or pooled positions that Trustless Work cannot model.

### D9. One escrow per backer share; price paid at clearing
- **Status:** partly superseded by D19 (escrows are funded when bidding, not at clearing). The price-at-clearing part stands.
- **Decision:** each accepted backer funds one escrow holding only their share of the limit; the buyer's price is paid to backers (minus the fee) when the auction clears.
- **Why:** Trustless Work does not track several depositors with pro-rata refunds; one escrow per share keeps every payout exact and simple.
- **Alternatives rejected:** one pooled escrow per protection (needs per-depositor accounting it lacks); paying the price at expiry (more escrow states, nothing gained).
- **Trade-off:** more escrows per protection (one per backer).
- **Revisit when:** Trustless Work supports multi-depositor accounting.

### D10. Auction runs in our backend, deterministically
- **Decision:** clearing is a pure TypeScript function; inputs and result are published so anyone can recompute it.
- **Why:** Trustless Work has no auction; a pure function is fast to build, test and audit.
- **Alternatives rejected:** an on-chain auction contract (Soroban development and audit time).
- **Trade-off:** users trust our server to run it, mitigated by publishing inputs and result.
- **Revisit when:** volume or trust needs justify moving clearing on chain.

### D11. Resolver wallet, public evidence, 72 h dispute window, fail closed
- **Decision:** a Parasol resolver evaluates each template, posts the outcome with its evidence hash, waits 72 h for disputes, then routes each escrow to the buyer or back to the backer. Without data, nothing moves.
- **Why:** fast to ship on Trustless Work's resolver role; evidence makes every decision checkable; fail closed means no payout or refusal on missing data.
- **Alternatives rejected:** a decentralized oracle network in v1 (time and cost); manual review (slow, not objective).
- **Trade-off:** the resolver is a trusted key; it can only route an escrow to its own buyer or backer.
- **Revisit when:** moving to a decentralized resolution layer (roadmap).
- **Status:** partly superseded by D22 (the resolver posts outcomes and releases to backers; a separate arbiter key routes escrows to buyers and resolves disputes). Evidence, the 72 h window and fail closed stand.

### D12. Protocol fee: 5% of the price, at clearing
- **Decision:** `feeBps` = 500 by default, sent to the platform address when the auction clears.
- **Why:** aligns revenue with the price of risk, not with payouts; simple to explain.
- **Trade-off:** placeholder until unit economics are modelled.
- **Revisit when:** the business model is validated.

---

## Data

### D13. Data sources per template
- **Decision:** wildfire: WFIGS Interagency Fire Perimeters (NIFC); rainfall: ERA5 via Open-Meteo; earthquakes: USGS catalog. Every outcome stores source, version, retrieval time and hash.
- **Why:** official or reference datasets, public, global or national coverage, history for pricing.
- **Trade-off:** Open-Meteo's free tier is non-commercial; production needs its paid plan or ERA5 from Copernicus. ERA5's 25 km grid can miss local storms.
- **Revisit when:** a template shows basis risk in back-tests, or we go to production.

---

## Engineering

### D14. TypeScript core of pure functions, tested from the SPEC
- **Decision:** auction, templates and settlement live in `packages/core` as pure functions; the SPEC's acceptance tests are code.
- **Why:** same data + same rule = same result; one language across server and app; tests prove the rules.
- **Alternatives rejected:** business logic inside the escrow or on-chain contracts (slower to change and test); untested prose rules.
- **Trade-off:** the core must be kept in step with the SPEC; acceptance tests not yet written are marked in SPEC §11.
- **Revisit when:** clearing or settlement moves on chain (D10).

### D15. Integer arithmetic
- **Decision:** money in USDC base units (bigint), rates in basis points, measurements as integers (e.g. tenths of a mm).
- **Why:** no floating-point rounding in money or thresholds; matches on-chain amounts.
- **Alternatives rejected:** floating-point or decimal libraries (rounding drift, mismatch with on-chain units).
- **Trade-off:** values must be converted for display.
- **Revisit when:** never for money; a template may need a finer unit.

### D16. Web app: Next.js, MapLibre, Varial (formerly Freighter)
- **Decision:** Next.js (React) for the app, MapLibre for maps, Varial as the Stellar wallet, through `@stellar/varial-sdk`. Varial is Freighter renamed (same extension, published by the Stellar Development Foundation).
- **Why:** Next.js gives a fast, polished web experience and shares TypeScript with the core; MapLibre is open with no licence fees; Varial (as Freighter) is the standard Stellar wallet recommended by Trustless Work, and spike E0-S2 signed a Trustless Work resolution with it.
- **Trade-off:** buyers new to crypto must install a wallet; to reduce later with embedded wallets.
- **Revisit when:** onboarding tests show drop-off at the wallet step.
- **Note (22 Nov 2026):** to shorten onboarding, the app may build the test USDC trustline and a test XLM → test USDC swap for the user's own wallet to sign (`/wallet`, E10-S5); Friendbot funding is used on the test network only. Parasol still never sees or holds a key or funds. A passkey smart wallet is left for a later decision.

### D17. AI only writes the risk brief, and is validated
- **Decision:** an LLM drafts a short risk brief for backers from a JSON of public facts; every number must exist in that JSON or a template text is shown.
- **Why:** helps backers price unfamiliar risks without letting AI touch clearing or payouts.
- **Trade-off:** brief quality depends on the facts we compute.
- **Alternatives rejected:** AI pricing or AI-decided outcomes (not verifiable, contradicts D2); no brief at all (backers left alone with raw data).
- **Revisit when:** backers say the brief does not help them price.

---

## Compliance

### D18. Test network until a legal path is in place
- **Decision:** test money only until each jurisdiction has a legal opinion and, where available, a regulatory sandbox; then tiered identity checks above set amounts, a geographic filter, no native token, and buyers limited to locations they are really exposed to.
- **Why:** shows a mature, credible route to real money without slowing product work.
- **Trade-off:** no real volume until the first jurisdiction is cleared.
- **Revisit when:** counsel delivers the first opinion.

---

## Money and settlement (continued)

### D19. Each bid funds its own escrow when it is placed
- **Decision:** a backer funds one Trustless Work escrow with the bid's full capacity at the moment of bidding. At clearing, escrows of bids not accepted are released to their backers, the unused part of a partially filled bid goes back to its backer, and each accepted escrow holds that backer's share of the limit until settlement. Supersedes the funding-at-clearing part of D9.
- **Why:** D5 promises that every bid is real money, not a promise; funding at clearing would leave bids unfunded during the auction and let a backer walk away after winning. Locking at bid time keeps "fully funded" true at every moment.
- **Alternatives rejected:** funding only at clearing (bids are promises until then; a winner who does not fund leaves the protection short); a pooled escrow per request (Trustless Work lacks per-depositor accounting, D9).
- **Trade-off:** backers' capital is locked during the auction even if their bid loses, and returning the unused part of a partial fill needs a split resolution (confirmed on testnet: one resolution can pay several addresses).
- **Revisit when:** Trustless Work supports partial releases or multi-depositor escrows, or auctions get long enough that locked losing bids hurt participation.
- **Status:** partly superseded by D28 (the unused capacity of a partially filled bid stays locked until settlement instead of returning at clearing).

---

## Product (continued)

### D20. Launch with exactly three templates
- **Decision:** v1 ships three trigger templates and no others: `wildfire.perimeter` (WFIGS/NIFC), `rain.rolling_max` (ERA5 via Open-Meteo) and `quake.magnitude_radius` (USGS). The registry rejects any other id. Third-party publishing waits until after v1.
- **Why:** each template needs a reliable data source, an adapter, real fixtures, anti-manipulation rules and its own tests; designing many at once spreads the work thin and delays all of them. These three cover three different kinds of trigger (a shape, a time series and a discrete event), already have their evaluators and tests in `packages/core`, and map to the three reference scenarios. Together they prove the claim that matters: one market, any measurable risk.
- **Alternatives rejected:** a catalogue of ten or more templates at launch (most would be untested designs); a single template (would not prove the engine is general).
- **Trade-off:** some buyers (drought, hurricanes, heat, flights) have to wait; the vision still describes them as the expansion path.
- **Revisit when:** the three templates have real bids, or a buyer segment with a reliable public data source asks for a fourth.
- **Status:** partly superseded by D31 (`quake.magnitude_radius` is retired from the public catalog and closed to new requests; existing earthquake requests keep their terms). The registry and the other two templates stand.

### D24. Backers are open to anyone; buyers protect only what they are exposed to
- **Decision:** anyone with a wallet can back a request. A buyer can only request protection for an asset they are exposed to: at request time they declare its kind (`home`, `farm`, `business`) and value, and the limit is capped at that value (L0, on from the test network). One wallet cannot hold active protections on the same template and location whose limits add up to more than the declared value. Above `kycThreshold`, identity and exposure are verified by an approved verifier (L1, before real money; SPEC §14). Backers see the total active limit near the location.
- **Why:** it is the product we set out to build: people insurers turned away get protection, and open bids from anyone price the risk. Requiring exposure keeps a protection from becoming a bet on someone else's home, which would reward causing the event (D7 assumes the buyer is the exposed party).
- **Alternatives rejected:** anyone may buy on any location (third parties profit from a fire at a home they don't own; pushes classification toward event contracts or gaming); a cap on total limit per location across all buyers (blocks neighbours and apartment buildings with real, separate exposure).
- **Trade-off:** at L0 exposure is declared, not proven, and several wallets can stack on one location until L1; the first run gains one form step.
- **Revisit when:** counsel's first opinion arrives (D18), or L1 verifiers are in place.

---

## Money and settlement (continued)

### D21. The buyer's deposit sits in its own escrow
- **Decision:** at request time the buyer funds one Trustless Work escrow with the deposit (`limit × maxRateBps × termFraction`). At clearing it is resolved in one split: protocol fee to the platform address, price shares to the accepted backers pro rata, excess back to the buyer. If the request is unfilled or cancelled, the whole deposit goes back to the buyer.
- **Why:** D1 and SPEC §13 say Parasol never holds funds; a deposit with no escrow would be custody. One escrow per request keeps the buyer's side as verifiable as the backers' side (D19).
- **Alternatives rejected:** no deposit, the buyer signs the price at clearing (a buyer who walks away after clearing leaves backers' capital locked for nothing); deposit to a Parasol address (custody, contradicts D1).
- **Trade-off:** one more escrow per request, and the clearing split pays several receivers in one resolution (confirmed on testnet: a three-way resolution succeeded; distributions are gross and each recipient pays the Trustless Work fee; docs/spikes/trustless-work.md).
- **Revisit when:** Trustless Work changes how resolutions pay out.

### D22. A separate arbiter key resolves disputes; a person holds it in v1
- **Decision:** the Trustless Work `disputeResolvers` role goes to an arbiter key distinct from every other role. The resolver service posts outcomes, opens disputes with the evidence hash and releases escrows to their backers; only the arbiter routes an escrow to a buyer, splits it, or resolves a challenge. Stage 1 (test network and demo): a founder signs in their own wallet at `/ops/arbiter`. Stage 2 (pilot): an automated arbiter, on a key and service separate from the resolver, signs uncontested cases once the dispute window closes; a panel of people signs contested ones. Stage 3 (scale): a decentralized resolution layer with bonded challenges (VISION §10, SPEC §15.2).
- **Why:** Trustless Work V2 forbids the dispute resolver from holding any other role or opening a dispute, so one resolver key cannot do both. Splitting the keys means no single key can both announce an outcome and move the money.
- **Alternatives rejected:** one resolver key for everything (rejected by Trustless Work); an automated arbiter from day one on the same server (separation only on paper); a decentralized layer now (time and cost for v1).
- **Trade-off:** in stage 1 every payout, clearing split and partial refund waits for a person's signature (minutes in the demo; up to 24 h after the 72 h window in production); stage 2's automated arbiter can technically sign any case, so "uncontested only" is enforced by our code, not the contract. Confirmed on testnet (docs/spikes/trustless-work.md): the five distinct keys work and the arbiter signs in their own wallet; every role must be a `G…` account, so stage 3 cannot put a contract in the `disputeResolvers` role and must control a `G…` account (for example a multisig) instead.
- **Revisit when:** the pilot starts (move to stage 2), or the decentralized resolution layer is chosen (stage 3).

### D23. The receiving party bears the Trustless Work fee, shown before signing
- **Decision:** Trustless Work's fee on each release or resolution (0.30 %, confirmed on testnet on releases and on every recipient of a resolution) comes out of the amount the receiver gets. The UI shows the net amount before every signature; the reconcile job checks amounts net of this fee.
- **Why:** the protocol fee cannot absorb it: at a 4.2 % price and a 5 % protocol fee, Parasol earns 0.21 % of the limit, less than the 0.30 % Trustless Work charges. Hiding the fee would break "evidence in plain sight".
- **Alternatives rejected:** Parasol pays the fee from the protocol fee (loses money on every protection); grossing up deposits so receivers get exact amounts (more math for every party, same cost).
- **Trade-off:** a backer whose escrow returns gets back slightly less than they locked; the core's "sums match to the unit" holds before this fee (SPEC test 13).
- **Revisit when:** Trustless Work changes its fee, or we move escrow to our own contracts.

---

## Engineering (continued)

### D25. pnpm monorepo; Next.js route handlers are the API
- **Decision:** one repository with pnpm workspaces: `apps/web` (Next.js App Router: screens plus thin route handlers that validate input with Zod and call the packages), `packages/core` (pure rules), `packages/escrow-tw` (Trustless Work adapter behind `EscrowPort`), `packages/resolver` (data adapters and fixture loading), `packages/db` (schema and repository, shared by the app and scripts), plus `scripts/` and `data/` (fixtures with source URL, retrieval time and SHA-256). One deployable unit. No Turborepo until build caching is needed.
- **Why:** shared TypeScript with the core, one deployment for a 48-hour build, and clear boundaries: rules stay pure, the outside world sits behind adapters. pnpm refuses imports a package did not declare, which catches mistakes from AI coding agents early.
- **Alternatives rejected:** npm workspaces (lets undeclared dependencies slip through); a separate Node service for the API (two deployments, CORS, more setup for no gain yet); a single app importing the core by relative path (couples the rules to the web app).
- **Trade-off:** serverless time limits mean long data downloads run as scripts, not in requests; switching the package manager regenerates the lockfile once.
- **Revisit when:** the resolver needs long-running jobs (live polling), or CI time makes build caching worth it.

### D26. Postgres with Drizzle for application state
- **Decision:** requests, bids, clearing results, escrow references and outcomes are stored in hosted Postgres (Neon via the Vercel Marketplace) through Drizzle ORM; tests and local development use PGlite. Money, rates and measured values are integer columns (`bigint`), never floating point. Money itself lives on chain, not in the database.
- **Why:** the public testnet app needs a link that keeps state between requests; serverless file storage does not persist. Drizzle keeps the schema in TypeScript next to the core types.
- **Alternatives rejected:** SQLite in a file (does not persist on serverless hosting); no database, rebuilt from the chain (requests and outcomes are not on chain; an indexer is too much for v1); Supabase (extras we do not need).
- **Trade-off:** one more hosted account and a `DATABASE_URL` secret.
- **Revisit when:** we move clearing or request storage on chain (D10).

### D27. The escrow port is two-phase for anything a user signs
- **Decision:** `EscrowPort` splits user-signed actions into `prepare*` calls that return unsigned XDR (`prepareCreate`, `prepareFund`, `prepareResolve` for the arbiter) and a `confirm(id, txHash)` that records the submitted transaction and checks the chain. Actions signed by the resolver's server key (`releaseToBacker`, `openDispute`) stay single calls that return the tx hash. `InMemoryEscrow` follows the same interface.
- **Why:** the current `fund(id, from, amount)` implies the server can move a backer's money, which contradicts D8 and SPEC §13; Trustless Work returns unsigned XDR that the user's wallet signs. Making the signer visible in the types prevents that mistake everywhere.
- **Alternatives rejected:** keeping the interface and passing XDR through a side channel (hides who signs); the browser calling Trustless Work directly (SPEC §13 keeps the Trustless Work API key on the server).
- **Trade-off:** changes a working core interface; existing tests are adapted without changing what they check.
- **Revisit when:** Trustless Work offers a client-safe key, or escrow moves to our own contracts.

### D28. A partially filled bid keeps its unused capacity locked until settlement
- **Decision:** the escrow of the marginal bid (the last one accepted, only partly filled) stays whole after clearing. At settlement one resolution pays its accepted share (to the buyer if triggered, otherwise back to the backer) and returns the unused part to the backer. The bid screen warns the backer before bidding. Supersedes the "returned at clearing" part of D19.
- **Why:** a Trustless Work resolution always pays out the whole escrow balance (spike E0-S1), so part of an escrow cannot be returned at clearing while the rest stays locked.
- **Alternatives rejected:** routing the accepted share into a new escrow at clearing (resolution recipients must be `G…` accounts, and it would change `EscrowPort`); returning everything and asking the backer to fund their share again (a second signature, and the protection is short if they never sign).
- **Trade-off:** at most one backer per auction keeps idle capital locked for the term.
- **Revisit when:** Trustless Work supports partial releases or multi-release escrows we can use for bids.

### D29. An On/Off demo clock replays recorded events on the test network
- **Decision:** on the test network, behind `DEMO_CLOCK_ENABLED=1`, an On/Off widget on every page shifts the clock Parasol's rules use to a chosen past date (stored as an offset from real time, so it keeps running). Off means real time. While On, every page shows "REPLAY — demo clock: <date>" and new requests are marked REPLAY. Stellar and Trustless Work transactions always use real time.
- **Why:** recorded events (Palisades 2025, Tarrazú 2024, Nicoya 2012) can only trigger a protection whose term covers them, and a request created on real time always has a future term. Shifting the rule clock keeps every rule intact, including D7's 14-day wait, and shows the app working on real evidence.
- **Alternatives rejected:** skipping time rules for replayed requests (hides real rule checks); synthetic future events (not real evidence).
- **Trade-off:** one global clock for the whole test-network instance; never available on mainnet.
- **Revisit when:** the pilot runs on live data only.
- **Note (22 Nov 2026):** the demo clock widget and REPLAY marks only show in the test view (D34).

---

## Vacation rental focus (22 Nov 2026)

### D30. Focus the first use case on short-term rentals in Costa Rica
- **Decision:** the first use case is positioned for owners and property managers of Costa Rican vacation rentals (Airbnb hosts among them). The app leads with **Explore a vacation rental scenario**, a clearly labeled guided example on the existing `rain.rolling_max` template: heavy rain can cut access and bookings while operating costs keep running. A public historical measurement is shown only when its source, location and observation window can be verified (the ERA5 cell for Liberia, Guanacaste: 213.9 mm in 72 h, October 2017). Tarrazú stays as a separately labeled historical rainfall case for the market evidence.
- **Why:** a Trustless Work co-founder recommended Costa Rican real estate; vacation rentals give a concrete buyer, exposure and cash-flow problem. This is the initial market hypothesis.
- **Alternatives rejected:** leading with agriculture or earthquakes; inventing a rental loss; promising reimbursement for cancellations; implying a booking-platform integration or partnership.
- **Trade-off:** one event and one evaluator; the trigger measures rainfall and can fire without a booking loss or miss a real interruption. The threshold shows the mechanism, not commercial suitability or pricing.
- **Revisit when:** hosts and property managers confirm which disruptions create cash-flow gaps and which measurable triggers track them.

### D31. Retire earthquakes from the public catalog
- **Decision:** `quake.magnitude_radius` and the Nicoya example leave the public flow (home, Templates, the request selector, market filters, list and map, demo materials). The server rejects new earthquake requests. Existing earthquake requests stay readable and resolve and settle under their original terms; evaluator code, fixtures and tests stay for compatibility. Two templates are open: `rain.rolling_max` and `wildfire.perimeter`.
- **Why:** the demo should make the first use case obvious while honouring existing request state.
- **Alternatives rejected:** hiding only the selector while new requests stay possible; deleting legacy data; creating a third evaluator only to fill the slot.
- **Trade-off:** old earthquake links still open by id, outside public discovery.
- **Revisit when:** the team validates a new peril for the chosen buyers, with test coverage and reliable source data.

### D32. Describe the observable workflow
- **Decision:** the app says "The operator publishes the result using public data. An arbiter signs the testnet payout." instead of claiming automatic payment. Where validated evidence exists, the measurement, its window, the threshold and the source appear together (Tarrazú: 462.4 mm over 72 hours against 400 mm, ERA5 via Open-Meteo); a pending result is labeled apart from a historical measurement.
- **Why:** D2 makes the trigger data-based and D22 gives settlement signatures to the arbiter; a reader should see where evidence enters and where a person acts.
- **Alternatives rejected:** claiming that a threshold crossing sends funds by itself; advancing the public demo clock for every visitor.
- **Trade-off:** one more sentence to explain the operator and the arbiter.
- **Revisit when:** the adjudication and signing workflow changes and can be shown end to end.

### D33. Show the auction price and the transfer state separately
- **Decision:** request and protection views show requested limit, filled limit, annual clearing rate, **Price set at auction** for the term (up to six fractional digits of test USDC) and a settlement status. **Transfer confirmed** appears only with the arbiter's submitted transaction hash for that transfer; a triggered outcome alone never says paid. A partially filled bid reads filled of offered, with the unused capacity locked until settlement (D28).
- **Why:** the Tarrazú clearing prices 3.989041 test USDC at 4.00 % a year for 100 filled, and an audited page showed 3 USDC as paid; D4, D21 and D28 explain the figures.
- **Alternatives rejected:** rounding every amount to whole USDC; using a clearing hash as proof of transfer; changing bid or escrow rules to simplify the display.
- **Trade-off:** more than one monetary figure on screen; the three key figures stay together and detail stays in existing views.
- **Revisit when:** there is a dedicated receipt backed by independently reconciled transfer data.

### D34. Two views of the test-network app: commercial and test
- **Decision:** a per-visitor toggle (cookie) switches between the commercial view, the product as it will run, with no test tooling, and the test view (test-network tape, demo clock, Get test funds, ops links, REPLAY marks, and sample listings). Both run on the Stellar test network with test USDC (D18).
- **Why:** reviewers and partners need to see the product without test scaffolding, and testers need realistic volume to judge dashboards and indicators.
- **Alternatives rejected:** a separate deployment per view; writing sample rows to the database.
- **Trade-off:** the commercial view hides that money is test money, except at wallet connection.
- **Revisit when:** the first jurisdiction allows real money (the test view then stays on testnet only).
- **Note (7 Dec 2026):** the test view is the default for a first visit; the commercial view shows only once the visitor picks it.

### D35. A Solana devnet escrow adapter for the Solana hackathon
- **Decision:** add a second `EscrowPort` adapter, `packages/escrow-solana`, backed by our own minimal Anchor program (`solana/programs/parasol_escrow`) on Solana devnet with test USDC. It is selected by `ESCROW_ADAPTER=solana` together with `NEXT_PUBLIC_CHAIN=solana`, which also switches addresses, sign-in (Ed25519 message signature), wallets (Phantom, Solflare) and explorer links. Parasol's admin key pays every Solana fee and, on its own test USDC mint, funds wallets with one click. D8 (Trustless Work on Stellar) stays the default.
- **Why:** to enter the Solana Perps & Prediction Markets hackathon (submissions close 8 Dec 2026). The program also enforces on chain what SPEC §13 left to our service: a release pays only the receiver, only the receiver can fund, a resolution pays only the escrow's registered parties and must equal the whole balance, and the party list freezes once a dispute opens. Approved by the founders on 7 Dec 2026.
- **Alternatives rejected:** porting the whole app away from Stellar (loses D8's working testnet path); a mocked chain for the demo (the hackathon judges a working product).
- **Trade-off:** we now own an unaudited program (test network only, D18) and maintain two adapters; deposit escrows learn their backers from the admin key after clearing, so their party list is only as trustworthy as the admin until it freezes at the dispute.
- **Revisit when:** after judging (15 Dec 2026): keep, promote or drop the Solana adapter.

### D36. Interactive Demo Mode in the test view on Solana devnet
- **Decision:** in the test view only (D34), a visitor can try Parasol end to end with their own wallet, choosing to act as **buyer** or as **backer**. Server-held demo counterparties (demo backers that bid on the visitor's request, a demo buyer that lists and funds a request for the visitor to back) and a demo arbiter act only on requests marked demo, and every one of them is labelled as automated. A demo request has a short auction and offers **Simulate the weather** (storm or calm season from recorded data, marked SIMULATED), after which settlement runs on its own. Every transaction is real on Solana devnet, through the same program and the same on-chain checks. The commercial view shows none of this: no demo requests, no bots, no simulation; it runs the real flow only, with the human arbiter of D22.
- **Why:** hackathon judges must understand, try and verify the product without the team present; without counterparties a lone visitor stops at the first bid. Approved by the founders on 7 Dec 2026.
- **Alternatives rejected:** a recorded walkthrough only (judges cannot verify); demo counterparties in the commercial view (mixes test scaffolding with the product); a mocked chain (transactions must be verifiable on Solana Explorer).
- **Trade-off:** the demo arbiter key lives on the server, limited to demo escrows; demo requests cost the admin a little devnet SOL each, so they are rate-limited per wallet.
- **Revisit when:** after judging (15 Dec 2026), together with D35.
