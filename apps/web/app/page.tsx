import Link from 'next/link';
import { BPS, impliedAnnualPercent, protectionPrice } from '@parasol/core';
import { ButtonLink } from '../components/Button';
import { GlyphIcon } from '../components/Badge';
import { ParasolMark } from '../components/ParasolMark';
import { HeroTree } from '../components/hero/HeroTree';
import { OpenRequests } from './OpenRequests';
import './home.css';

const USDC = 1_000_000n; // base units per USDC
const YEAR = 365 * 24 * 3600;

// Proof that the web app runs the same pure rules as the core (SPEC §11 test 4).
const examplePrice = protectionPrice(100_000n * USDC, 420, 0, YEAR) / USDC;

const STEPS = [
  {
    n: '1',
    title: 'A buyer lists a protection',
    body: 'Pick a template, a point and a limit. The question and its basis risk are shown in plain words before anything is signed.',
    proof: 'Exposure declared by the buyer, capped at its value',
  },
  {
    n: '2',
    title: 'Anyone can back it',
    body: 'Backers bid a yearly rate and lock their full capacity in their own escrow. The auction clears at one public price.',
    proof: 'Every escrow is a public Stellar contract',
  },
  {
    n: '3',
    title: 'Public data, then a signature',
    body: 'When the term ends or an event happens, the operator publishes the result using public data. An arbiter signs the testnet payout.',
    proof: 'Evidence and its hash published with the result',
  },
] as const;

const RISKS = [
  {
    title: 'Vacation rental',
    place: 'Guanacaste, Costa Rica · guided example',
    source: 'ERA5 via Open-Meteo',
    q: 'Does rain over 72 hours pass the threshold at the rental, while bookings stop and costs keep running?',
    href: '/scenarios/vacation-rental',
    link: 'Explore the scenario',
  },
  {
    title: 'Extreme rainfall',
    place: 'Tarrazú, Costa Rica · separate historical case',
    source: 'ERA5 via Open-Meteo',
    q: 'Does rain over 72 hours pass the threshold at the farm?',
  },
  {
    title: 'Wildfire',
    place: 'Pacific Palisades, California',
    source: 'NIFC WFIGS fire perimeters',
    q: 'Does an official fire perimeter reach the circle around the home?',
  },
] as const satisfies readonly { title: string; place: string; source: string; q: string; href?: string; link?: string }[];

export default function Home() {
  return (
    <main>
      <section className="home-hero" aria-labelledby="promise">
        <div className="ps-container home-hero__inner">
          <div className="home-hero__copy">
            <span className="ps-eyebrow home-hero__eyebrow">
              <ParasolMark size={16} tone="on-light" /> Costa Rica vacation rentals · Stellar test network
            </span>
            <h1 id="promise" className="home-hero__title">
              Heavy rain empties a vacation rental. <em>Let an open market price that risk.</em>
            </h1>
            <p className="home-hero__lede">
              Owners and property managers list protection against rainfall anyone can measure. Strangers back it with
              collateral in escrow. Parasol is not an insurer: the operator publishes the result using public data, and an
              arbiter signs the testnet payout.
            </p>
            <div className="home-hero__ctas">
              <ButtonLink href="/scenarios/vacation-rental" size="lg">
                Explore a vacation rental scenario
              </ButtonLink>
              <ButtonLink href="#open-requests" variant="secondary" size="lg">
                Back a request
              </ButtonLink>
            </div>
            <p className="home-hero__more">
              Ready to list one? <Link href="/request/new">Request protection</Link>
            </p>
          </div>
          <div className="home-hero__art">
            <HeroTree />
          </div>
          <ul className="home-hero__proofs" aria-label="What you can check yourself">
            <li>
              <GlyphIcon glyph="eye" size={18} />
              <span>
                <strong>Public data source</strong> named on every screen, with its licence.
              </span>
            </li>
            <li>
              <GlyphIcon glyph="lock" size={18} />
              <span>
                <strong>Collateral in escrow</strong>, never in Parasol&apos;s hands. Inspect each one on Stellar Expert.
              </span>
            </li>
            <li>
              <GlyphIcon glyph="check" size={18} />
              <span>
                <strong>Evidence with a hash</strong>, so anyone can recheck the outcome.
              </span>
            </li>
          </ul>
        </div>
      </section>

      <div className="ps-container">
        <OpenRequests />

        <section className="home-section" aria-labelledby="how">
          <span className="ps-eyebrow">How it works</span>
          <h2 id="how">Three steps, all in public</h2>
          <ol className="home-steps">
            {STEPS.map((s) => (
              <li key={s.n} className="home-step">
                <span className="home-step__n" aria-hidden="true">
                  {s.n}
                </span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
                <p className="home-step__proof">
                  <GlyphIcon glyph="check" size={14} /> {s.proof}
                </p>
              </li>
            ))}
          </ol>
          <p className="home-engine">
            Engine check: 100,000 USDC of protection clearing at {impliedAnnualPercent(420)}% a year costs{' '}
            {examplePrice.toLocaleString('en-US')} USDC (rates in basis points, {BPS.toString()} = 100%).
          </p>
        </section>

        <section className="home-section" aria-labelledby="risks">
          <span className="ps-eyebrow">Same market, different risks</span>
          <h2 id="risks">Any asset, any risk you can measure</h2>
          <div className="home-risks">
            {RISKS.map((r) => (
              <article key={r.title} className="home-risk" aria-labelledby={`risk-${r.title.toLowerCase().replace(/\s+/g, '-')}`}>
                <h3 id={`risk-${r.title.toLowerCase().replace(/\s+/g, '-')}`}>{r.title}</h3>
                <p className="home-risk__place">{r.place}</p>
                <p>{r.q}</p>
                <p className="home-risk__source">Data: {r.source}</p>
                {'href' in r ? (
                  <p>
                    <Link href={r.href}>{r.link}</Link>
                  </p>
                ) : null}
              </article>
            ))}
          </div>
          <p>
            <Link href="/templates">Read the two trigger templates</Link>: what each one measures, its data source and its
            basis risk.
          </p>
        </section>
      </div>
    </main>
  );
}
