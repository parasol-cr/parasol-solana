# Contributing to Parasol

This page explains how to set up Parasol and how a change reaches the product.

## Setup

You need Node.js 22 or later and Corepack, which supplies the pnpm version pinned in `package.json` (D25).

```sh
corepack pnpm install
corepack pnpm test
corepack pnpm typecheck
corepack pnpm --filter web build
corepack pnpm dev
```

No environment variables are needed to start: the app uses an in-memory escrow and a local PGlite database. To use Trustless Work on the test network, copy `.env.example` to `.env.local` and fill it in. Deployment is covered in [docs/DEPLOY.md](docs/DEPLOY.md).

## Sources of truth

| Document | Answers |
|---|---|
| [VISION.md](VISION.md) | Why Parasol exists |
| [SPEC.md](SPEC.md) | What the system must do |
| [docs/DECISIONS.md](docs/DECISIONS.md) | What was decided and why (D1, D2, …) |
| [docs/PRD.md](docs/PRD.md) | Product requirements |
| [docs/BACKLOG.md](docs/BACKLOG.md) | The tickets and the Definition of Done |

**Never change VISION, SPEC, DECISIONS or PRD without the founders' approval.** Ask first, showing the section, the current text, the proposed text and why.

## How a change gets in

1. **Pick one ticket** from [docs/BACKLOG.md](docs/BACKLOG.md). Read its acceptance criteria, agent notes and the SPEC sections or decisions it names.
2. **Branch from `m1-foundations`:** `git fetch origin`, then `git switch -c your-branch origin/m1-foundations`.
3. **Change only what the ticket needs.** List unrelated problems in the pull request instead of fixing them there.
4. **Test the behaviour you change** and run the commands above.
5. **Open the pull request against `m1-foundations`.** Name the ticket, what changed, how you checked it and anything left out.
6. **Merge once CI is green.** Do not push changes directly to `m1-foundations`.

## Definition of Done

The full list is in [docs/BACKLOG.md](docs/BACKLOG.md). In short:

- [ ] The ticket's acceptance criteria and the SPEC acceptance tests it names pass.
- [ ] Tests and typecheck pass from the repository root.
- [ ] No secrets, keys or `.env` files are committed; server keys come from environment variables only.
- [ ] No floating point in money, rates or measured values.
- [ ] Any decision made is logged in `docs/DECISIONS.md`, after founder approval.
- [ ] Documents touched by the change are up to date.

## Rules that always apply

- **Integer arithmetic only** for money, rates and measured values (SPEC §1).
- **Test network and test USDC only** (D18).
- **Parasol never holds funds or user keys.** Users sign in their own wallet; API keys stay on the server.
- **Code and docs in English.**

### Vocabulary

| Term | Meaning |
|---|---|
| protection | What a buyer gets |
| price | What a buyer pays for it |
| backer | Who funds a share of the payout |
| buyer | Who asks for protection |
| trigger | The measured condition that decides the outcome |
| payout | What the buyer receives when the trigger is met |

Never use policy, premium, claim or adjuster for any of these in code, interface text or docs.

## Security

Do not report vulnerabilities in a public issue; follow [SECURITY.md](SECURITY.md).
