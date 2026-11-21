// Design system reference: every shared component with example props, so the sessions building the
// request, protection and ops screens can see how to use them. Example data only; no fetching.
import type { Metadata } from 'next';
import { TEMPLATE_INFO } from '@parasol/core';
import { Address } from '../../components/Address';
import { Badge, STATUS, StatusPill } from '../../components/Badge';
import { Button, ButtonLink } from '../../components/Button';
import { Callout } from '../../components/Callout';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { Money, Rate } from '../../components/Money';
import { Stat, StatGroup } from '../../components/Stat';
import { TrustPanel } from '../../components/TrustPanel';
import { FieldDemo } from './FieldDemo';
import './design.css';

export const metadata: Metadata = {
  title: 'Design system · Parasol by Avantus',
  description: 'Tokens and shared components of the Parasol web app.',
};

const USDC = 1_000_000n;
const wildfire = TEMPLATE_INFO.find((t) => t.id === 'wildfire.perimeter')!;

// Example identifiers in valid Stellar shapes; not real test-network objects.
const BUYER = 'GBX7VUT2UTUKO2H76J26D7QYWNFW6C2NYN6K74Q3K43HGBXYZPALISAD';
const C1 = 'CCAM2MSGMSXRUP2MWZDMCMZDHHKGLLQOJ45NVL3EXHLZVQ3MF3SFUND1';
const C2 = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
const C3 = 'CBQHNAXSI55GX2GN6D67GK7BHVPSLJUGZQEU7WJ5LKR5PNUCGLIMAXLE';

const SWATCHES = ['bg', 'surface', 'surface-2', 'ink', 'ink-2', 'line', 'accent', 'ok', 'warn', 'danger', 'info'] as const;

export default function DesignPage() {
  return (
    <main className="ps-container ds">
      <header className="ps-page-head">
        <span className="ps-eyebrow">For builders</span>
        <h1>Design system</h1>
        <p>
          Tokens live in <code>app/globals.css</code>, components in <code>apps/web/components/</code>. Colour pairs meet
          WCAG 2.2 AA in light and dark; every status has words and an icon, never colour alone.
        </p>
      </header>

      <section className="ds-section" aria-labelledby="ds-colour">
        <h2 id="ds-colour">Colour</h2>
        <ul className="ds-swatches">
          {SWATCHES.map((s) => (
            <li key={s}>
              <span className="ds-swatch" style={{ background: `var(--${s})` }} aria-hidden="true" />
              <code>--{s}</code>
            </li>
          ))}
        </ul>
      </section>

      <section className="ds-section" aria-labelledby="ds-type">
        <h2 id="ds-type">Type</h2>
        <p className="ds-type-serif">Source Serif 4 for headings and figures.</p>
        <p>IBM Plex Sans for interface and body text.</p>
        <p>
          <code>IBM Plex Mono for hashes and addresses: 9f2c1e7a5b0d4c3e…</code>
        </p>
      </section>

      <section className="ds-section" aria-labelledby="ds-buttons">
        <h2 id="ds-buttons">Buttons</h2>
        <div className="ds-row">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button busy>Signing…</Button>
          <Button disabled>Disabled</Button>
          <ButtonLink href="/templates" variant="secondary" size="sm">
            Link as button
          </ButtonLink>
        </div>
      </section>

      <section className="ds-section" aria-labelledby="ds-status">
        <h2 id="ds-status">Status pills and badges</h2>
        <div className="ds-row">
          {Object.keys(STATUS).map((s) => (
            <StatusPill key={s} status={s} />
          ))}
        </div>
        <div className="ds-row">
          <Badge tone="warn" glyph="bolt">
            Wildfire
          </Badge>
          <Badge tone="info" glyph="info">
            Rain
          </Badge>
          <Badge tone="accent" glyph="alert">
            Earthquake
          </Badge>
        </div>
      </section>

      <section className="ds-section" aria-labelledby="ds-figures">
        <h2 id="ds-figures">Money, rates, addresses, stats</h2>
        <StatGroup label="Example protection">
          <Stat label="Filled limit" value={<Money value={100_000n * USDC} />} hint="of 100,000 USDC asked" />
          <Stat label="Clearing rate" value={<Rate bps={420} suffix={null} />} hint="a year, one price for all" />
          <Stat label="Price paid" value={<Money value={4_200n * USDC} />} />
          <Stat label="Backers" value="3" />
        </StatGroup>
        <p className="ds-row" style={{ marginTop: 'var(--s-4)' }}>
          <span>
            Buyer <Address value={BUYER} kind="account" />
          </span>
          <span>
            Escrow <Address value={C1} kind="contract" />
          </span>
          <span>
            No link <Address value={BUYER} link={false} />
          </span>
        </p>
      </section>

      <section className="ds-section" aria-labelledby="ds-forms">
        <h2 id="ds-forms">Fields</h2>
        <FieldDemo />
      </section>

      <section className="ds-section" aria-labelledby="ds-cards">
        <h2 id="ds-cards">Cards, callouts, empty states</h2>
        <div className="ds-grid">
          <Card title="Bid book" description="Rates and capacity, addresses anonymised." headingLevel={3} headingId="ds-card-1" actions={<Button size="sm">Bid</Button>}>
            <p className="ps-muted">Card content goes here.</p>
          </Card>
          <div className="ps-stack">
            <Callout title="Basis risk.">This pays on the public measurement, not on your loss.</Callout>
            <Callout tone="danger" title="The bid was not placed.">
              The rate is above the buyer&apos;s maximum.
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

      <section className="ds-section" aria-labelledby="ds-trust">
        <h2 id="ds-trust">Trust panel</h2>
        <p className="ps-muted">
          Example: a Palisades home after the January 2025 fire perimeter reached it, and a request before anything is
          funded. Pass what the screen knows; missing pieces say so in words.
        </p>
        <div className="ds-grid">
          <TrustPanel
            headingLevel={3}
            source={{ ...wildfire.source, templateId: wildfire.id, templateVersion: 1, dataVersion: 'Perimeter retrieved 2025-01-31 18:02 UTC' }}
            evidence={{
              hash: '9f2c1e7a5b0d4c3e8a6f1b2d7c9e0a4f3b5d6c8e1f2a3b4c5d6e7f8091a2b3c4',
              description: 'Palisades Fire final perimeter reaches 0 m from the point.',
              url: 'https://data-nifc.opendata.arcgis.com/',
            }}
            escrows={[
              { label: 'Buyer deposit', contractId: C1, status: 'funded', amount: 4_200n * USDC },
              { label: 'Backer 1 collateral', contractId: C2, status: 'paid_to_buyer', amount: 40_000n * USDC },
              { label: 'Backer 2 collateral', contractId: C3, status: 'paid_to_buyer', amount: 60_000n * USDC },
            ]}
            basisRisk={wildfire.basisRisk}
            exposure={{ verified: false, kind: 'home', declaredValue: 1_200_000n * USDC, activeNearby: 100_000n * USDC }}
          />
          <TrustPanel
            headingLevel={3}
            title="Before anything is funded"
            source={{ name: wildfire.source.name, templateId: wildfire.id, templateVersion: 1 }}
            escrows={[{ label: 'Buyer deposit', contractId: null, status: 'not_created' }]}
            basisRisk={wildfire.basisRisk}
            exposure={{ verified: false, kind: 'home', declaredValue: 800_000n * USDC }}
          />
        </div>
      </section>
    </main>
  );
}
