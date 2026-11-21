# Working on Parasol

- Sources of truth: VISION.md, SPEC.md, docs/DECISIONS.md, docs/PRD.md, docs/BACKLOG.md.
- Never change VISION, SPEC, DECISIONS or PRD without asking the user first: show the section, current text, proposed text and why. Code may be changed within the ticket's scope.
- Work one ticket from docs/BACKLOG.md at a time; follow its acceptance criteria, agent notes and Definition of Done.
- Vocabulary: protection, price, backer, buyer, trigger, payout. Never policy, premium, claim, adjuster.
- Test network and test USDC only (D18). Parasol never holds funds or user keys. No secrets in git.
- Integer arithmetic only for money, rates and measured values (SPEC §1).
- Commands (pnpm via Corepack, D25): `corepack pnpm install`, `corepack pnpm test`, `corepack pnpm typecheck`, `corepack pnpm --filter web build`.
- Branch from m1-foundations; open the PR against m1-foundations. Communicate with the user in Spanish; write code and docs in English.
