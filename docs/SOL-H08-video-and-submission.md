# SOL-H08: Video guide and submission checklist

Prepared 8 Dec 2026 from candidate `hardening/hackathon` (see SOL-H07 report). Submissions close **8 Dec 2026, 3:00 pm Costa Rica time**.

## 0. Which site to record

- **Production today** (https://parasol-solana.vercel.app) runs `main` at `34481d2`. It has the demo, but **not** the `/verify` page or the SOL-H02 wording.
- **The candidate** adds `/verify` and the corrected wording. It reaches production only when `hardening/hackathon` is merged into `main` (Vercel deploys `main` automatically). That needs the founders' explicit go-ahead.
- If the merge is not approved in time, record on production and show verification with the command line instead (`corepack pnpm recompute https://parasol-solana.vercel.app/requests/<id>`), skipping step 6 below.

## 1. Before recording (10 min)

- Phantom on **Solana Devnet** (Settings → Developer Settings → Testnet Mode), a fresh account with **no SOL**.
- Browser at 1280–1440 px wide, zoom 100 %, language English (the ES toggle can be shown in 5 s at the end).
- Open tabs: the live app, the program on Solana Explorer, the GitHub repo.
- The site opens in the **Test** view; do not switch to Commercial until step 7.

## 2. Script (about 3 minutes)

| # | Time | Screen | Action | Say (summary) |
|---|---|---|---|---|
| 1 | 0:00–0:20 | Home | Scroll the hero | Insurers are leaving high-risk places; a coffee farmer in Tarrazú has no cover and no price for the risk. Parasol lets bids price it. |
| 2 | 0:20–0:40 | Header | **Connect wallet**, sign the message, **Get test funds** | Sign-in moves no funds; 1,000 test USDC arrive; the wallet holds no SOL — Parasol pays every fee. |
| 3 | 0:40–1:40 | **Try the demo → as a buyer** | List the prefilled farm (72 h ≥ 400 mm, 100 USDC), **sign the deposit**, open its escrow on Explorer; **Invite demo backers** (4 % and 6 %, labelled automated); **Close the auction now**; **Simulate a storm** | Every bid has its own escrow account. One clearing rate for everyone: 6 %. The demo arbiter signs and 100 USDC land in the buyer's wallet. Weather is simulated and marked so; transfers are real devnet transactions. |
| 4 | 1:40–2:20 | **Try the demo → as a backer** | Bid 50 USDC at 5 %, sign; **Close**; **Simulate a calm season** | Your bid displaced the 6.48 % one and filled 40 at 5 %; calm season returns capital plus the price. |
| 5 | 2:20–2:35 | Explorer | Open one payout or release transaction | The program, not our server, checks who can be paid. |
| 6 | 2:35–2:50 | `/verify?request=<id>` (candidate only) | Show "Every check passed", press **Tamper: raise the clearing rate** | Anyone recomputes the auction in their own browser; a changed result fails. The page says what it cannot prove: that no bid was left out, and that the fingerprint is not stored on chain. |
| 7 | 2:50–3:00 | Header toggle → **Commercial** | Switch once | The product as it runs, with no demo scaffolding. |

## 3. On-chain guarantees vs off-chain trust (one sentence each, for the voice-over or the write-up)

- **Enforced by our Solana program:** only the receiver funds an escrow, with the full amount; a release pays only the receiver; a resolution pays only the receiver and the parties registered on that escrow and must equal the balance; Parasol's role keys can never be parties; the party list freezes when a dispute opens.
- **Trusted, off chain:** which bids were accepted (the server runs the auction; anyone can recompute it, but nothing proves the bid list is complete); whether the trigger fired (the server reads ERA5 / NIFC and publishes an evidence hash); the arbiter's split among registered parties; the admin hot key, which registers parties before a dispute and **holds the program's upgrade authority** (kept for the hackathon; a 2-of-3 multisig is planned before any real money).
- **Never say:** the rate is a probability or an upper bound on one; the chain enforces the auction; the fingerprint is immutable on chain; Parasol can never be paid by an escrow (the platform fee address is a party of every deposit).

## 4. Verified Solana Explorer links (devnet)

Production run, 7 Dec 2026 (also in the README):

- Program: https://explorer.solana.com/address/Av9h53bHjond4z9MqcSjZBcu5nSq4A2z6MQuVmi3Qg4k?cluster=devnet
- Buyer route, deposit split: https://explorer.solana.com/tx/35RFoAipbWZgf4wffG4vChvEHndqi6g5F9vpzWAmu5MjhdRd1XSnvt3zjVbcP18QN2KVJtetexBS1vhPFtoSAcWQ?cluster=devnet
- Buyer route, payouts: https://explorer.solana.com/tx/QXsGta5gqsAQGcdBg9w9yqS8mZ1MVRv5LMDARXAsQuWKZw3VRsBTXZpsd8gCypH1UVYEtmaX3h5Exi5FJx8XhMU?cluster=devnet · https://explorer.solana.com/tx/5kACHF9AeYTX6phJk2LTC1DhCyhqczTVTGcRaGqFs33k8JcLNV31CkQVGAkTgShCFEQqsXtsVnHMG7NubygWxiLk?cluster=devnet
- Backer route, bid: https://explorer.solana.com/tx/ecE6E8HykhhLMpxfra6aRiEtz2iknoUhsuQndFtLoEACDSnPaRnzeRg2k7W4kvq6c2kJxFs7cJY94SJ8hVeSgLE?cluster=devnet
- Backer route, releases: https://explorer.solana.com/tx/3ZNc7WSaujuTGL58egdMwLT3tV3jKJQUnhYR72XUpBzRJ3EZUv8UdDnSCVM1crKEkKigqdSEci6gF1PoXJLknGmT?cluster=devnet · https://explorer.solana.com/tx/2XTjPmz48BPF9hkrKzarSkJwHsSZFE5dh1eLsE56HGwsDPUAe9XMz1qEyyiZXMWygUmWn1fHb6NEVv6J69G9MoY4?cluster=devnet

Candidate run against a local server on the same program, 8 Dec 2026 (SOL-H07):

- Buyer route storm payouts: https://explorer.solana.com/tx/23ucybuNLvd3kWzruPw9nYrEkkZtjWLXRXceBBnvWWuYfFZdBxkqMTBoh569dc2MXh6WP5tkSp4SGEuxjZCHVMkz?cluster=devnet · https://explorer.solana.com/tx/BnUXC8Sxij2qVBPrQwqaH72APpyBYfxH5syCaEWQhgoZNqVByvQ8HnMUBbSR5M6evDo3JTVENWXNLxK73BF7ozM?cluster=devnet
- Backer route bid at 5 %: https://explorer.solana.com/tx/4hHE5JNkJdbMNgbHhT4YFcSndbFbQnDgag8gUdcTqvMUXRXcwzqPXUm1gLzitn6tRescpvdp7rW3noduQmLtaxRd?cluster=devnet
- Backer route calm-season releases: https://explorer.solana.com/tx/5vQurzkL1pRrKHxoQcbFG5aineRqR8uLfxGpK7weyYVxLivhGiPDZFB6BRBDCQo2qU3HGmcahbgYJdBc9W1kyE3G?cluster=devnet · https://explorer.solana.com/tx/62hCH9GZN4YuyEb69Mr4eekVgVzXqw1DdXD4sd1mGrbiebixV6qq7pkseU6NP69ob4mtr7epMRaRikAbTDpmv5h4?cluster=devnet

## 5. Submission checklist

- [ ] Founders decide: merge `hardening/hackathon` into `main` (deploys `/verify` and the corrected wording) or submit production as is.
- [ ] If merged: production shows the candidate (`/verify` answers 200), and `SOLANA_USDC_MINT=D6XCqppxUqbKYNPiSo9ppoYRRFDqYwyiSiG28S7Xb2FB node scripts/demo-e2e.ts https://parasol-solana.vercel.app` passes.
- [ ] Video recorded (≤ 3 min), uploaded, link public or unlisted, plays signed out.
- [ ] Video link pasted into `docs/SOLANA-HACKATHON.md` (replace `_URL here_`) and the submission form.
- [ ] Submission form: project name, one-liner, live URL, repo URL (public), program ID, video, track.
- [ ] Repo public; README first screen shows live app, program, write-up, and the `hackathon-start` diff link.
- [ ] Trust model and limitations present in `docs/SOLANA-HACKATHON.md` (no probability or upper-bound claims).
- [ ] Admin key holds enough devnet SOL for judges (> 1 SOL; the demo stops below 0.3 SOL).
- [ ] Demo clock Off; no leftover test edits in production.
- [ ] Submitted before 3:00 pm Costa Rica time, with a screenshot of the confirmation.
