# Spike E0-S1 / E0-S2: Trustless Work escrow and arbiter signing on testnet

Run on 2026-11-21 against Trustless Work API V2 (`https://beta.api.trustlesswork.com`) and the Stellar test network, with test USDC (issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`). Scripts: `scripts/spikes/testnet-keys.ts`, `scripts/spikes/tw.ts`; arbiter page: `apps/web/app/spike`. Raw results: `scripts/spikes/tw-state.json`.

## Answers

| # | Question | Answer | Evidence |
|---|---|---|---|
| 1 | Does a single-release escrow accept five distinct keys (admin, resolver as serviceProvider + approver + releaseSigner, arbiter as disputeResolver, platform, receiver)? | **Yes.** Deployed, funded, milestone marked, approved and released. | Escrow `CDUL6UT3BQIMJ4CUALW4S76B63Z5J2RPLBOFXNY3ZCVM5RJ75EGI5GJT`; release tx `195f834f…fc61` |
| 2 | Does a release pay the receiver, and what fee is taken? | **Yes; 0.30 %.** The backer funded 10 USDC and got back 9.97. | Backer balance 201.8569296 → 211.8269296 |
| 3 | Can the resolver (a release signer) open a dispute? | **Yes.** | Escrow `CCGZI5SCWDPWJQRWBQUU6PNN5SP5U64I7NWOMN6Y7I7RHLBRZ6YVTY6N`; dispute tx `272d40db…6967` |
| 4 | Can a resolution pay several addresses, including ones that hold no role in the escrow? | **Yes.** Three recipients (two with no role) were paid in one resolution signed by the arbiter. | Resolve tx `eb61b8df9196b7fbe17a0ee5bf9bdd5974c20974c95c65cb022f7b16f03719ca` (ledger 5853480, source = arbiter) |
| 5 | Is the `distributions` sum gross or net of fees? | **Gross.** The sum must equal the escrow balance (10); each recipient then receives its amount minus 0.30 %. | 5 → 4.985, 4 → 3.988, 1 → 0.997 |
| 6 | Can a role be a Soroban contract address (`C…`)? | **No.** API rejects it: "must be a valid Stellar address (G... 56 chars)". | Build-only call, never submitted |
| 7 | Can the arbiter sign in their own wallet (Varial, formerly Freighter) through our app? | **Yes,** with `@stellar/varial-sdk` 7.0.0 (`requestAccess`, `getNetworkDetails`, `signTransaction`). The Trustless Work API key stayed on the server. | Same resolve tx; source account is the arbiter |
| 8 | Remainder after a partial resolution? | **Not tested directly**; the docs and the API require distributions to equal the full balance, so a resolution empties the escrow. | `DistributionsMustEqualEscrowBalance` per docs |

## Findings that change how we build

1. **Unsigned XDRs expire within minutes.** An XDR built a few minutes before signing was rejected ("submitted after the upper bound of its time bounds expired"). Any screen where a person signs (backer funding, buyer deposit, arbiter) must build the transaction at the moment of signing, not ahead of time.
2. **Resolutions can pay any `G…` address.** Good for D21 (the deposit split pays the platform, several backers and the buyer in one resolution) and for partial-fill refunds. But it means the rule "an escrow only goes to its buyer or backer" is **not enforced by the contract**: it is enforced by the arbiter and by our service checking recipients before building (SPEC §13). Public copy must not claim more than that.
3. **The fee applies per recipient on resolutions too.** Every payout, refund and split loses 0.30 %, as D23 assumed.
   Rounding, observed on the Palisades deposit split (tx `95469682…`, 21 Nov 2026) and checked by `scripts/reconcile.ts`: the total fee is 0.30 % of the whole amount rounded down to the stroop; every recipient but the last pays its 0.30 % rounded up, and the last one receives what is left.
4. **Roles must be accounts, not contracts.** A future decentralized resolver (D22 stage 3) cannot be a Soroban contract holding the `disputeResolvers` role directly; it would have to control a `G…` account (e.g. a multisig) or Trustless Work would need to change.
5. **Freighter is now Varial.** Same extension (Chrome id `bcacfldlkkdogcmkkibnjlakofdplcbk`), published by the Stellar Development Foundation; the SDK is `@stellar/varial-sdk`.
6. **Circle's public faucet no longer lists Stellar testnet.** Test USDC comes from swapping test XLM on the testnet DEX (path payment), as `testnet-keys.ts` does.

## Impact on decisions (proposals for the founders, not applied)

| Decision | Spike result | Proposed change |
|---|---|---|
| D21 | Multi-receiver resolution works | Remove "to confirm"; note gross distributions and per-recipient fee |
| D22 | Five distinct keys work; arbiter signs in their wallet | Remove "to confirm"; add finding 4 to stage 3 |
| D23 | 0.30 % confirmed on release and resolution | Remove "to confirm" |
| D16 | Freighter renamed | Freighter → Varial (`@stellar/varial-sdk`) |
| VISION §3 trust promise, SPEC §13 | Finding 2 | Word the guarantee as enforced by the arbiter and the service, verifiable from public evidence |
