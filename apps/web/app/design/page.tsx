// Living preview of the proposed brand design system (docs/DESIGN.md). Example data only; no fetching.
// Phase 1: tokens are scoped to this page (see design.css) until the founder approves them.
import type { Metadata } from 'next';
import '@fontsource-variable/montserrat/index.css';
import '@fontsource-variable/inter/index.css';
import { TEMPLATE_INFO } from '@parasol/core';
import { Address } from '../../components/Address';
import { Badge, GlyphIcon, STATUS, StatusPill, type Glyph } from '../../components/Badge';
import { Button, ButtonLink } from '../../components/Button';
import { Callout } from '../../components/Callout';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { Money, Rate } from '../../components/Money';
import { Stat, StatGroup } from '../../components/Stat';
import { TrustPanel } from '../../components/TrustPanel';
import { BidCurve, BidTable, HazardBars, PriceHistory, PriceMap, type MockBid } from './charts';
import { FieldDemo } from './FieldDemo';
import { HAZARDS, HazardIcon } from './icons';
import { MotionSamples, PreviewFrame, SettleDemo } from './PreviewFrame';
import './design.css';

export const metadata: Metadata = {
  title: 'Design system · Parasol by Avantus',
  description: 'Brand tokens, type, components and chart styles of Parasol, an open risk market.',
};

const USDC = 1_000_000n;
const wildfire = TEMPLATE_INFO.find((t) => t.id === 'wildfire.perimeter')!;

// Example identifiers in valid Stellar shapes; not real test-network objects.
const BUYER = 'GBX7VUT2UTUKO2H76J26D7QYWNFW6C2NYN6K74Q3K43HGBXYZPALISAD';
const C1 = 'CCAM2MSGMSXRUP2MWZDMCMZDHHKGLLQOJ45NVL3EXHLZVQ3MF3SFUND1';
const C2 = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const C3 = 'CBQHNAXSI55GX2GN6D67GK7BHVPSLJUGZQEU7WJ5LKR5PNUCGLIMAXLE';
const TX = '9f2c1e7a5b0d4c3e8a6f1b2d7c9e0a4f3b5d6c8e1f2a3b4c5d6e7f8091a2b3c4';

// Synthetic market for the mocks.
const BIDS: MockBid[] = [
  { backer: 'Backer A', rateBps: 350, capacity: 15_000 },
  { backer: 'Backer B', rateBps: 380, capacity: 20_000 },
  { backer: 'Backer C', rateBps: 410, capacity: 25_000 },
  { backer: 'Backer D', rateBps: 470, capacity: 30_000 },
  { backer: 'Backer E', rateBps: 520, capacity: 20_000 },
  { backer: 'Backer F', rateBps: 560, capacity: 25_000 },
];
const LIMIT = 100_000;
const MAX_RATE = 600;
const DAYS = [600, 580, 560, 560, 540, 520, 520];
const HISTORY = 310;

type Chip = { name: string; light: string; dark: string; ratio?: string; fg?: string };

const SEMANTIC: Chip[] = [
  { name: '--bg', light: '#FAF6F1', dark: '#1E021B' },
  { name: '--surface', light: '#FFFFFF', dark: '#2B0727' },
  { name: '--surface-2', light: '#F4EDE6', dark: '#380F33' },
  { name: '--ink', light: '#260A22', dark: '#FEF3E3', ratio: '17.0 · 17.7 : 1' },
  { name: '--ink-2', light: '#5A4556', dark: '#D6C3CC', ratio: '8.1 · 11.6 : 1' },
  { name: '--ink-3', light: '#6C5768', dark: '#B9A2B0', ratio: '6.1 · 8.2 : 1' },
  { name: '--line', light: '#E5DBD5', dark: '#4A2445' },
  { name: '--line-strong', light: '#8F7B8B', dark: '#8E6F88', ratio: '3.9 · 4.1 : 1' },
  { name: '--accent', light: '#4A1443', dark: '#FCA923', ratio: 'ink on it 13.0 · 9.7 : 1' },
  { name: '--link', light: '#7A2A6D', dark: '#FDC365', ratio: '8.8 · 11.3 : 1' },
  { name: '--focus', light: '#B35900', dark: '#FCA923', ratio: '4.5 · 10.0 : 1' },
  { name: '--ok', light: '#1C6B43', dark: '#6FD39A', ratio: '6.5 · 9.9 : 1' },
  { name: '--warn', light: '#9A4A00', dark: '#FFAD6B', ratio: '6.3 · 9.8 : 1' },
  { name: '--danger', light: '#B0262C', dark: '#FF8F8A', ratio: '6.7 · 8.2 : 1' },
  { name: '--info', light: '#2456A0', dark: '#93B9FF', ratio: '7.2 · 9.1 : 1' },
];

const CHART: Chip[] = [
  { name: '1 · Rain', light: '#2A78D6', dark: '#3987E5' },
  { name: '2 · Wildfire', light: '#E0582A', dark: '#E0602C' },
  { name: '3 · Earthquake', light: '#13A07A', dark: '#199E70' },
  { name: '4 · amber', light: '#C98500', dark: '#C98500' },
  { name: '5 · magenta', light: '#D0508C', dark: '#D55181' },
  { name: '6 · violet', light: '#6E56CF', dark: '#9085E9' },
];

const ICONS: Glyph[] = ['check', 'clock', 'alert', 'x', 'lock', 'arrow', 'bolt', 'info', 'eye', 'dot'];

function ChipList({ chips, varFor }: { chips: Chip[]; varFor?: (c: Chip, i: number) => string }) {
  return (
    <ul className="pds-ramp" data-reveal>
      {chips.map((c, i) => (
        <li key={c.name} className="pds-chip">
          <span className="pds-chip__swatch" style={{ background: varFor ? varFor(c, i) : `var(${c.name})` }} aria-hidden="true" />
          <span className="pds-chip__meta">
            <code>{c.name}</code>
            <span>
              {c.light} · {c.dark}
            </span>
            {c.ratio ? <span>{c.ratio}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function DesignPage() {
  return (
    <PreviewFrame>
      <section className="pds-hero" aria-labelledby="pds-title">
        <div className="ps-container pds-hero__grid">
          <div>
            <h1 id="pds-title">Parasol</h1>
            <p className="pds-hero__tag">
              <span>Open Risk Market</span>
              Let the bids price the risk
            </p>
            <p className="pds-hero__line">
              Parasol is not an insurer. It is an open risk market. This page is its design system: brand, tokens, type,
              components and chart styles, in light and dark.
            </p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="pds-hero__mark" src="/brand/parasol-mark-on-dark.png" alt="" width={917} height={557} />
        </div>
      </section>

      <main className="ps-container">
        <section className="pds-section" aria-labelledby="pds-logo">
          <h2 id="pds-logo">Logo</h2>
          <p className="pds-lede">
            The umbrella-tree shelters a seedling: protection that lets something grow. The seedling is always amber. Keep
            clear space of one seedling height on every side.
          </p>
          <div className="pds-logos">
            <figure className="pds-logo" data-reveal>
              <div className="pds-logo__stage pds-logo__stage--band">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/parasol-lockup-on-dark.png" alt="Parasol, Open Risk Market, lockup on aubergine" width={260} height={70} />
              </div>
              <figcaption>
                <strong>Lockup on aubergine.</strong> Header, hero, slides.
              </figcaption>
            </figure>
            <figure className="pds-logo" data-reveal>
              <div className="pds-logo__stage pds-logo__stage--cream">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/parasol-mark-on-light.png" alt="Parasol mark in aubergine and amber" width={150} height={91} />
              </div>
              <figcaption>
                <strong>Mark on cream or white.</strong> Derived variant, needs founder OK.
              </figcaption>
            </figure>
            <figure className="pds-logo" data-reveal>
              <div className="pds-logo__stage pds-logo__stage--band">
                <div className="pds-clear">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand/parasol-mark-on-dark.png" alt="Parasol mark with its clear space marked" width={120} height={73} style={{ display: 'block' }} />
                </div>
              </div>
              <figcaption>
                <strong>Clear space.</strong> One seedling height around the mark.
              </figcaption>
            </figure>
            <figure className="pds-logo" data-reveal>
              <div className="pds-logo__stage pds-logo__stage--band">
                <div className="pds-sizes">
                  {[20, 32, 56].map((h) => (
                    <span key={h}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/brand/parasol-mark-on-dark.png" alt="" width={Math.round((h * 917) / 557)} height={h} />
                      {h} px
                    </span>
                  ))}
                </div>
              </div>
              <figcaption>
                <strong>Minimum 20 px tall.</strong> Lockup at least 120 px wide.
              </figcaption>
            </figure>
          </div>
        </section>

        <section className="pds-section" aria-labelledby="pds-colour">
          <h2 id="pds-colour">Colour</h2>
          <p className="pds-lede">
            Three brand colours sampled from the logo files. Neutrals are tinted from aubergine. In light the primary action
            is aubergine; in dark it turns amber. Values show light · dark and the measured contrast.
          </p>
          <div className="pds-brandchips" data-reveal>
            <div style={{ background: '#270223', color: '#FEF3E3' }}>
              <strong>Aubergine</strong>
              <code>#270223</code>
            </div>
            <div style={{ background: '#FEF3E3', color: '#270223' }}>
              <strong>Cream</strong>
              <code>#FEF3E3</code>
            </div>
            <div style={{ background: '#FCA923', color: '#270223' }}>
              <strong>Amber</strong>
              <code>#FCA923</code>
            </div>
          </div>
          <h3>Semantic tokens</h3>
          <ChipList chips={SEMANTIC} />
          <h3>Status</h3>
          <p className="ps-muted">Every status is an icon and words. Paid to buyer uses brand amber; Phase 2 also moves Triggered from warning to amber, because a trigger is the protection doing its job, not a fault.</p>
          <div className="pds-row" data-reveal>
            {Object.keys(STATUS).map((s) => (
              <StatusPill key={s} status={s} />
            ))}
          </div>
        </section>

        <section className="pds-section" aria-labelledby="pds-type">
          <h2 id="pds-type">Type</h2>
          <p className="pds-lede">
            Montserrat, the wordmark&apos;s face, for display and headings. Inter for the interface and every number, in
            tabular figures. IBM Plex Mono only for addresses and hashes. All three are open-licence (OFL).
          </p>
          <div className="pds-type" data-reveal>
            <div>
              <span className="pds-type__spec">
                <strong>Display</strong>Montserrat 700 · 40–64 px
              </span>
              <span className="pds-t-display">Let the bids price the risk</span>
            </div>
            <div>
              <span className="pds-type__spec">
                <strong>H1</strong>Montserrat 700 · 30–40 px
              </span>
              <span className="pds-t-h1">Palisades home, wildfire perimeter</span>
            </div>
            <div>
              <span className="pds-type__spec">
                <strong>H2</strong>Montserrat 600 · 24 px
              </span>
              <span className="pds-t-h2">Bids and the clearing rate</span>
            </div>
            <div>
              <span className="pds-type__spec">
                <strong>H3</strong>Inter 600 · 18 px
              </span>
              <span className="pds-t-h3">Where the measurement comes from</span>
            </div>
            <div>
              <span className="pds-type__spec">
                <strong>Body</strong>Inter 400 · 16 / 1.55
              </span>
              <span>
                The payout is sent when the official fire perimeter reaches your point. It pays on the public measurement, not
                on your loss.
              </span>
            </div>
            <div>
              <span className="pds-type__spec">
                <strong>Small · Caption</strong>Inter 400 · 14 px / 500 · 13 px
              </span>
              <span>
                <span className="pds-t-small">Bids close in 2 d 4 h.</span> <span className="pds-t-caption">Retrieved 2025-01-31 18:02 UTC</span>
              </span>
            </div>
            <div>
              <span className="pds-type__spec">
                <strong>Figure XL · Figure</strong>Inter 600 tabular · 36–52 / 24 px
              </span>
              <span>
                <span className="pds-num pds-t-figxl">
                  5.20<span className="pds-unit">% a year</span>
                </span>{' '}
                <span className="pds-num pds-t-fig" style={{ marginLeft: 'var(--s-6)' }}>
                  100,000<span className="pds-unit">USDC</span>
                </span>
              </span>
            </div>
            <div>
              <span className="pds-type__spec">
                <strong>Mono</strong>IBM Plex Mono 400 · 14 px
              </span>
              <span className="pds-t-mono">{TX.slice(0, 32)}…</span>
            </div>
          </div>
        </section>

        <section className="pds-section" aria-labelledby="pds-market">
          <h2 id="pds-market">A market screen</h2>
          <p className="pds-lede">
            The price is the hero; proof sits beside it. Price block, bid book and trust panel on the 8 + 4 grid. Synthetic
            numbers.
          </p>
          <div className="pds-grid pds-grid--market">
            <div className="ps-stack">
              <div className="pds-panel pds-price" data-reveal>
                <div className="pds-price__head">
                  <div>
                    <h3 className="pds-price__title">Palisades home · wildfire perimeter</h3>
                    <p className="pds-price__where">Limit 100,000 test USDC · 12 months · bids close in 2 d 4 h</p>
                  </div>
                  <StatusPill status="open" />
                </div>
                <div className="pds-price__figures">
                  <div>
                    <span className="pds-price__label">Price if bidding closed now</span>
                    <span className="pds-num pds-t-figxl pds-resolve">
                      5.20<span className="pds-unit">% a year</span>
                    </span>
                    <span className="pds-price__hint">One price for all backers</span>
                  </div>
                  <div>
                    <span className="pds-price__label">Buyer pays</span>
                    <span className="pds-num pds-t-fig">
                      <Money value={5_200n * USDC} />
                    </span>
                    <span className="pds-price__hint">
                      <span className="pds-delta">−0.80 points since day 1</span>
                    </span>
                  </div>
                  <div>
                    <span className="pds-price__label">Filled</span>
                    <span className="pds-num pds-t-fig">
                      100<span className="pds-unit">%</span>
                    </span>
                    <span className="pds-price__hint">6 backers bid</span>
                  </div>
                </div>
                <PriceHistory days={DAYS} historyBps={HISTORY} compact />
                <div className="pds-row" data-reveal style={{ marginBottom: 0 }}>
                  <Button>Place bid</Button>
                  <Button variant="secondary">Read the trigger</Button>
                </div>
              </div>
              <BidTable bids={BIDS} limit={LIMIT} />
            </div>
            <div data-reveal style={{ ['--i' as string]: 2 }}>
            <TrustPanel
              headingLevel={3}
              source={{ ...wildfire.source, templateId: wildfire.id, templateVersion: 1, dataVersion: 'Perimeter retrieved 2025-01-31 18:02 UTC' }}
              evidence={{ hash: TX, description: 'Palisades Fire final perimeter reaches 0 m from the point.', url: 'https://data-nifc.opendata.arcgis.com/' }}
              escrows={[
                { label: 'Buyer deposit', contractId: C1, status: 'funded', amount: 5_200n * USDC },
                { label: 'Backer A collateral', contractId: C2, status: 'funded', amount: 15_000n * USDC },
                { label: 'Backer B collateral', contractId: C3, status: 'funded', amount: 20_000n * USDC },
              ]}
              basisRisk={wildfire.basisRisk}
              exposure={{ verified: false, kind: 'home', declaredValue: 1_200_000n * USDC, activeNearby: 100_000n * USDC }}
            />
            </div>
          </div>
        </section>

        <section className="pds-section" aria-labelledby="pds-charts">
          <h2 id="pds-charts">Charts</h2>
          <p className="pds-lede">
            Amber is the price and nothing else is. Hazards keep fixed colours: rain blue, wildfire orange, earthquake aqua.
            Palettes pass the colour-blind checks in both themes; every chart has a legend and a table view. Synthetic data.
          </p>
          <div className="pds-grid pds-grid--2">
            <div className="pds-panel" data-reveal>
              <h3>Bid curve</h3>
              <p className="pds-panel__sub">Cheapest bids fill first; the last bid needed sets one price for all.</p>
              <BidCurve bids={BIDS} limit={LIMIT} maxRateBps={MAX_RATE} />
            </div>
            <div className="pds-panel" data-reveal>
              <h3>Market price vs history</h3>
              <p className="pds-panel__sub">Step line: the price moves when a bid arrives, it does not glide.</p>
              <PriceHistory days={DAYS} historyBps={HISTORY} />
            </div>
            <div className="pds-panel" data-reveal>
              <h3>Price map legend</h3>
              <p className="pds-panel__sub">One hue, amber, light to dark. Low prices recede into the surface.</p>
              <PriceMap />
            </div>
            <div className="pds-panel" data-reveal>
              <h3>Hazard colours</h3>
              <p className="pds-panel__sub">Open protections by hazard. Icon and label travel with the colour.</p>
              <HazardBars counts={{ rain: 12, wildfire: 8, quake: 5 }} />
              <h3 style={{ marginTop: 'var(--s-6)' }}>Categorical order</h3>
              <ChipList chips={CHART} varFor={(_, i) => `var(--chart-${i + 1})`} />
            </div>
          </div>
        </section>

        <section className="pds-section" aria-labelledby="pds-components">
          <h2 id="pds-components">Components</h2>
          <h3>Buttons</h3>
          <div className="pds-row" data-reveal>
            <Button>Place bid</Button>
            <Button variant="secondary">Fund escrow</Button>
            <Button variant="ghost">See evidence</Button>
            <Button variant="danger">Cancel request</Button>
            <Button busy>Signing…</Button>
            <Button disabled>Bidding closed</Button>
            <ButtonLink href="/templates" variant="secondary" size="sm">
              Templates
            </ButtonLink>
          </div>
          <h3 style={{ marginTop: 'var(--s-6)' }}>Hazards and badges</h3>
          <div className="pds-row" data-reveal>
            {HAZARDS.map((h) => (
              <Badge key={h.id} tone="neutral">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ color: h.colour, display: 'inline-flex' }}>
                    <HazardIcon hazard={h.id} size={12} />
                  </span>
                  {h.label}
                </span>
              </Badge>
            ))}
            <Badge tone="accent" glyph="bolt">
              Trigger met
            </Badge>
          </div>
          <h3 style={{ marginTop: 'var(--s-6)' }}>Money, rates and addresses</h3>
          <StatGroup label="Example protection">
            <Stat label="Filled limit" value={<Money value={100_000n * USDC} />} hint="of 100,000 USDC asked" />
            <Stat label="Clearing rate" value={<Rate bps={520} suffix={null} />} hint="a year, one price for all" />
            <Stat label="Price paid" value={<Money value={5_200n * USDC} />} />
            <Stat label="Backers" value="5" />
          </StatGroup>
          <div className="pds-table-wrap" data-reveal style={{ marginTop: 'var(--s-4)' }}>
            <table className="pds-table">
              <thead>
                <tr>
                  <th scope="col">Format</th>
                  <th scope="col">Rule</th>
                  <th scope="col" className="pds-r">
                    Example
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Amount</td>
                  <td>Commas, ≤ 2 decimals, truncated; unit after</td>
                  <td className="pds-r">
                    <Money value={1_234_567_890_000n} />
                  </td>
                </tr>
                <tr>
                  <td>Negative</td>
                  <td>True minus sign</td>
                  <td className="pds-r">
                    <Money value={-250n * USDC} />
                  </td>
                </tr>
                <tr>
                  <td>Rate</td>
                  <td>From integer basis points</td>
                  <td className="pds-r">
                    <Rate bps={520} />
                  </td>
                </tr>
                <tr>
                  <td>Account</td>
                  <td>Mono, 4 + 4, links to Stellar Expert testnet</td>
                  <td className="pds-r">
                    <Address value={BUYER} kind="account" />
                  </td>
                </tr>
                <tr>
                  <td>Escrow</td>
                  <td>Contract id, same rule</td>
                  <td className="pds-r">
                    <Address value={C1} kind="contract" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <h3 style={{ marginTop: 'var(--s-6)' }}>Fields</h3>
          <FieldDemo />
          <h3 style={{ marginTop: 'var(--s-6)' }}>Cards, callouts, empty states</h3>
          <div className="pds-grid pds-grid--2">
            <Card title="Bid book" description="Rates and capacity; addresses shortened." headingLevel={4} headingId="pds-card-1" actions={<Button size="sm">Bid</Button>}>
              <p className="ps-muted" style={{ margin: 0 }}>
                Cards hold one job each and are never nested.
              </p>
            </Card>
            <div className="ps-stack">
              <Callout title="Basis risk.">This pays on the public measurement, not on your loss.</Callout>
              <Callout tone="danger" title="The bid was not placed.">
                The rate is above the buyer&apos;s maximum of 6.00 %.
              </Callout>
              <Callout tone="ok" title="Payout sent.">
                100,000 test USDC reached the buyer.
              </Callout>
            </div>
          </div>
          <div style={{ marginTop: 'var(--s-5)' }}>
            <EmptyState title="No bids yet" action={<Button>Place the first bid</Button>}>
              <p>Bids appear here with their rate and capacity as soon as each escrow is funded.</p>
            </EmptyState>
          </div>
        </section>

        <section className="pds-section" aria-labelledby="pds-motion">
          <h2 id="pds-motion">Motion and icons</h2>
          <p className="pds-lede">Content rises into place as you scroll, charts build from their baseline, surfaces answer hover and press, and the theme cross-fades. One signature moment: the clearing price settles. No tickers, no loops, no confetti. Use Replay motion in the bar above to see it again.</p>
          <div className="pds-motion" data-reveal>
            <MotionSamples />
            <SettleDemo />
          </div>
          <h3 style={{ marginTop: 'var(--s-6)' }}>Icons · 16 px grid, 2 px stroke</h3>
          <ul className="pds-icons" data-reveal>
            {ICONS.map((g) => (
              <li key={g}>
                <GlyphIcon glyph={g} size={20} />
                {g}
              </li>
            ))}
            {HAZARDS.map((h) => (
              <li key={h.id}>
                <HazardIcon hazard={h.id} size={20} />
                {h.label}
              </li>
            ))}
          </ul>
        </section>

        <section className="pds-section" aria-labelledby="pds-voice">
          <h2 id="pds-voice">Voice</h2>
          <p className="pds-lede">
            Protection, not a bet. Plain words, the action on the button, &ldquo;test USDC&rdquo; somewhere on every screen.
          </p>
          <div className="pds-words" data-reveal>
            <div>
              <h3>We say</h3>
              <ul className="pds-words--yes">
                {['protection', 'price', 'backer', 'buyer', 'trigger', 'payout', 'exposure', 'evidence', 'escrow', 'clearing rate'].map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>We never say</h3>
              <ul className="pds-words--no">
                {['policy', 'premium', 'claim', 'adjuster', 'bet', 'odds', 'win'].map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>
    </PreviewFrame>
  );
}
