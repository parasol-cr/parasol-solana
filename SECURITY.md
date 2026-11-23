# Security policy

Parasol runs on the **Stellar test network with test USDC only** (D18). No real money is at stake, but we treat every report as if it were.

## Report a vulnerability

Please do not put the details in a public issue, pull request or discussion.

1. Open a [private vulnerability report](https://github.com/parasol-cr/parasol/security/advisories/new) (the repository's **Security** tab, then **Advisories**).
2. Describe the problem, the affected route or package, the steps to reproduce it and the impact you expect. A small proof of concept on the test network helps.
3. If that form is not available to you, open an issue that says only "Security report: please open a private channel", with no details. A maintainer will continue in a private advisory.

Please leave out secrets and personal data. If you find a leaked key, tell us where it is instead of pasting it. Parasol is a small team and has no paid bounty programme.

## Supported version

Only the latest commit on `m1-foundations` receives fixes.

## Scope

| In scope | What matters most |
|---|---|
| `apps/web` | Wallet sign-in and sessions, API route handlers, operator and arbiter pages, demo clock, risk brief |
| `packages/core` | Auction clearing, trigger evaluation and settlement arithmetic |
| `packages/escrow-tw` | Escrow creation, funding, release and dispute resolution through Trustless Work |
| `packages/resolver` | Public data adapters, evidence hashes and outcomes |
| `packages/db` | Schema, migrations and the integrity of stored records |

Examples: reaching an operator action without its token, acting as another wallet, a server secret in a browser response, moving an escrow outside its rules, or forging an outcome or its evidence hash.

Out of scope: third-party services (Stellar, Trustless Work, the Varial wallet, Vercel and the public data providers), social engineering, and denial of service or load testing against the live site.

Please test on a local copy where you can, and only with wallets and requests that are yours.

## How Parasol handles funds and keys

- **Parasol never holds funds.** Buyers' and backers' test USDC sits in non-custodial Trustless Work escrows on Stellar.
- **Parasol never holds user keys.** Users sign every transaction in their own wallet.
- **Parasol never asks for a recovery phrase or a secret key.** Any page or message that asks for one in Parasol's name is an attack: do not answer it, and report it.
- **A person signs dispute resolutions.** The arbiter signs in their own wallet (D22).
- **API keys stay server-side.** API keys and Parasol's own test-network operating keys (admin and resolver) are read from server environment variables and never sent to the browser.
- **No secrets in git.** `.env*` files are ignored, except `.env.example`, which holds placeholders only.
