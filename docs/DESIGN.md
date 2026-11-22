# Parasol design system

Status: **approved and applied** (2026-11-21). Tokens live in `apps/web/app/globals.css`; components in `apps/web/components/`.
Living preview: `/design` (run `corepack pnpm --filter web dev`, open http://localhost:3000/design).

Sources: the founder's brand assets in `apps/web/public/brand/`, the product truth in VISION.md, SPEC.md and
docs/DECISIONS.md (D18 test network, D24 exposure), and the conventions of serious markets (below).

---

## 1. Principles

1. **The shade, not the casino.** Parasol sells protection, not bets (D24). The interface is calm, factual and
   generous with explanation. Nothing flashes, counts down in red, celebrates a "win" or ranks people.
2. **The price is the hero.** The market's job is to discover one price. On every market screen the price (a
   yearly rate in %, and what it costs in test USDC) is the largest figure, set in tabular numerals, with its
   history and the bids behind it one glance away.
3. **Proof sits next to every claim.** Source, evidence hash, escrow ids and basis risk are always visible in
   words, never hidden behind a tooltip. If something is unknown, the screen says so.
4. **Brand in the frame, clarity in the content.** The aubergine band, the umbrella-tree and the amber seedling
   own the header, the hero and the empty states. Inside working screens colour is spent on meaning:
   status, data and the one primary action.
5. **Same product in light and dark.** Both themes are designed, not inverted. The system follows the
   device; the header stays aubergine in both, so the brand reads the same at noon on a farm and at night on a
   trading desk.

Scene that decided the themes: a coffee grower in Tarrazú checking a protection on a phone in daylight, a backer
comparing rates on a laptop at night, a jury watching a projector. Daylight phones need the light theme; the
desk and the brand want dark. Neither is the default: `prefers-color-scheme` decides.

---

## 2. Brand assets and logo usage

Sampled from the files (dominant pixel clusters, not by eye):

| Asset colour | Hex | Where it was sampled |
|---|---|---|
| Aubergine | `#270223` | background of icon, lockup and banner (69–95 % of pixels) |
| Cream | `#FEF3E3` | canopy, trunk and ground of the icon; wordmark |
| Amber | `#FCA923` | seedling and canopy underside; "Open Risk Market" line |

**Wordmark typeface: Montserrat** (Bold 700 for "Parasol", SemiBold 600 for the tagline lines). Matched on the
single-storey geometric `a`, round `o` and `s`, the flat-topped `t` and the wide proportions. Google Fonts,
SIL Open Font License 1.1, self-hosted with `@fontsource-variable/montserrat`.

Files and the derived variants (same artwork, alpha-cut from the icon, no redrawing):

| Variant | Use | Status |
|---|---|---|
| `parasol-icon.webp` (cream tree + amber seedling on aubergine) | app icon, favicon, social avatar | as delivered |
| `parasol-lockup.webp` | OG image, README, slides | as delivered |
| `parasol-banner.webp` | hero / social banner | as delivered |
| Transparent mark, cream + amber | header, footer, any aubergine or dark surface | `parasol-mark-on-dark.png` |
| Transparent mark, aubergine + amber | light surfaces, favicon | `parasol-mark-on-light.png`, `app/icon.png` |
| Monochrome mark (single ink) | one-colour print, forced-colors mode | `parasol-mark-mono.png` |

Rules:

- **Clear space**: on every side, at least the height of the seedling (about ¼ of the mark's height).
- **Minimum size**: mark 20 px tall on screen (favicon 16 px uses the simplified mark: canopy + seedling, no
  ground line); lockup 120 px wide; wordmark 72 px wide.
- **Backgrounds**: the cream mark only on aubergine `#270223` or darker plum surfaces; the aubergine mark only
  on cream or white. On photos, only over a solid aubergine plate.
- **The seedling is always amber.** Never recolour it to a status colour, never animate the canopy closing.
- Never stretch, rotate, outline, add shadows or glows, or set the wordmark in another face.
- Product name: **Parasol**, on its own (no endorsement line).
- Tagline lockup: "Open Risk Market" (amber, Montserrat 600) over "Let the bids price the risk" (cream, 600).
  Product line, used in footers and about text: "Parasol is not an insurer. It is an open risk market."

---

## 3. Colour

Three layers: **primitives** (brand ramps) → **semantic tokens** (what components use) → **chart tokens**.
Every pair below was measured (WCAG 2.2 relative luminance); the numbers are the real ratios.

### 3.1 Primitives

| Ramp | Steps |
|---|---|
| Aubergine | 950 `#1E021B` · 900 `#270223` (brand) · 850 `#2B0727` · 800 `#380F33` · 700 `#4A1443` · 600 `#4A2445` (line, dark) · 500 `#8E6F88` · 300 `#D6C3CC` · 100 `#F4EDE6` |
| Cream | 50 `#FAF6F1` · 100 `#FEF3E3` (brand) · 200 `#F4EDE6` · 300 `#E5DBD5` |
| Amber | 200 `#FDC365` · 300 `#FDBD55` · 400 `#FCA923` (brand) · 600 `#C98500` · 700 `#B35900` · 800 `#8A5200` |
| Plum ink | 900 `#260A22` · 700 `#5A4556` · 600 `#6C5768` · 500 `#8F7B8B` · 400 `#7A2A6D` (link) |

Neutrals are tinted from aubergine, never pure grey. Pure white is allowed only as the light card surface.

### 3.2 Semantic tokens

| Token | Light | Dark | Role |
|---|---|---|---|
| `--bg` | `#FAF6F1` | `#1E021B` | page |
| `--surface` | `#FFFFFF` | `#2B0727` | cards, tables, charts |
| `--surface-2` | `#F4EDE6` | `#380F33` | hover rows, table heads, inputs on cards |
| `--brand-band` | `#270223` | `#270223` | header, hero plate, footer (both themes) |
| `--brand-band-ink` / `-ink-2` | `#FEF3E3` / `#D9C5CF` | same | text on the band (17.1 / 11.5 : 1) |
| `--ink` | `#260A22` | `#FEF3E3` | primary text (17.0 / 17.7 : 1 on bg) |
| `--ink-2` | `#5A4556` | `#D6C3CC` | secondary text (8.1 / 11.6) |
| `--ink-3` | `#6C5768` | `#B9A2B0` | captions, axis labels (6.1 / 8.2) |
| `--line` | `#E5DBD5` | `#4A2445` | hairlines, dividers (decorative) |
| `--line-strong` | `#8F7B8B` | `#8E6F88` | input and control edges (3.9 / 4.1 ≥ 3 : 1) |
| `--accent` | `#4A1443` | `#FCA923` | primary action fill |
| `--accent-hover` | `#330B2E` | `#FDBD55` | primary hover |
| `--accent-ink` | `#FEF3E3` | `#270223` | text on accent (13.0 / 9.7) |
| `--amber` | `#FCA923` | `#FCA923` | brand highlight fill (seedling, selected price) — text on it is `#270223` (9.7) |
| `--amber-text` | `#8A5200` | `#FDC365` | amber used as text (6.4 / 11.3) |
| `--link` | `#7A2A6D` | `#FDC365` | links, always underlined (8.8 / 11.3) |
| `--focus` | `#B35900` | `#FCA923` | 3 px focus ring, 2 px offset (4.5 / 10.0) |
| `--ok` / `--ok-soft` | `#1C6B43` / `#E3F1E8` | `#6FD39A` / `#12301F` | funded, cleared, payout sent |
| `--warn` / `--warn-soft` | `#9A4A00` / `#FBEADB` | `#FFAD6B` / `#3A1D0B` | waiting, declared not verified |
| `--danger` / `--danger-soft` | `#B0262C` / `#F9E1E0` | `#FF8F8A` / `#401318` | disputed, failed, destructive |
| `--info` / `--info-soft` | `#2456A0` / `#E3EBF7` | `#93B9FF` / `#1A2442` | open for bids, neutral notices |

All status inks clear 5.3 : 1 on their soft fill and 6.2 : 1 on the surface in both themes.

**Why the primary action flips.** In light, amber on white is 1.9 : 1, too faint for a button edge; the primary
is aubergine with cream text, the brand's own pairing. In dark, the primary is amber with aubergine text, which
is the lockup's highlight. Amber stays the colour of "the thing to do / the price that matters" in both.

**Warning is not brand amber.** `--warn` is a burnt orange, darker and redder than the seedling, and it always
comes with the clock or eye icon and a word. Brand amber never marks a problem.

**Test network notice (D18).** A striped tape above the header in amber `#FCA923` and aubergine `#270223`
stripes: "TEST NETWORK — TEST USDC ONLY". It stays visible on every page.

### 3.3 Status vocabulary

Status is always **icon + words**; colour reinforces, never carries, meaning.

| Status | Tone | Icon |
|---|---|---|
| Open for bids | info | clock |
| Cleared · Active · Funded · Payout sent · Exposure verified | ok | check / lock |
| Triggered | amber (brand) — the protection did its job | bolt |
| Created, awaiting funds · Exposure declared, not verified | warn | clock / eye |
| Disputed | danger | alert |
| Unfilled, refunded · Cancelled · Not triggered · Expired · Released to backer | neutral | x / dot / arrow |
| Paid to buyer | amber | arrow |

Proposed change from today: "Triggered" moves from warn to amber. A trigger is good news for the buyer and is
not a fault; warn stays for things that need someone to act.

### 3.4 Chart colours

Validated with the dataviz validator (`validate_palette.js`) against the real chart surfaces: white `#FFFFFF`
and dark surface `#2B0727`/`#321030`.

**Categorical, fixed order (never cycled, never re-assigned when a filter removes a series):**

| Slot | Hue | Light | Dark | Fixed meaning when hazards are shown |
|---|---|---|---|---|
| 1 | blue | `#2A78D6` | `#3987E5` | Rain |
| 2 | orange | `#E0582A` | `#E0602C` | Wildfire |
| 3 | aqua | `#13A07A` | `#199E70` | Earthquake |
| 4 | amber | `#C98500` | `#C98500` | — |
| 5 | magenta | `#D0508C` | `#D55181` | — |
| 6 | violet | `#6E56CF` | `#9085E9` | — |

Results: all checks pass in both modes on adjacent pairs (worst CVD ΔE 9.7 light / 8.4 dark, normal-vision
ΔE ≥ 19.3, every slot ≥ 3 : 1 on its surface). The first three (the hazards) also pass **all-pairs**, so a map
can show rain, wildfire and earthquake together. Beyond three series in a map or scatter, fold into "Other" or
use small multiples. A seventh series is never a new hue.

**Price (the market's own colour):** `--chart-price` light `#C98500` (3.1 : 1 on white), dark `#FCA923`.
Used for the clearing rate line, the market price line and the selected price; nothing else in a chart is amber
when the price is on screen.

**Sequential, one hue (amber), for the price map and heat cells.** Low values recede into the surface.

| Step | 100 | 200 | 300 | 400 | 500 | 600 | 700 |
|---|---|---|---|---|---|---|---|
| Light (low → high) | `#FDF0D5` | `#FCDC9C` | `#F9C25A` | `#F0A21F` | `#CF7F0A` | `#A05D05` | `#6E3D03` |
| Dark (low → high) | `#4B2032` | `#7A3A2C` | `#A8561F` | `#D27A14` | `#F4A224` | `#FCC566` | `#FEEBC4` |

Continuous fills (map) may use the full range. The five-bin price legend uses steps 300–700 in both themes.
The dark 300–700 run passes the ordinal check (monotone, ΔL ≥ 0.06, 3.45 : 1 at the low end); in light, step 300
sits at 1.6 : 1 on white, so every bin carries a text label and each cell a hover value (relief rule).

**Diverging, for "market price vs history".** Blue `#2A78D6` (cheaper than history) ↔ neutral
(`#E5DBD5` light / `#4A2445` dark) ↔ burnt orange `#B35900` light / `#FFAD6B` dark (dearer than history).
Never in the same view as the hazard colours.

**Chart chrome:** grid hairline `--line`; baseline and axis `--line-strong`; tick labels `--ink-3`; values and
legends in `--ink`/`--ink-2`, never in the series colour. Lines 2 px, markers ≥ 8 px with a 2 px surface ring,
bars with 4 px rounded data ends and a 2 px surface gap. Legend for ≥ 2 series, direct labels for ≤ 4. Every
chart has a table view and a hover tooltip; texture (45°/135° lines) is available for print and forced colours.

---

## 4. Typography

| Role | Face | Size / line-height | Weight | Notes |
|---|---|---|---|---|
| Wordmark | Montserrat | per logo | 700 | only the logo files or the brand component |
| Display (hero) | Montserrat | clamp(2.5rem, 1.6rem + 3.6vw, 4rem) / 1.05 | 700 | tracking −0.025em, max one per page |
| H1 | Montserrat | clamp(1.875rem, 1.5rem + 1.5vw, 2.5rem) / 1.1 | 700 | tracking −0.02em |
| H2 | Montserrat | 1.5rem / 1.2 | 600 | tracking −0.01em |
| H3 | Inter | 1.125rem / 1.35 | 600 | |
| Body | Inter | 1rem / 1.55 | 400 | measure ≤ 68ch |
| Small / UI | Inter | 0.875rem / 1.45 | 400–500 | tables, forms, pills |
| Caption | Inter | 0.8125rem / 1.4 | 500 | axis labels, metadata |
| Figure XL (the price) | Inter | clamp(2.25rem, 1.8rem + 2vw, 3.25rem) / 1 | 600 | tabular, tracking −0.02em |
| Figure | Inter | 1.5rem / 1.1 | 600 | stats, totals |
| Mono | IBM Plex Mono | 0.875rem | 400 | addresses, hashes, contract ids only |

- **Inter** (OFL 1.1) carries the interface: designed for screens at 13–16 px and has true tabular figures.
  Montserrat at small sizes is too wide for dense tables; it keeps the brand voice in headings.
- **Numbers**: every amount, rate, count and time uses `font-variant-numeric: tabular-nums` and sits
  right-aligned in tables, units after the number in `--ink-2`: `100,000 USDC`, `4.20 % a year`.
- Money format: thousands with commas, up to two decimals, truncated not rounded (`formatUnits`);
  minus sign `−` (U+2212). Rates from integer basis points (`formatBps`). Addresses `GBX7…ISAD` in mono, linked
  to Stellar Expert (testnet).
- No eyebrow labels above headings; the heading carries its own weight.

---

## 5. Space, radius, elevation, layout

- **Spacing**: 4 px grid, tokens `--s-1` (4) … `--s-20` (80). Dense data rows 40 px; comfortable rows 48 px.
  More space above a heading than below it.
- **Radius**: `--radius-sm` 6 px (inputs, pills' inner), `--radius-md` 10 px (buttons, cards),
  `--radius-lg` 16 px (panels, hero plate), `--radius-pill` for pills. The canopy is soft; corners are too.
- **Elevation**: light theme uses aubergine-tinted shadows
  (`0 1px 2px rgb(39 2 35 / .06)`, `0 12px 32px −16px rgb(39 2 35 / .28)`); dark theme separates by surface
  steps (bg → surface → surface-2) and hairlines, with shadows only on overlays.
- **Layout**: content max 76rem; market screens use a 12-column grid with the price + chart at 8 columns and
  the trust panel at 4; single column below 900 px with the trust panel after the price.

---

## 6. Components (what changes in Phase 2)

- **Header**: aubergine band in both themes, transparent cream mark + "Parasol" in Montserrat 700, nav in
  cream; the test-network tape above it.
- **Buttons**: primary (accent), secondary (surface + strong line), ghost (link colour), danger. 44 px tall
  (36 px small), radius 10 px, Inter 600.
- **Cards**: white / plum surface, 1 px line, radius 16 px, no coloured side borders, never nested.
- **Price block**: the market's headline — rate (Figure XL) + cost in USDC + "one price for all backers" +
  small history chart.
- **Bid book**: table of bids sorted by rate with a depth bar per row (capacity), accepted rows marked with a
  check and words, the clearing row highlighted in amber soft.
- **Status pills**: soft fill + ink + icon + words (§3.3).
- **Trust panel**: unchanged structure; header row on `--surface-2`, evidence hash in mono, every escrow a row
  with its status pill.
- **Charts** (next session): bid curve, market price vs history, price map legend — see `/design` mocks.

---

## 7. Motion

Motion explains the market; it never decorates it.

- **Focal moment: the market clears.** On the bid curve the bids rise from the baseline one by one in rate
  order (cheapest first, 110 ms apart), the clearing line draws across once the last needed bid is in, its label
  and the market dot appear, and the price figure resolves from a soft blur. Total about 1.4 s, once per view.
- **Charts build when they enter the viewport**, not on page load: step lines draw along their path (1 s),
  capacity and count bars grow from their start edge, the price map ripples outward from the hazard centre
  (risk radiating from where the event is).
- **Arrival**: blocks fade in with a 10 px rise as they scroll into view; sibling stagger 60 ms, capped at 4.
  The hero mark arrives once on load.
- **Feedback**: hover lifts cards, panels and rows 2 px with the larger shadow (200 ms); buttons sink to 98 %
  on press (120 ms); links thicken their underline.
- **Continuity**: switching light / dark cross-fades surfaces, ink and lines (320 ms).
- Durations: 120 ms feedback · 200 ms state · 320 ms theme and layout · 500–1000 ms only for the focal and
  chart-build sequences. Exits faster than entrances.
- Easing: `cubic-bezier(0.16, 1, 0.3, 1)` (confident deceleration). No bounce or elastic curves.
- Content is visible without JavaScript; reveals only wait for the viewport once the page has hydrated.
- **Reduced motion** (`prefers-reduced-motion: reduce`): no movement, drawing, scaling or blur; arrivals become
  a 200 ms fade and colour/state changes stay, so feedback is still legible.
- No loops, no number tickers, no confetti, no parallax.

---

## 8. Iconography

- Drawn SVG on a 16 px grid, 2 px stroke, round caps and joins, `currentColor`. Existing `GlyphIcon` set is the
  base (check, clock, alert, x, lock, arrow, bolt, info, eye, dot).
- Hazard icons to add: flame (wildfire), raindrop (rain), seismic wave (earthquake), same stroke.
- Icons sit before the words, 12–16 px; never an icon alone for a status or an action without a label.
- No emoji or Unicode symbols as icons.

---

## 9. Voice

- Words we use: **protection, price, backer, buyer, trigger, payout, exposure, evidence, escrow, clearing rate**.
- Words we never use: policy, premium, claim, adjuster, insurance (except "Parasol is not an insurer"),
  bet, odds, win, jackpot.
- Plain, short, calm. Name the action on the button ("Place bid", "Fund escrow", "Sign payout").
  Errors say what happened and what to do next. Every amount is "test USDC" somewhere on screen.

---

## 10. Market conventions: what we borrow, what we refuse

Borrowed from prediction markets (Polymarket, Kalshi) and serious trading and DeFi dashboards (exchange
order books, on-chain explorers):

- One big price per market, set in tabular numerals, with the change and its history right under it.
- Order books as tables with depth bars, sorted by price, monospaced or tabular figures, right-aligned.
- Step charts for price history (a market price changes at events, it does not glide).
- Resolution source written on the market page; the rule for how it settles before anyone commits money.
- Dense but quiet tables, hairline dividers, muted grids; colour only on state and data.
- Both light and dark themes with equal care; addresses shortened and linked to an explorer.

Refused, because Parasol is protection and not wagering (D24):

- Green "Yes" / red "No" buttons and anything shaped like a bet slip.
- "Chance" or "odds" framing of the buyer's price; we show a yearly rate and its cost.
- Countdown timers in red, live tickers, leaderboards, streaks, volume bragging, confetti.
- Neon on black, glowing edges, gradient text.

---

## 11. Accessibility checklist

- Text ≥ 4.5 : 1, large text and control edges ≥ 3 : 1, in both themes (§3.2 lists measured ratios).
- Focus ring 3 px `--focus`, 2 px offset, never removed.
- Touch targets ≥ 44 px (36 px small buttons only in dense tables with spacing).
- Status by words + icon; charts with legend, direct labels and a table view.
- `prefers-reduced-motion` and `forced-colors` respected; selection and scrollbars themed from tokens.
