# SOL-H09: Upgrade authority separation (assessment only)

**Status: assessment. Nothing was executed.** No authority was changed, no key was read or exposed, no SOL was spent. Changing the authority needs both founders' explicit approval. Making the program immutable (`--final`) is out of scope: it is permanent.

## Current state (read from devnet, 8 Dec 2026, 11:40 CR)

`solana program show Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k -u devnet`:

| Field | Value |
|---|---|
| Owner | `BPFLoaderUpgradeab1e11111111111111111111111` (upgradeable) |
| ProgramData | `DVSpKS65w8BG8yAJ1ki2wRU9DhBvKEAMV9Fj3MDNSGhp`, 234,128 bytes, 0.603 SOL rent |
| **Upgrade authority** | `GfRXqeEWEAoYcJhGwMfSK961Na42xaCvfndKLVwxGpiZ` = Parasol's **admin** key |
| Last deployed | slot 530588566 |

The admin key's secret is `SOLANA_ADMIN_SECRET` in the Vercel project (a hot key; it also pays every fee, creates escrows, registers parties and mints test USDC). Balance 9.23 devnet SOL.

**Risk.** Whoever obtains that key (a leaked Vercel variable, a compromised build, a malicious dependency in the server bundle) can deploy new program code. New code can sign for every escrow PDA, so it could move every vault's balance. Today that is test USDC only (D18); before real money it is unacceptable.

## Ordinary operations are unaffected

- The upgrade authority is checked only by the BPF Upgradeable Loader, for `upgrade`, `set-authority`, `extend` and `close` of the program. The escrow program never reads it: `solana/programs/parasol_escrow/src/lib.rs`, `packages/escrow-solana` and `apps/web/lib` contain no reference to the upgrade authority or ProgramData.
- The escrow **admin** role is separate: escrows store the admin public key and use it in the PDA seed `["escrow", admin, sha256(engagementId)]`. Changing the upgrade authority changes neither the program ID, nor its code, nor any PDA, nor the admin key.
- So creating escrows, funding, releases, disputes, resolutions, the faucet, gasless fees and the demo keep working, with the same Vercel environment. No redeploy of the app is needed.
- What changes: **future program upgrades** need the new authority's signature. Today none is planned before judging (Anchor changes are out of scope for the sprint).

## Options

| | A. Offline single key | B. Multisig (Squads v4) | C. Immutable (`--final`) |
|---|---|---|---|
| What | A key that never touches a server: a Ledger, or a keypair generated on an offline machine | A Squads multisig vault as the authority; upgrades are proposals the members approve | No authority; the program can never change |
| Signers | 1 (one founder) | e.g. 2-of-2 (Daniel, Stefhany) or **2-of-3** (both founders + a recovery key kept offline) | none |
| Cost on devnet | one transaction fee (5,000 lamports) | multisig account rent (well under 0.01 SOL) + fees per proposal; to be confirmed against Squads' devnet deployment before use | one fee |
| Recovery | the seed phrase, backed up in two separate places; a lost key means no more upgrades | any 2 of 3 members; a lost member can be replaced by the others | none |
| Reversible | yes: the new key can hand authority back | yes, by a multisig proposal | **no** (excluded) |
| Effort today | ~10 minutes | ~45 minutes incl. members' wallets and a test proposal | — |
| Main risk | one person, one device | setup errors; depends on Squads' program and UI | cannot fix bugs; locks the deferred SOL-H04/H05/H06 out |

## Recommendation

1. **Before submission: no change.** The program is deployed and verified, nothing needs an upgrade before judging, and an authority change in the last hours adds operational risk for a test-money risk. Disclose it instead (already in the submission's trust model).
2. **If the founders still want it before submission: option A**, with a Ledger (`usb://ledger`) held by one founder, as one reversible step.
3. **After judging: option B, 2-of-3**, before any real-money planning, and before the deferred SOL-H04/H05/H06 program changes, so those upgrades are approved by two people.

## Procedure for option A (prepared, not executed)

Run only with both founders' written approval.

1. **New authority.** The holding founder creates the key on a Ledger (Solana app) or an offline machine and shares **only the public key**. The other founder confirms the same public key through a second channel.
2. **Check before.** `solana program show Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k -u devnet` → Authority `GfRX…piZ`.
3. **Transfer**, from the machine holding the current admin keypair, with the new authority signing (no `--skip-new-upgrade-authority-signer-check`, so a typo cannot lock the program):
   ```
   solana program set-upgrade-authority Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k \
     --new-upgrade-authority usb://ledger \
     -k ~/.parasol-solana/admin.json -u devnet
   ```
4. **Verify.** `solana program show …` shows the new authority; the program's page on Solana Explorer shows it too. The program ID, data length and last-deployed slot are unchanged.
5. **Smoke test.** `node scripts/demo-e2e.ts https://parasol-solana.vercel.app` (both demo routes with a fresh wallet; devnet SOL only).
6. **Record.** A dated note on D35 with the new authority's public key and who holds it; update the trust model table and DEPLOY.md (the admin key no longer holds upgrade authority).
7. **Roll back** if anything looks wrong: the new authority signs `set-upgrade-authority … --new-upgrade-authority GfRXqeEWEAoYcJhGwMfSK961Na42xaCvfndKLVwxGpiZ --skip-new-upgrade-authority-signer-check`.

Future upgrades then: anyone writes a buffer (`solana program write-buffer`), hands the buffer to the authority (`set-buffer-authority`), and the authority signs `solana program upgrade <buffer> <program>`.

## Procedure for option B (outline, after judging)

Create a Squads v4 multisig on devnet (members: both founders' wallets + an offline recovery key, threshold 2); confirm its vault address; transfer authority to the **vault** address as in A step 3 with `--skip-new-upgrade-authority-signer-check` (a vault cannot sign a CLI transaction), after both founders confirm the vault address; verify as in A; then rehearse one no-op upgrade proposal on a throwaway program before relying on it.

## Approvals needed

| Action | Daniel | Stefhany |
|---|---|---|
| Keep authority unchanged until after judging (recommended) | ☐ | ☐ |
| Or: option A before submission, holder: ____ | ☐ | ☐ |
| Option B after judging | ☐ | ☐ |

Recorded independently by each founder, as for SOL-H10.
